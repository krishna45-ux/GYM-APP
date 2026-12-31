import { getMonthRange, getYearMonth } from "../format/date";
import type {
  DashboardKPIs,
  MemberWithStatus,
  MonthlyReportSummary,
  Payment,
  PaymentMethod,
} from "../types/domain";
import { roundMoney } from "./status-engine";

export function calculateDashboardKPIs(
  membersWithStatus: readonly MemberWithStatus[],
  payments: readonly Payment[],
  today: string
): DashboardKPIs {
  const currentMonth = getYearMonth(today);
  const { start: monthStart, end: monthEnd } = getMonthRange(currentMonth);

  let totalActiveMembers = 0;
  let greenCount = 0;
  let yellowCount = 0;
  let redCount = 0;
  let inactiveCount = 0;
  let leftCount = 0;

  let totalUdhaarAmount = 0;
  let pendingPastUnpaid = 0;
  let pendingRenewalDue = 0;
  let newJoiningsThisMonth = 0;
  let expiringSoonCount = 0;
  let expiredOver60DaysCount = 0;

  for (const item of membersWithStatus) {
    const { member, status } = item;

    if (
      member.joining_date >= monthStart &&
      member.joining_date <= monthEnd &&
      !member.is_anonymized
    ) {
      newJoiningsThisMonth += 1;
    }

    if (member.lifecycle_status === "inactive") {
      inactiveCount += 1;
      continue;
    }
    if (member.lifecycle_status === "left") {
      leftCount += 1;
      continue;
    }

    totalActiveMembers += 1;
    if (status.cardStatus === "green") {
      greenCount += 1;
    } else if (status.cardStatus === "yellow") {
      yellowCount += 1;
      totalUdhaarAmount = roundMoney(totalUdhaarAmount + status.totalOpenBalance);
    } else {
      redCount += 1;
      pendingPastUnpaid = roundMoney(
        pendingPastUnpaid + status.pastUnpaidBalance
      );
      pendingRenewalDue = roundMoney(
        pendingRenewalDue + status.renewalDueAmount
      );
    }

    if (status.isExpiringSoon) expiringSoonCount += 1;
    if (status.expiredOver60Days) expiredOver60DaysCount += 1;
  }

  let currentMonthRevenue = 0;
  for (const payment of payments) {
    if (
      payment.status === "active" &&
      payment.payment_date >= monthStart &&
      payment.payment_date <= monthEnd
    ) {
      currentMonthRevenue = roundMoney(
        currentMonthRevenue + Number(payment.amount || 0)
      );
    }
  }

  const totalPendingFees = roundMoney(pendingPastUnpaid + pendingRenewalDue);
  const totalOutstanding = roundMoney(totalUdhaarAmount + totalPendingFees);

  return {
    totalActiveMembers,
    greenCount,
    yellowCount,
    redCount,
    inactiveCount,
    leftCount,
    currentMonthRevenue,
    totalUdhaarAmount,
    pendingPastUnpaid,
    pendingRenewalDue,
    totalPendingFees,
    totalOutstanding,
    newJoiningsThisMonth,
    expiringSoonCount,
    expiredOver60DaysCount,
  };
}

export function calculateMonthlyReport(
  yearMonth: string,
  membersWithStatus: readonly MemberWithStatus[],
  payments: readonly Payment[]
): MonthlyReportSummary {
  const { start, end } = getMonthRange(yearMonth);

  let totalNewJoinings = 0;
  let totalRenewalsStarted = 0;
  let totalActiveMembersSnapshot = 0;
  let totalMembersLeftInMonth = 0;
  let totalPendingFeesCurrent = 0;
  let totalUdhaarCurrent = 0;

  for (const { member, cycles, status } of membersWithStatus) {
    if (
      member.joining_date >= start &&
      member.joining_date <= end &&
      !member.is_anonymized
    ) {
      totalNewJoinings += 1;
    }

    if (member.left_date && member.left_date >= start && member.left_date <= end) {
      totalMembersLeftInMonth += 1;
    }

    for (const cycle of cycles) {
      if (
        cycle.cycle_number > 1 &&
        cycle.start_date >= start &&
        cycle.start_date <= end
      ) {
        totalRenewalsStarted += 1;
      }
    }

    // Active snapshot during/as of selected month: joined <= end and not left before start
    const joinedBeforeMonthEnd = member.joining_date <= end;
    const leftBeforeMonthStart =
      member.left_date !== null && member.left_date < start;
    if (
      joinedBeforeMonthEnd &&
      !leftBeforeMonthStart &&
      member.lifecycle_status === "active"
    ) {
      totalActiveMembersSnapshot += 1;
    }

    if (member.lifecycle_status === "active") {
      if (status.cardStatus === "yellow") {
        totalUdhaarCurrent = roundMoney(
          totalUdhaarCurrent + status.totalOpenBalance
        );
      } else if (status.cardStatus === "red") {
        totalPendingFeesCurrent = roundMoney(
          totalPendingFeesCurrent + status.pendingFeesTotal
        );
      }
    }
  }

  const collectionByMethod: Record<PaymentMethod, number> = {
    cash: 0,
    upi: 0,
    bank_transfer: 0,
    other: 0,
  };
  let totalFeeCollection = 0;
  let paymentCount = 0;

  for (const payment of payments) {
    if (
      payment.status === "active" &&
      payment.payment_date >= start &&
      payment.payment_date <= end
    ) {
      const amt = Number(payment.amount || 0);
      totalFeeCollection = roundMoney(totalFeeCollection + amt);
      collectionByMethod[payment.method] = roundMoney(
        collectionByMethod[payment.method] + amt
      );
      paymentCount += 1;
    }
  }

  return {
    yearMonth,
    totalNewJoinings,
    totalRenewalsStarted,
    totalActiveMembersSnapshot,
    totalMembersLeftInMonth,
    netMemberGrowth: totalNewJoinings - totalMembersLeftInMonth,
    totalFeeCollection,
    totalPendingFeesCurrent,
    totalUdhaarCurrent,
    paymentCount,
    collectionByMethod,
  };
}
