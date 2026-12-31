import { describe, expect, it } from "vitest";
import type { Member, MembershipCycle, MemberWithStatus, Payment } from "../types/domain";
import { calculateDashboardKPIs, calculateMonthlyReport } from "./kpi-calculator";
import { deriveMemberStatus } from "./status-engine";

function buildItem(
  id: string,
  memberOverrides: Partial<Member>,
  cycleOverrides: Partial<MembershipCycle>,
  today: string
): MemberWithStatus {
  const member: Member = {
    id,
    gym_id: "g1",
    member_code: `M-${id}`,
    full_name: `Member ${id}`,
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
    ...memberOverrides,
  };
  const cycle: MembershipCycle = {
    id: `c-${id}`,
    gym_id: "g1",
    member_id: id,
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
    ...cycleOverrides,
  };
  return {
    member,
    cycles: [cycle],
    status: deriveMemberStatus(member, [cycle], today),
  };
}

describe("kpi-calculator (zero double-counting & cash-basis revenue)", () => {
  it("computes clean partition of Green + Yellow + Red and separates Udhaar vs Pending", () => {
    const today = "2026-02-02";
    const items: MemberWithStatus[] = [
      // Green (active Jan 20 -> Feb 18, paid)
      buildItem(
        "1",
        { joining_date: "2026-01-20" },
        { start_date: "2026-01-20", expiry_date: "2026-02-18", amount_paid: 1000, balance_due: 0 },
        today
      ),
      // Yellow (active Feb 1 -> Mar 2, ₹600 udhaar)
      buildItem(
        "2",
        { joining_date: "2026-02-01" },
        { start_date: "2026-02-01", expiry_date: "2026-03-02", amount_paid: 400, balance_due: 600 },
        today
      ),
      // Red (expired Jan 30, renewal ₹1000 due)
      buildItem(
        "3",
        { joining_date: "2026-01-01" },
        { start_date: "2026-01-01", expiry_date: "2026-01-30", amount_paid: 1000, balance_due: 0 },
        today
      ),
      // Left member
      buildItem(
        "4",
        { lifecycle_status: "left", left_date: "2026-02-01" },
        { amount_paid: 1000, balance_due: 0 },
        today
      ),
    ];

    const payments: Payment[] = [
      {
        id: "p1",
        gym_id: "g1",
        member_id: "2",
        amount: 400,
        payment_date: "2026-02-01",
        method: "upi",
        status: "active",
        notes: null,
        void_reason: null,
        voided_at: null,
        idempotency_key: "k1",
        created_by: null,
        created_at: "2026-02-01T10:00:00Z",
        updated_at: "2026-02-01T10:00:00Z",
      },
      {
        id: "p2",
        gym_id: "g1",
        member_id: "2",
        amount: 9999,
        payment_date: "2026-02-01",
        method: "cash",
        status: "voided",
        notes: null,
        void_reason: "mistake",
        voided_at: "2026-02-01T10:05:00Z",
        idempotency_key: "k2",
        created_by: null,
        created_at: "2026-02-01T10:00:00Z",
        updated_at: "2026-02-01T10:05:00Z",
      },
    ];

    const kpis = calculateDashboardKPIs(items, payments, today);
    expect(kpis.totalActiveMembers).toBe(3);
    expect(kpis.greenCount + kpis.yellowCount + kpis.redCount).toBe(3);
    expect(kpis.currentMonthRevenue).toBe(400);
    expect(kpis.totalUdhaarAmount).toBe(600);
    expect(kpis.totalPendingFees).toBe(1000);
    expect(kpis.totalOutstanding).toBe(1600);
    expect(kpis.newJoiningsThisMonth).toBe(1);
    expect(kpis.leftCount).toBe(1);

    const febReport = calculateMonthlyReport("2026-02", items, payments);
    expect(febReport.totalNewJoinings).toBe(1);
    expect(febReport.totalMembersLeftInMonth).toBe(1);
    expect(febReport.netMemberGrowth).toBe(0);
    expect(febReport.totalFeeCollection).toBe(400);
    expect(febReport.collectionByMethod.upi).toBe(400);
  });
});
