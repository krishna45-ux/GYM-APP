import { describe, expect, it } from "vitest";
import type { Member, MembershipCycle, MemberWithStatus, Payment } from "../types/domain";
import {
  computeMemberFacets,
  damerauLevenshtein,
  searchMembersElastic,
  searchPaymentsElastic,
} from "./elastic-search";
import { deriveMemberStatus } from "./status-engine";

function makeEntry(
  id: string,
  code: string,
  name: string,
  phone: string,
  notes: string | null,
  balance: number,
  lifecycle: Member["lifecycle_status"] = "active"
): MemberWithStatus {
  const member: Member = {
    id,
    gym_id: "g1",
    member_code: code,
    full_name: name,
    phone,
    joining_date: "2026-01-01",
    default_fee: 1000,
    default_duration_days: 30,
    photo_url: null,
    gender: null,
    date_of_birth: null,
    notes,
    whatsapp_opt_in: true,
    sms_opt_in: true,
    lifecycle_status: lifecycle,
    inactive_date: lifecycle === "inactive" ? "2026-01-10" : null,
    inactive_reason: lifecycle === "inactive" ? "Lack of time" : null,
    left_date: null,
    left_reason: null,
    credit_balance: 0,
    is_anonymized: false,
    anonymized_at: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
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
    amount_paid: 1000 - balance,
    balance_due: balance,
    promised_payment_date: null,
    anchor_type: "initial",
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
  };
  return {
    member,
    cycles: [cycle],
    status: deriveMemberStatus(member, [cycle], "2026-01-15"),
  };
}

describe("elastic-search engine", () => {
  const sample = [
    makeEntry("1", "M-0001", "Rahul Sharma", "+919876543210", "Morning 7 AM batch", 0),
    makeEntry("2", "M-0002", "Priya Deshmukh", "+919822334455", "Cardio strength", 0),
    makeEntry("3", "M-0003", "Suresh Patel", "+919898989898", "Partial balance pending", 600),
    makeEntry("4", "M-0042", "Vikram Joshi", "+919765432109", "Evening", 0, "inactive"),
  ];

  it("handles transpositions & typos via Damerau-Levenshtein", () => {
    expect(damerauLevenshtein("rhul", "rahul", 2)).toBe(1);
    expect(damerauLevenshtein("shrma", "sharma", 2)).toBe(1);

    const hits = searchMembersElastic(sample, "rhul shrma");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.item.member.member_code).toBe("M-0001");
  });

  it("supports ID shortcuts, phone suffixes, status tags & highlights", () => {
    const byId = searchMembersElastic(sample, "42");
    expect(byId[0]!.item.member.full_name).toBe("Vikram Joshi");

    const byPhone = searchMembersElastic(sample, "3210");
    expect(byPhone[0]!.item.member.member_code).toBe("M-0001");
    expect(byPhone[0]!.highlights.phone).toEqual([{ start: 9, end: 13 }]);

    const byStatus = searchMembersElastic(sample, "udhaar");
    expect(byStatus.map((h) => h.item.member.member_code)).toEqual(["M-0003"]);
  });

  it("computes live facet counts and searches payment entries", () => {
    const facets = computeMemberFacets(sample);
    expect(facets).toMatchObject({ all: 4, active: 3, green: 2, yellow: 1, inactive: 1 });

    const pay: Payment = {
      id: "p1",
      gym_id: "g1",
      member_id: "3",
      amount: 400,
      payment_date: "2026-01-10",
      method: "upi",
      status: "active",
      notes: "GPay transfer",
      void_reason: null,
      voided_at: null,
      idempotency_key: "k1",
      created_by: null,
      created_at: "2026-01-10T00:00:00Z",
      updated_at: "2026-01-10T00:00:00Z",
    };

    const payHits = searchPaymentsElastic([{ payment: pay, member: sample[2]!.member }], "suresh upi 400");
    expect(payHits).toHaveLength(1);
    expect(payHits[0]!.matchedFields).toContain("amount");
    expect(payHits[0]!.matchedFields).toContain("method");
  });
});
