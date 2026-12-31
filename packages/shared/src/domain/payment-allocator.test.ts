import { describe, expect, it } from "vitest";
import type { MembershipCycle, Payment } from "../types/domain";
import {
  previewPaymentAllocation,
  replayMemberLedger,
} from "./payment-allocator";

function cycle(overrides: Partial<MembershipCycle>): MembershipCycle {
  return {
    id: "c1",
    gym_id: "g1",
    member_id: "m1",
    plan_id: null,
    cycle_number: 1,
    start_date: "2026-01-01",
    original_expiry_date: "2026-01-30",
    expiry_date: "2026-01-30",
    duration_days: 30,
    base_fee: 1000,
    discount_amount: 0,
    admission_fee: 0,
    net_total_due: 1000,
    amount_paid: 0,
    balance_due: 1000,
    promised_payment_date: null,
    anchor_type: "initial",
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("payment-allocator (FIFO, late renewals, early renewals, credit & replay)", () => {
  it("settles oldest unpaid udhaar first (FIFO), then continuous renewal cycle, then excess credit", () => {
    const c1 = cycle({
      id: "c1",
      cycle_number: 1,
      amount_paid: 600,
      balance_due: 400,
    });

    const preview = previewPaymentAllocation({
      cycles: [c1],
      paymentAmount: 1500,
      existingCreditBalance: 100,
      applyExistingCredit: true,
      createRenewalCycle: true,
      renewalAnchor: "continuous",
      paymentDate: "2026-02-05",
      renewalFee: 1000,
      renewalDurationDays: 30,
    });

    expect(preview.creditUsed).toBe(100);
    expect(preview.totalAvailablePool).toBe(1600);
    expect(preview.allocations[0]).toMatchObject({
      cycleId: "c1",
      amountApplied: 400,
      remainingBalanceAfter: 0,
    });
    expect(preview.newCyclePreview).toMatchObject({
      cycleNumber: 2,
      startDate: "2026-01-31",
      expiryDate: "2026-03-01",
      anchorType: "continuous",
      amountPaid: 1000,
      balanceDue: 0,
    });
    expect(preview.overpaymentCreditAdded).toBe(200);
    expect(preview.resultingCreditBalance).toBe(200);
  });

  it("supports fresh anchor toggle when owner resets cycle start date on late renewal", () => {
    const c1 = cycle({
      id: "c1",
      cycle_number: 1,
      amount_paid: 1000,
      balance_due: 0,
    });

    const preview = previewPaymentAllocation({
      cycles: [c1],
      paymentAmount: 1000,
      existingCreditBalance: 0,
      applyExistingCredit: true,
      createRenewalCycle: true,
      renewalAnchor: "fresh",
      paymentDate: "2026-02-05",
      renewalFee: 1000,
      renewalDurationDays: 30,
    });

    expect(preview.newCyclePreview).toMatchObject({
      startDate: "2026-02-05",
      expiryDate: "2026-03-06",
      anchorType: "fresh",
      balanceDue: 0,
    });
  });

  it("replays member ledger accurately when a payment is voided or edited", () => {
    const cycles = [
      cycle({ id: "c1", cycle_number: 1, net_total_due: 1000 }),
      cycle({
        id: "c2",
        cycle_number: 2,
        start_date: "2026-01-31",
        original_expiry_date: "2026-03-01",
        expiry_date: "2026-03-01",
        net_total_due: 1000,
      }),
    ];

    const payments: Payment[] = [
      {
        id: "p1",
        gym_id: "g1",
        member_id: "m1",
        amount: 600,
        payment_date: "2026-01-01",
        method: "cash",
        status: "active",
        notes: null,
        void_reason: null,
        voided_at: null,
        idempotency_key: "k1",
        created_by: null,
        created_at: "2026-01-01T10:00:00Z",
        updated_at: "2026-01-01T10:00:00Z",
      },
      {
        id: "p2",
        gym_id: "g1",
        member_id: "m1",
        amount: 1500,
        payment_date: "2026-02-01",
        method: "upi",
        status: "voided",
        notes: null,
        void_reason: "Wrong member",
        voided_at: "2026-02-01T11:00:00Z",
        idempotency_key: "k2",
        created_by: null,
        created_at: "2026-02-01T10:00:00Z",
        updated_at: "2026-02-01T11:00:00Z",
      },
      {
        id: "p3",
        gym_id: "g1",
        member_id: "m1",
        amount: 1000,
        payment_date: "2026-02-01",
        method: "upi",
        status: "active",
        notes: null,
        void_reason: null,
        voided_at: null,
        idempotency_key: "k3",
        created_by: null,
        created_at: "2026-02-01T11:05:00Z",
        updated_at: "2026-02-01T11:05:00Z",
      },
    ];

    const replayed = replayMemberLedger(cycles, payments);
    // Total active = 600 + 1000 = 1600 -> c1 paid 1000 (bal 0), c2 paid 600 (bal 400)
    expect(replayed.cycles[0]).toMatchObject({ amount_paid: 1000, balance_due: 0 });
    expect(replayed.cycles[1]).toMatchObject({ amount_paid: 600, balance_due: 400 });
    expect(replayed.creditBalance).toBe(0);
  });
});
