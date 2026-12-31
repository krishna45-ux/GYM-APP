import { APP_CONFIG } from "../constants/defaults";
import { diffDays } from "../format/date";
import type {
  CardColorStatus,
  DerivedMemberStatus,
  Member,
  MembershipCycle,
} from "../types/domain";

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function deriveMemberStatus(
  member: Pick<Member, "default_fee" | "lifecycle_status">,
  cycles: readonly MembershipCycle[],
  today: string,
  gymDefaultFee: number = APP_CONFIG.defaultMonthlyFee,
  expiringWindowDays: number = APP_CONFIG.expiringSoonWindowDays
): DerivedMemberStatus {
  const sorted = [...cycles].sort((a, b) => a.cycle_number - b.cycle_number);
  const totalPaidAllTime = roundMoney(
    sorted.reduce((sum, c) => sum + Number(c.amount_paid || 0), 0)
  );
  const fallbackFee =
    member.default_fee > 0 ? member.default_fee : gymDefaultFee;

  if (sorted.length === 0) {
    return {
      cardStatus: "red",
      activeCycle: null,
      latestCycle: null,
      totalOpenBalance: 0,
      pastUnpaidBalance: 0,
      renewalDueAmount: roundMoney(fallbackFee),
      pendingFeesTotal: roundMoney(fallbackFee),
      isOverduePromise: false,
      overduePromisedDate: null,
      isExpiringSoon: false,
      daysRemaining: null,
      daysExpired: null,
      expiredOver60Days: false,
      isPartialPaid: false,
      totalPaidAllTime,
    };
  }

  const latestCycle = sorted[sorted.length - 1]!;
  const activeCycle =
    sorted.find((c) => c.start_date <= today && today <= c.expiry_date) ?? null;
  const upcomingCycle =
    activeCycle === null
      ? sorted.find((c) => c.start_date > today) ?? null
      : null;
  const currentOrUpcoming = activeCycle ?? upcomingCycle;

  if (currentOrUpcoming) {
    const openCycles = sorted.filter(
      (c) =>
        c.start_date <= today || c.cycle_number <= currentOrUpcoming.cycle_number
    );
    const totalOpenBalance = roundMoney(
      openCycles.reduce((sum, c) => sum + Math.max(0, Number(c.balance_due || 0)), 0)
    );

    const overdueCycle = openCycles.find(
      (c) =>
        Number(c.balance_due || 0) > 0 &&
        c.promised_payment_date !== null &&
        c.promised_payment_date < today
    );

    const isPartialPaid =
      Number(currentOrUpcoming.amount_paid || 0) > 0 &&
      Number(currentOrUpcoming.balance_due || 0) > 0;

    const cardStatus: CardColorStatus =
      totalOpenBalance <= 0 ? "green" : "yellow";

    // Check if an immediate consecutive next cycle is already paid via early renewal
    const hasConsecutivePaidNextCycle = sorted.some(
      (c) =>
        c.cycle_number > currentOrUpcoming.cycle_number &&
        diffDays(currentOrUpcoming.expiry_date, c.start_date) <= 1 &&
        Number(c.balance_due || 0) <= 0
    );

    let effectiveExpiry = currentOrUpcoming.expiry_date;
    if (cardStatus === "green") {
      for (const candidate of sorted) {
        if (
          candidate.cycle_number > currentOrUpcoming.cycle_number &&
          diffDays(effectiveExpiry, candidate.start_date) <= 1 &&
          Number(candidate.balance_due || 0) <= 0
        ) {
          effectiveExpiry = candidate.expiry_date;
        }
      }
    }

    const rawRemaining = activeCycle
      ? diffDays(today, activeCycle.expiry_date) + 1
      : diffDays(today, currentOrUpcoming.expiry_date) + 1;
    const daysToCurrentExpiry = diffDays(today, currentOrUpcoming.expiry_date);
    const isExpiringSoon =
      !hasConsecutivePaidNextCycle &&
      daysToCurrentExpiry >= 0 &&
      daysToCurrentExpiry <= expiringWindowDays;

    return {
      cardStatus,
      activeCycle: currentOrUpcoming,
      latestCycle,
      totalOpenBalance,
      pastUnpaidBalance: 0,
      renewalDueAmount: 0,
      pendingFeesTotal: 0,
      isOverduePromise: Boolean(overdueCycle),
      overduePromisedDate: overdueCycle?.promised_payment_date ?? null,
      isExpiringSoon,
      daysRemaining: Math.max(1, rawRemaining),
      daysExpired: null,
      expiredOver60Days: false,
      isPartialPaid,
      totalPaidAllTime,
    };
  }

  // Expired (today > latestCycle.expiry_date)
  const daysExpired = Math.max(1, diffDays(latestCycle.expiry_date, today));
  const pastUnpaidBalance = roundMoney(
    sorted.reduce((sum, c) => sum + Math.max(0, Number(c.balance_due || 0)), 0)
  );
  const renewalDueAmount =
    pastUnpaidBalance > 0 ? 0 : roundMoney(fallbackFee);
  const pendingFeesTotal = roundMoney(pastUnpaidBalance + renewalDueAmount);

  return {
    cardStatus: "red",
    activeCycle: null,
    latestCycle,
    totalOpenBalance: pastUnpaidBalance,
    pastUnpaidBalance,
    renewalDueAmount,
    pendingFeesTotal,
    isOverduePromise: false,
    overduePromisedDate: null,
    isExpiringSoon: false,
    daysRemaining: null,
    daysExpired,
    expiredOver60Days:
      member.lifecycle_status === "active" &&
      daysExpired > APP_CONFIG.expiredNudgeThresholdDays,
    isPartialPaid:
      Number(latestCycle.amount_paid || 0) > 0 &&
      Number(latestCycle.balance_due || 0) > 0,
    totalPaidAllTime,
  };
}
