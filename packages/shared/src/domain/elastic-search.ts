import type { Member, MemberWithStatus, Payment } from "../types/domain";

export interface HighlightSpan {
  start: number;
  end: number;
}

export interface ElasticSearchHit<T> {
  item: T;
  score: number;
  matchedFields: string[];
  highlights: Record<string, HighlightSpan[]>;
}

/**
 * Computes bounded Damerau-Levenshtein edit distance (supports adjacent transpositions
 * like "rhul" -> "rahul" or "shrma" -> "sharma" as distance 1).
 */
export function damerauLevenshtein(a: string, b: string, maxDist = 2): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  const dp: number[][] = Array.from({ length: la + 1 }, () =>
    new Array<number>(lb + 1).fill(0)
  );

  for (let i = 0; i <= la; i++) dp[i]![0] = i;
  for (let j = 0; j <= lb; j++) dp[0]![j] = j;

  for (let i = 1; i <= la; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, dp[i - 2]![j - 2]! + 1);
      }
      dp[i]![j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }

  return dp[la]![lb]!;
}

function findSubstringSpans(text: string, terms: readonly string[]): HighlightSpan[] {
  const lower = text.toLowerCase();
  const raw: HighlightSpan[] = [];
  for (const term of terms) {
    if (!term) continue;
    let idx = lower.indexOf(term);
    while (idx !== -1) {
      raw.push({ start: idx, end: idx + term.length });
      idx = lower.indexOf(term, idx + term.length);
    }
  }
  if (raw.length === 0) return [];
  raw.sort((a, b) => a.start - b.start);
  const merged: HighlightSpan[] = [raw[0]!];
  for (let i = 1; i < raw.length; i++) {
    const prev = merged[merged.length - 1]!;
    const curr = raw[i]!;
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

function scoreTextTerm(text: string, term: string): number {
  const lower = text.toLowerCase();
  if (!term) return 0;
  if (lower === term) return 100;
  if (lower.startsWith(term)) return 85;

  const words = lower.split(/[\s\-_,.]+/).filter(Boolean);
  for (const w of words) {
    if (w === term) return 80;
    if (w.startsWith(term)) return 70;
  }

  if (lower.includes(term)) return 55;

  // Typo tolerance: 1 edit for len 3-5, up to 2 edits for len >= 6
  if (term.length >= 3) {
    const allowed = term.length >= 6 ? 2 : 1;
    let best = 0;
    for (const w of words) {
      // Check prefix window too so partial typos like "rahu" match "rahul"
      const candidates =
        w.length > term.length + allowed
          ? [w, w.slice(0, term.length + 1)]
          : [w];
      for (const cand of candidates) {
        const dist = damerauLevenshtein(term, cand, allowed);
        if (dist <= allowed) {
          const pts = dist === 1 ? 45 : 30;
          if (pts > best) best = pts;
        }
      }
    }
    return best;
  }

  return 0;
}

export interface MemberFacetCounts {
  all: number;
  active: number;
  green: number;
  yellow: number;
  red: number;
  expiring: number;
  inactive: number;
  left: number;
}

export function computeMemberFacets(
  items: readonly MemberWithStatus[]
): MemberFacetCounts {
  const counts: MemberFacetCounts = {
    all: items.length,
    active: 0,
    green: 0,
    yellow: 0,
    red: 0,
    expiring: 0,
    inactive: 0,
    left: 0,
  };

  for (const { member, status } of items) {
    if (member.lifecycle_status === "inactive") {
      counts.inactive += 1;
    } else if (member.lifecycle_status === "left") {
      counts.left += 1;
    } else {
      counts.active += 1;
      counts[status.cardStatus] += 1;
      if (status.isExpiringSoon) counts.expiring += 1;
    }
  }
  return counts;
}

/**
 * Elastic-style multi-field, fuzzy, weighted search for gym members.
 * Supports multi-word queries ("rahul morning"), phone suffix ("3210"),
 * ID shortcuts ("42" -> "M-0042"), status keywords ("udhaar", "overdue", "red"),
 * and typo tolerance ("shrma" -> "Sharma").
 */
export function searchMembersElastic(
  items: readonly MemberWithStatus[],
  query: string
): ElasticSearchHit<MemberWithStatus>[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return items.map((item) => ({
      item,
      score: 1,
      matchedFields: [],
      highlights: {},
    }));
  }

  const terms = trimmed.split(/\s+/).filter(Boolean);
  const hits: ElasticSearchHit<MemberWithStatus>[] = [];

  for (const entry of items) {
    const { member, status } = entry;
    const phoneDigits = member.phone.replace(/\D/g, "");
    const codeLower = member.member_code.toLowerCase();
    const numericCode = codeLower.replace(/^[a-z]+-?0*/, "");

    const statusTags = [
      member.lifecycle_status,
      member.lifecycle_status === "active" ? status.cardStatus : "",
      status.cardStatus === "green" ? "paid" : "",
      status.cardStatus === "yellow" ? "udhaar credit pending" : "",
      status.cardStatus === "red" ? "expired pending renewal" : "",
      status.isOverduePromise ? "overdue promise" : "",
      status.isExpiringSoon ? "expiring soon" : "",
      member.inactive_reason ?? "",
      member.left_reason ?? "",
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    let totalScore = 0;
    let matchedAllTerms = true;
    const matchedFieldsSet = new Set<string>();

    for (const term of terms) {
      let bestTermScore = 0;
      const digitsTerm = term.replace(/\D/g, "");

      // 1. Member ID match (highest boost)
      if (codeLower === term || (numericCode && numericCode === term.replace(/^0+/, ""))) {
        bestTermScore = Math.max(bestTermScore, 140);
        matchedFieldsSet.add("member_code");
      } else if (codeLower.includes(term)) {
        bestTermScore = Math.max(bestTermScore, 110);
        matchedFieldsSet.add("member_code");
      }

      // 2. Phone digits match (prefix / suffix / substring)
      if (digitsTerm.length >= 2 && phoneDigits.includes(digitsTerm)) {
        const isSuffix = phoneDigits.endsWith(digitsTerm);
        bestTermScore = Math.max(bestTermScore, isSuffix ? 120 : 95);
        matchedFieldsSet.add("phone");
      }

      // 3. Name fuzzy & prefix match (weighted 1.2x)
      const nameScore = scoreTextTerm(member.full_name, term);
      if (nameScore > 0) {
        bestTermScore = Math.max(bestTermScore, Math.round(nameScore * 1.2));
        matchedFieldsSet.add("full_name");
      }

      // 4. Notes match
      if (member.notes) {
        const noteScore = scoreTextTerm(member.notes, term);
        if (noteScore > 0) {
          bestTermScore = Math.max(bestTermScore, Math.round(noteScore * 0.6));
          matchedFieldsSet.add("notes");
        }
      }

      // 5. Status / reason tag match
      const tagScore = scoreTextTerm(statusTags, term);
      if (tagScore >= 70) {
        bestTermScore = Math.max(bestTermScore, Math.round(tagScore * 0.55));
        matchedFieldsSet.add("status");
      }

      if (bestTermScore === 0) {
        matchedAllTerms = false;
        break;
      }
      totalScore += bestTermScore;
    }

    if (matchedAllTerms && totalScore > 0) {
      const highlights: Record<string, HighlightSpan[]> = {};
      if (matchedFieldsSet.has("full_name")) {
        const spans = findSubstringSpans(member.full_name, terms);
        if (spans.length > 0) highlights.full_name = spans;
      }
      if (matchedFieldsSet.has("member_code")) {
        const spans = findSubstringSpans(member.member_code, terms);
        if (spans.length > 0) highlights.member_code = spans;
      }
      if (matchedFieldsSet.has("phone")) {
        const spans = findSubstringSpans(member.phone, terms);
        if (spans.length > 0) highlights.phone = spans;
      }

      hits.push({
        item: entry,
        score: totalScore,
        matchedFields: Array.from(matchedFieldsSet),
        highlights,
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score);
}

export interface PaymentSearchRecord {
  payment: Payment;
  member: Member | null;
}

export function searchPaymentsElastic(
  records: readonly PaymentSearchRecord[],
  query: string
): ElasticSearchHit<PaymentSearchRecord>[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return records.map((item) => ({
      item,
      score: 1,
      matchedFields: [],
      highlights: {},
    }));
  }

  const terms = trimmed.split(/\s+/).filter(Boolean);
  const hits: ElasticSearchHit<PaymentSearchRecord>[] = [];

  for (const rec of records) {
    const { payment, member } = rec;
    let totalScore = 0;
    let allMatched = true;
    const fields = new Set<string>();

    const amountStr = String(payment.amount);
    const methodStr = payment.method.replace("_", " ").toLowerCase();
    const statusStr = payment.status.toLowerCase();

    for (const term of terms) {
      let best = 0;

      if (member) {
        const namePts = scoreTextTerm(member.full_name, term);
        if (namePts > 0) {
          best = Math.max(best, Math.round(namePts * 1.15));
          fields.add("member_name");
        }
        if (member.member_code.toLowerCase().includes(term)) {
          best = Math.max(best, 110);
          fields.add("member_code");
        }
        if (member.phone.replace(/\D/g, "").includes(term.replace(/\D/g, "")) && term.replace(/\D/g, "").length >= 2) {
          best = Math.max(best, 100);
          fields.add("phone");
        }
      }

      if (amountStr === term || amountStr.startsWith(term)) {
        best = Math.max(best, 105);
        fields.add("amount");
      }

      const methodPts = scoreTextTerm(`${methodStr} ${statusStr}`, term);
      if (methodPts >= 70) {
        best = Math.max(best, 75);
        fields.add("method");
      }

      if (payment.notes) {
        const notePts = scoreTextTerm(payment.notes, term);
        if (notePts > 0) {
          best = Math.max(best, Math.round(notePts * 0.65));
          fields.add("notes");
        }
      }

      if (best === 0) {
        allMatched = false;
        break;
      }
      totalScore += best;
    }

    if (allMatched && totalScore > 0) {
      hits.push({
        item: rec,
        score: totalScore,
        matchedFields: Array.from(fields),
        highlights: member
          ? {
              member_name: findSubstringSpans(member.full_name, terms),
            }
          : {},
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score);
}
