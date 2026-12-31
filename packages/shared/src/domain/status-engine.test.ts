import { describe, expect, it } from "vitest";
import type { Member, MembershipCycle } from "../types/domain";
import { deriveMemberStatus } from "./status-engine";

function makeMember(overrides: Partial<Member> = {}): Member {
  return {
    id: "mem-1",
    gym_id: "gym-1",
    member_code: "M-0001",
    full_name: "Rahul Sharma",
    phone: "+919876543210",
    joining_date: "2026-01-01",
    default_fee: 1000,
    default_duration_days: 30,
    photo_url: null,
    gender: null,
    date_of_birth: null,
    notes: null,
    whatsapp_opt_in: true,
    sms_opt_in: true,
    lifecycle_status: "active",
    inactive_date: null,
    inactive_reason: null,
    left_date: null,
    left_reason: null,
    credit_balance: 0,
    is_anonymized: false,
    anonymized_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeCycle(overrides: Partial<MembershipCycle> = {}): MembershipCycle {
  return {
    id: "cyc-1",
    gym_id: "gym-1",
    member_id: "mem-1",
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
    amount_paid: 1000,
    balance_due: 0,
    promised_payment_date: null,
    anchor_type: "initial",
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("deriveMemberStatus (Green / Yellow / Red state machine)", () => {
  it("returns GREEN when active cycle is paid in full", () => {
    const res = deriveMemberStatus(makeMember(), [makeCycle()], "2026-01-15");
    expect(res.cardStatus).toBe("green");
    expect(res.totalOpenBalance).toBe(0);
    expect(res.daysRemaining).toBe(16); // Jan 15 .. Jan 30 inclusive = 16
    expect(res.isExpiringSoon).toBe(false);
  });

  it("flags Expiring Soon within 5 days unless next consecutive cycle is already paid", () => {
    const expiring = deriveMemberStatus(makeMember(), [makeCycle()], "2026-01-25");
    expect(expiring.cardStatus).toBe("green");
    expect(expiring.isExpiringSoon).toBe(true);
    expect(expiring.daysRemaining).toBe(6);

    const earlyRenewed = deriveMemberStatus(
      makeMember(),
      [
        makeCycle(),
        makeCycle({
          id: "cyc-2",
          cycle_number: 2,
          start_date: "2026-01-31",
          original_expiry_date: "2026-03-01",
          expiry_date: "2026-03-01",
          amount_paid: 1000,
          balance_due: 0,
          anchor_type: "early_renewal",
        }),
      ],
      "2026-01-28"
    );
    expect(earlyRenewed.cardStatus).toBe("green");
    expect(earlyRenewed.isExpiringSoon).toBe(false);
  });

  it("returns YELLOW for ₹0 or partial udhaar and sets Overdue Promise when due date passed", () => {
    const udhaar = makeCycle({
      amount_paid: 400,
      balance_due: 600,
      promised_payment_date: "2026-01-03",
    });

    const beforeDue = deriveMemberStatus(makeMember(), [udhaar], "2026-01-03");
    expect(beforeDue.cardStatus).toBe("yellow");
    expect(beforeDue.isPartialPaid).toBe(true);
    expect(beforeDue.isOverduePromise).toBe(false);
    expect(beforeDue.totalOpenBalance).toBe(600);

    const afterDue = deriveMemberStatus(makeMember(), [udhaar], "2026-01-04");
    expect(afterDue.cardStatus).toBe("yellow");
    expect(afterDue.isOverduePromise).toBe(true);
    expect(afterDue.overduePromisedDate).toBe("2026-01-03");
  });

  it("transitions to RED on day after expiry and does NOT stack ghost debt across missed months", () => {
    const paidCycle = makeCycle({ amount_paid: 1000, balance_due: 0 });
    const dayAfter = deriveMemberStatus(makeMember(), [paidCycle], "2026-01-31");
    expect(dayAfter.cardStatus).toBe("red");
    expect(dayAfter.daysExpired).toBe(1);
    expect(dayAfter.pastUnpaidBalance).toBe(0);
    expect(dayAfter.renewalDueAmount).toBe(1000);
    expect(dayAfter.pendingFeesTotal).toBe(1000);

    // 90 days later still shows 1 pending renewal cycle (₹1000) + expiredOver60Days nudge
    const wayLater = deriveMemberStatus(makeMember(), [paidCycle], "2026-04-30");
    expect(wayLater.cardStatus).toBe("red");
    expect(wayLater.daysExpired).toBe(90);
    expect(wayLater.pendingFeesTotal).toBe(1000);
    expect(wayLater.expiredOver60Days).toBe(true);
  });

  it("keeps expired partial/unpaid cycle as RED with exact pastUnpaidBalance (no double count)", () => {
    const unpaidExpired = makeCycle({ amount_paid: 300, balance_due: 700 });
    const res = deriveMemberStatus(makeMember(), [unpaidExpired], "2026-02-05");
    expect(res.cardStatus).toBe("red");
    expect(res.pastUnpaidBalance).toBe(700);
    expect(res.renewalDueAmount).toBe(0);
    expect(res.pendingFeesTotal).toBe(700);
    expect(res.isPartialPaid).toBe(true);
  });
});
