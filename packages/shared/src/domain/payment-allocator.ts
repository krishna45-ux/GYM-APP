import {
  calculateInclusiveExpiry,
  getNextContinuousStart,
} from "../format/date";
import type { CycleAnchorType, MembershipCycle, Payment } from "../types/domain";
import { roundMoney } from "./status-engine";

export interface AllocationPreviewLine {
  cycleId: string | "NEW_CYCLE";
  cycleNumber: number;
  label: string;
  amountApplied: number;
  remainingBalanceAfter: number;
}

export interface PaymentAllocationPreviewInput {
  cycles: readonly MembershipCycle[];
  paymentAmount: number;
  existingCreditBalance: number;
  applyExistingCredit: boolean;
  createRenewalCycle: boolean;
  renewalAnchor: "continuous" | "fresh";
  paymentDate: string;
  renewalFee: number;
  renewalDiscount?: number;
  renewalDurationDays?: number;
}

export interface PaymentAllocationPreviewResult {
  creditUsed: number;
  totalAvailablePool: number;
  allocations: AllocationPreviewLine[];
  newCyclePreview: {
    cycleNumber: number;
    startDate: string;
    expiryDate: string;
    anchorType: CycleAnchorType;
    netFee: number;
    amountPaid: number;
    balanceDue: number;
  } | null;
  overpaymentCreditAdded: number;
  resultingCreditBalance: number;
}

export function previewPaymentAllocation(
  input: PaymentAllocationPreviewInput
): PaymentAllocationPreviewResult {
  const sorted = [...input.cycles].sort((a, b) => a.cycle_number - b.cycle_number);
  const paymentAmount = roundMoney(Math.max(0, input.paymentAmount));
  const availableCredit = roundMoney(Math.max(0, input.existingCreditBalance));
  const creditUsed = input.applyExistingCredit ? availableCredit : 0;

  let pool = roundMoney(paymentAmount + creditUsed);
  const allocations: AllocationPreviewLine[] = [];

  for (const cycle of sorted) {
    const due = roundMoney(Math.max(0, Number(cycle.balance_due || 0)));
    if (due <= 0 || pool <= 0) continue;

    const applied = roundMoney(Math.min(pool, due));
    pool = roundMoney(pool - applied);
    allocations.push({
      cycleId: cycle.id,
      cycleNumber: cycle.cycle_number,
      label: `Cycle #${cycle.cycle_number} (${cycle.start_date} → ${cycle.expiry_date})`,
      amountApplied: applied,
      remainingBalanceAfter: roundMoney(due - applied),
    });
  }

  let newCyclePreview: PaymentAllocationPreviewResult["newCyclePreview"] = null;

  if (input.createRenewalCycle) {
    const latest = sorted[sorted.length - 1] ?? null;
    const nextCycleNumber = latest ? latest.cycle_number + 1 : 1;
    const durationDays = input.renewalDurationDays ?? 30;
    const startDate =
      input.renewalAnchor === "continuous" && latest
        ? getNextContinuousStart(latest.expiry_date)
        : input.paymentDate;
    const expiryDate = calculateInclusiveExpiry(startDate, durationDays);
    const netFee = roundMoney(
      Math.max(0, input.renewalFee - (input.renewalDiscount ?? 0))
    );

    const appliedToNew = roundMoney(Math.min(pool, netFee));
    pool = roundMoney(pool - appliedToNew);

    const anchorType: CycleAnchorType = !latest
      ? "initial"
      : input.renewalAnchor === "continuous"
        ? latest.expiry_date >= input.paymentDate
          ? "early_renewal"
          : "continuous"
        : "fresh";

    if (appliedToNew > 0 || netFee === 0) {
      allocations.push({
        cycleId: "NEW_CYCLE",
        cycleNumber: nextCycleNumber,
        label: `Cycle #${nextCycleNumber} (${startDate} → ${expiryDate})`,
        amountApplied: appliedToNew,
        remainingBalanceAfter: roundMoney(netFee - appliedToNew),
      });
    }

    newCyclePreview = {
      cycleNumber: nextCycleNumber,
      startDate,
      expiryDate,
      anchorType,
      netFee,
      amountPaid: appliedToNew,
      balanceDue: roundMoney(netFee - appliedToNew),
    };
  }

  const overpaymentCreditAdded = roundMoney(Math.max(0, pool));
  const untouchedCredit = input.applyExistingCredit ? 0 : availableCredit;
  const resultingCreditBalance = roundMoney(
    untouchedCredit + overpaymentCreditAdded
  );

  return {
    creditUsed,
    totalAvailablePool: roundMoney(paymentAmount + creditUsed),
    allocations,
    newCyclePreview,
    overpaymentCreditAdded,
    resultingCreditBalance,
  };
}

/**
 * Replays all non-voided payments chronologically across cycles to verify FIFO balances
 * and remaining credit balance (matches PostgreSQL replay_member_ledger RPC).
 */
export function replayMemberLedger(
  cycles: readonly MembershipCycle[],
  payments: readonly Payment[]
): {
  cycles: MembershipCycle[];
  creditBalance: number;
} {
  const clonedCycles: MembershipCycle[] = [...cycles]
    .sort((a, b) => a.cycle_number - b.cycle_number)
    .map((c) => ({
      ...c,
      amount_paid: 0,
      balance_due: roundMoney(Math.max(0, c.net_total_due)),
    }));

  const activePayments = [...payments]
    .filter((p) => p.status === "active")
    .sort((a, b) => {
      if (a.payment_date !== b.payment_date) {
        return a.payment_date.localeCompare(b.payment_date);
      }
      return a.created_at.localeCompare(b.created_at);
    });

  let pool = 0;
  for (const p of activePayments) {
    pool = roundMoney(pool + Number(p.amount || 0));
    for (const cycle of clonedCycles) {
      if (cycle.balance_due <= 0 || pool <= 0) continue;
      const applied = roundMoney(Math.min(pool, cycle.balance_due));
      cycle.amount_paid = roundMoney(cycle.amount_paid + applied);
      cycle.balance_due = roundMoney(cycle.balance_due - applied);
      pool = roundMoney(pool - applied);
    }
  }

  return {
    cycles: clonedCycles,
    creditBalance: roundMoney(Math.max(0, pool)),
  };
}
