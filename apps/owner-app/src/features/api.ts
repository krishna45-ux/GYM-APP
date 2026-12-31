import type {
  CycleAdjustment,
  GenderOption,
  Gym,
  LifecycleStatus,
  Member,
  MembershipCycle,
  MembershipPlan,
  MemberStatusEvent,
  MessageTemplate,
  ParsedCsvMemberRow,
  Payment,
  PaymentAuditLog,
  PaymentMethod,
} from "@gymkhata/shared";
import { supabase } from "@/lib/supabase";

export interface GymWorkspacePayload {
  members: Member[];
  cycles: MembershipCycle[];
  payments: Payment[];
  plans: MembershipPlan[];
  templates: MessageTemplate[];
}

export async function fetchGymWorkspace(
  gymId: string
): Promise<GymWorkspacePayload> {
  const [membersRes, cyclesRes, paymentsRes, plansRes, templatesRes] =
    await Promise.all([
      supabase
        .from("members")
        .select("*")
        .eq("gym_id", gymId)
        .order("created_at", { ascending: false }),
      supabase
        .from("membership_cycles")
        .select("*")
        .eq("gym_id", gymId)
        .order("cycle_number", { ascending: true }),
      supabase
        .from("payments")
        .select("*")
        .eq("gym_id", gymId)
        .order("payment_date", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("membership_plans")
        .select("*")
        .eq("gym_id", gymId)
        .order("duration_days", { ascending: true }),
      supabase
        .from("message_templates")
        .select("*")
        .eq("gym_id", gymId)
        .order("event_key", { ascending: true }),
    ]);

  if (membersRes.error) throw new Error(membersRes.error.message);
  if (cyclesRes.error) throw new Error(cyclesRes.error.message);
  if (paymentsRes.error) throw new Error(paymentsRes.error.message);
  if (plansRes.error) throw new Error(plansRes.error.message);
  if (templatesRes.error) throw new Error(templatesRes.error.message);

  return {
    members: (membersRes.data ?? []) as Member[],
    cycles: (cyclesRes.data ?? []) as MembershipCycle[],
    payments: (paymentsRes.data ?? []) as Payment[],
    plans: (plansRes.data ?? []) as MembershipPlan[],
    templates: (templatesRes.data ?? []) as MessageTemplate[],
  };
}

export async function fetchMemberHistoryDetails(memberId: string): Promise<{
  adjustments: CycleAdjustment[];
  auditLogs: PaymentAuditLog[];
  statusEvents: MemberStatusEvent[];
}> {
  const [adjRes, statusRes, paymentsRes] = await Promise.all([
    supabase
      .from("cycle_adjustments")
      .select("*, membership_cycles!inner(member_id)")
      .eq("membership_cycles.member_id", memberId)
      .order("created_at", { ascending: false }),
    supabase
      .from("member_status_events")
      .select("*")
      .eq("member_id", memberId)
      .order("created_at", { ascending: false }),
    supabase.from("payments").select("id").eq("member_id", memberId),
  ]);

  if (adjRes.error) throw new Error(adjRes.error.message);
  if (statusRes.error) throw new Error(statusRes.error.message);
  if (paymentsRes.error) throw new Error(paymentsRes.error.message);

  const paymentIds = (paymentsRes.data ?? []).map((p: { id: string }) => p.id);
  let auditLogs: PaymentAuditLog[] = [];
  if (paymentIds.length > 0) {
    const logsRes = await supabase
      .from("payment_audit_logs")
      .select("*")
      .in("payment_id", paymentIds)
      .order("created_at", { ascending: false });
    if (logsRes.error) throw new Error(logsRes.error.message);
    auditLogs = (logsRes.data ?? []) as PaymentAuditLog[];
  }

  return {
    adjustments: (adjRes.data ?? []) as CycleAdjustment[],
    auditLogs,
    statusEvents: (statusRes.data ?? []) as MemberStatusEvent[],
  };
}

export async function fetchPaymentAuditLogs(
  paymentId: string
): Promise<PaymentAuditLog[]> {
  const { data, error } = await supabase
    .from("payment_audit_logs")
    .select("*")
    .eq("payment_id", paymentId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as PaymentAuditLog[];
}

export async function onboardGymOwner(input: {
  gymName: string;
  ownerName: string;
  phone: string;
  city?: string;
  defaultFee: number;
  defaultDurationDays: number;
  defaultAdmissionFee: number;
  memberIdPrefix: string;
}) {
  const { data, error } = await supabase.rpc("onboard_gym_owner", {
    p_gym_name: input.gymName,
    p_owner_name: input.ownerName,
    p_phone: input.phone,
    p_city: input.city ?? null,
    p_default_fee: input.defaultFee,
    p_default_duration_days: input.defaultDurationDays,
    p_default_admission_fee: input.defaultAdmissionFee,
    p_member_id_prefix: input.memberIdPrefix,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function registerMemberRpc(input: {
  fullName: string;
  phone: string;
  joiningDate: string;
  monthlyFee: number;
  durationDays: number;
  admissionFee: number;
  discountAmount: number;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  promisedPaymentDate: string | null;
  gender?: GenderOption | null;
  dateOfBirth?: string | null;
  whatsappOptIn: boolean;
  smsOptIn: boolean;
  notes?: string | null;
  planId?: string | null;
  idempotencyKey: string;
}) {
  const { data, error } = await supabase.rpc("register_member", {
    p_full_name: input.fullName,
    p_phone: input.phone,
    p_joining_date: input.joiningDate,
    p_monthly_fee: input.monthlyFee,
    p_duration_days: input.durationDays,
    p_admission_fee: input.admissionFee,
    p_discount_amount: input.discountAmount,
    p_amount_paid: input.amountPaid,
    p_payment_method: input.paymentMethod,
    p_promised_payment_date: input.promisedPaymentDate,
    p_gender: input.gender ?? null,
    p_date_of_birth: input.dateOfBirth ?? null,
    p_whatsapp_opt_in: input.whatsappOptIn,
    p_sms_opt_in: input.smsOptIn,
    p_notes: input.notes ?? null,
    p_plan_id: input.planId ?? null,
    p_idempotency_key: input.idempotencyKey,
  });
  if (error) throw new Error(error.message);
  return data as {
    member_id: string;
    member_code: string;
    cycle_id: string;
    payment_id: string | null;
  };
}

export async function recordPaymentRpc(input: {
  memberId: string;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  idempotencyKey: string;
  createRenewalCycle: boolean;
  renewalAnchor: "continuous" | "fresh";
  renewalFee?: number;
  renewalDiscount?: number;
  renewalDurationDays?: number;
  promisedPaymentDate?: string | null;
  notes?: string | null;
  planId?: string | null;
}) {
  const { data, error } = await supabase.rpc("record_payment", {
    p_member_id: input.memberId,
    p_amount: input.amount,
    p_payment_date: input.paymentDate,
    p_method: input.method,
    p_idempotency_key: input.idempotencyKey,
    p_create_renewal_cycle: input.createRenewalCycle,
    p_renewal_anchor: input.renewalAnchor,
    p_renewal_fee: input.renewalFee ?? null,
    p_renewal_discount: input.renewalDiscount ?? 0,
    p_renewal_duration_days: input.renewalDurationDays ?? 30,
    p_promised_payment_date: input.promisedPaymentDate ?? null,
    p_notes: input.notes ?? null,
    p_plan_id: input.planId ?? null,
  });
  if (error) throw new Error(error.message);
  return data as {
    payment_id: string;
    credit_balance: number;
    idempotent_replay: boolean;
  };
}

export async function editPaymentRpc(input: {
  paymentId: string;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  notes: string | null;
  reason: string;
}) {
  const { data, error } = await supabase.rpc("edit_payment", {
    p_payment_id: input.paymentId,
    p_amount: input.amount,
    p_payment_date: input.paymentDate,
    p_method: input.method,
    p_notes: input.notes,
    p_reason: input.reason,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function voidPaymentRpc(input: {
  paymentId: string;
  reason: string;
}) {
  const { data, error } = await supabase.rpc("void_payment", {
    p_payment_id: input.paymentId,
    p_reason: input.reason,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function extendCycleRpc(input: {
  cycleId: string;
  daysAdded: number;
  reason: string;
}) {
  const { data, error } = await supabase.rpc("extend_cycle", {
    p_cycle_id: input.cycleId,
    p_days_added: input.daysAdded,
    p_reason: input.reason,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function updateMemberLifecycleRpc(input: {
  memberId: string;
  targetStatus: LifecycleStatus;
  eventDate: string;
  reason?: string | null;
  notes?: string | null;
  rejoinFee?: number | null;
  rejoinDurationDays?: number;
  rejoinAmountPaid?: number;
  rejoinMethod?: PaymentMethod;
  rejoinPromisedDate?: string | null;
}) {
  const { data, error } = await supabase.rpc("update_member_lifecycle", {
    p_member_id: input.memberId,
    p_target_status: input.targetStatus,
    p_event_date: input.eventDate,
    p_reason: input.reason ?? null,
    p_notes: input.notes ?? null,
    p_rejoin_fee: input.rejoinFee ?? null,
    p_rejoin_duration_days: input.rejoinDurationDays ?? 30,
    p_rejoin_amount_paid: input.rejoinAmountPaid ?? 0,
    p_rejoin_method: input.rejoinMethod ?? "cash",
    p_rejoin_promised_date: input.rejoinPromisedDate ?? null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function anonymizeMemberRpc(input: {
  memberId: string;
  photoUrl?: string | null;
  reason?: string;
}) {
  if (
    input.photoUrl &&
    !input.photoUrl.startsWith("http") &&
    !input.photoUrl.startsWith("file://") &&
    !input.photoUrl.startsWith("data:")
  ) {
    await supabase.storage
      .from("gym-media")
      .remove([input.photoUrl])
      .catch(() => {});
  }

  const { data, error } = await supabase.rpc("anonymize_member", {
    p_member_id: input.memberId,
    p_reason: input.reason ?? "Member requested data erasure",
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function importMembersBatchRpc(rows: ParsedCsvMemberRow[]) {
  const validPayload = rows
    .filter((r) => r.errors.length === 0)
    .map((r) => ({
      fullName: r.fullName,
      phone: r.phone,
      joiningDate: r.joiningDate,
      monthlyFee: r.monthlyFee,
      amountPaid: r.amountPaid,
      paymentMethod: r.paymentMethod,
      promisedPaymentDate: r.promisedPaymentDate,
      durationDays: r.durationDays,
      admissionFee: r.admissionFee,
      notes: r.notes,
    }));

  const { data, error } = await supabase.rpc("import_members_batch", {
    p_rows: validPayload,
  });
  if (error) throw new Error(error.message);
  return data as { imported_count: number };
}

export async function updateGymSettings(
  gymId: string,
  patch: Partial<
    Pick<
      Gym,
      | "name"
      | "phone"
      | "address"
      | "city"
      | "state"
      | "member_id_prefix"
      | "default_fee"
      | "default_duration_days"
      | "default_admission_fee"
      | "logo_url"
      | "reminder_settings_json"
    >
  >
) {
  const { error } = await supabase.from("gyms").update(patch).eq("id", gymId);
  if (error) throw new Error(error.message);
}

export async function updateMemberNotesOrPhoto(
  memberId: string,
  patch: Partial<
    Pick<
      Member,
      | "full_name"
      | "phone"
      | "notes"
      | "photo_url"
      | "whatsapp_opt_in"
      | "sms_opt_in"
      | "gender"
      | "date_of_birth"
      | "default_fee"
    >
  >
) {
  const { error } = await supabase
    .from("members")
    .update(patch)
    .eq("id", memberId);
  if (error) throw new Error(error.message);
}

export async function saveMessageTemplate(
  templateId: string,
  bodyTemplate: string,
  title: string
) {
  const { error } = await supabase
    .from("message_templates")
    .update({ body_template: bodyTemplate, title })
    .eq("id", templateId);
  if (error) throw new Error(error.message);
}

export async function logDeepLinkMessage(input: {
  gymId: string;
  memberId: string;
  templateId?: string | null;
  channel: "whatsapp" | "sms";
  category: "utility" | "marketing";
  renderedBody: string;
}) {
  await supabase.from("message_logs").insert({
    gym_id: input.gymId,
    member_id: input.memberId,
    template_id: input.templateId ?? null,
    channel: input.channel,
    category: input.category,
    mode: "deep_link",
    rendered_body: input.renderedBody,
    status: "opened",
  });
}

export async function upsertMembershipPlan(input: {
  id?: string;
  gymId: string;
  name: string;
  durationDays: number;
  feeAmount: number;
  isDefault: boolean;
}) {
  if (input.isDefault) {
    await supabase
      .from("membership_plans")
      .update({ is_default: false })
      .eq("gym_id", input.gymId);
  }
  if (input.id) {
    const { error } = await supabase
      .from("membership_plans")
      .update({
        name: input.name,
        duration_days: input.durationDays,
        fee_amount: input.feeAmount,
        is_default: input.isDefault,
      })
      .eq("id", input.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("membership_plans").insert({
      gym_id: input.gymId,
      name: input.name,
      duration_days: input.durationDays,
      fee_amount: input.feeAmount,
      is_default: input.isDefault,
      is_active: true,
    });
    if (error) throw new Error(error.message);
  }
}

export async function deleteMyOwnerAccount(gymId: string | null) {
  if (gymId) {
    const folders = [gymId, `${gymId}/members`];
    for (const folder of folders) {
      const { data: files } = await supabase.storage
        .from("gym-media")
        .list(folder, { limit: 1000 });
      const paths = (files ?? [])
        .filter((f) => f.name && f.id)
        .map((f) => `${folder}/${f.name}`);
      if (paths.length > 0) {
        await supabase.storage
          .from("gym-media")
          .remove(paths)
          .catch(() => {});
      }
    }
  }

  const { data, error } = await supabase.rpc("delete_my_owner_account", {
    p_confirm_text: "DELETE",
  });
  if (error) throw new Error(error.message);
  return data;
}
