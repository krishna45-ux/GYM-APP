import { isValidIsoDate } from "../format/date";
import { normalizePhoneDigits } from "../format/member-id";
import type { PaymentMethod } from "../types/domain";

export interface ParsedCsvMemberRow {
  rowNumber: number;
  fullName: string;
  phone: string;
  joiningDate: string;
  monthlyFee: number;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  promisedPaymentDate: string | null;
  durationDays: number;
  admissionFee: number;
  notes: string | null;
  errors: string[];
}

export function parseCsvMatrix(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.length > 0));
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parsePaymentMethod(raw: string | undefined): PaymentMethod {
  const normalized = (raw ?? "").toLowerCase().trim();
  if (normalized === "upi") return "upi";
  if (normalized === "bank" || normalized === "bank_transfer") {
    return "bank_transfer";
  }
  if (normalized === "other") return "other";
  return "cash";
}

export function parseMembersImportCsv(
  csvText: string,
  defaults: { fee: number; durationDays: number; today: string }
): ParsedCsvMemberRow[] {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) return [];

  const headers = matrix[0]!.map(normalizeHeader);
  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const nameIdx = findCol(["fullname", "name", "membername"]);
  const phoneIdx = findCol(["phone", "mobile", "mobilenumber", "contact"]);
  const joinIdx = findCol(["joiningdate", "joindate", "startdate"]);
  const feeIdx = findCol(["monthlyfee", "fee", "amount", "planfee"]);
  const paidIdx = findCol(["amountpaid", "paid", "paidamount", "received"]);
  const methodIdx = findCol(["paymentmethod", "method", "mode"]);
  const dueIdx = findCol(["promiseddate", "duedate", "paymentduedate"]);
  const durationIdx = findCol(["durationdays", "duration", "days"]);
  const admissionIdx = findCol(["admissionfee", "joiningfee"]);
  const notesIdx = findCol(["notes", "remark", "remarks"]);

  const out: ParsedCsvMemberRow[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const rawRow = matrix[i]!;
    const get = (idx: number): string =>
      idx >= 0 ? (rawRow[idx] ?? "").trim() : "";

    const errors: string[] = [];
    const fullName = get(nameIdx);
    const rawPhone = get(phoneIdx);
    const phoneDigits = normalizePhoneDigits(rawPhone);
    const joiningDate = get(joinIdx) || defaults.today;
    const rawFee = get(feeIdx);
    const monthlyFee = rawFee ? Number(rawFee) : defaults.fee;
    const rawPaid = get(paidIdx);
    const amountPaid = rawPaid ? Number(rawPaid) : 0;
    const rawDue = get(dueIdx);
    const promisedPaymentDate = rawDue || null;
    const rawDuration = get(durationIdx);
    const durationDays = rawDuration
      ? Math.trunc(Number(rawDuration))
      : defaults.durationDays;
    const rawAdmission = get(admissionIdx);
    const admissionFee = rawAdmission ? Number(rawAdmission) : 0;

    if (!fullName || fullName.length < 2) {
      errors.push("Full name is required (min 2 chars).");
    }
    if (phoneDigits.length < 10) {
      errors.push("Valid 10+ digit mobile number is required.");
    }
    if (!isValidIsoDate(joiningDate)) {
      errors.push(`Invalid joining_date "${joiningDate}" (expected YYYY-MM-DD).`);
    }
    if (!Number.isFinite(monthlyFee) || monthlyFee < 0) {
      errors.push("Invalid monthly fee.");
    }
    if (!Number.isFinite(amountPaid) || amountPaid < 0) {
      errors.push("Invalid amount paid.");
    }
    if (promisedPaymentDate && !isValidIsoDate(promisedPaymentDate)) {
      errors.push(
        `Invalid due_date "${promisedPaymentDate}" (expected YYYY-MM-DD).`
      );
    }
    if (!Number.isInteger(durationDays) || durationDays < 1) {
      errors.push("Duration days must be >= 1.");
    }
    if (!Number.isFinite(admissionFee) || admissionFee < 0) {
      errors.push("Invalid admission fee.");
    }

    out.push({
      rowNumber: i + 1,
      fullName,
      phone: rawPhone,
      joiningDate,
      monthlyFee,
      amountPaid,
      paymentMethod: parsePaymentMethod(get(methodIdx)),
      promisedPaymentDate,
      durationDays,
      admissionFee,
      notes: get(notesIdx) || null,
      errors,
    });
  }

  return out;
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) for string cells.
  const str =
    typeof value === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsvString(
  headers: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[]
): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const r of rows) {
    lines.push(r.map(escapeCsvCell).join(","));
  }
  return lines.join("\n");
}
