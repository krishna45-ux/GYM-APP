import type {
  GymAccountStatus,
  SubscriptionPlan,
  SubscriptionPlanCode,
} from "@gymkhata/shared";
import { supabase } from "@/lib/supabase";

export interface PlatformOverview {
  total_gyms: number;
  active_gyms: number;
  pending_approval_gyms?: number;
  total_active_members: number;
  current_month_saas_revenue_inr: number;
}

export interface AdminGymRow {
  id: string;
  name: string;
  phone: string | null;
  email?: string | null;
  address?: string | null;
  city: string | null;
  state?: string | null;
  timezone?: string | null;
  currency?: string | null;
  member_id_prefix?: string | null;
  default_fee?: number | null;
  default_duration_days?: number | null;
  default_admission_fee?: number | null;
  account_status: GymAccountStatus;
  created_at: string;
  owner_name?: string | null;
  owner_phone?: string | null;
  owner_email?: string | null;
  active_members: number;
  inactive_members?: number;
  left_members?: number;
  total_members: number;
  new_members_30d?: number;
  payments_count_30d?: number;
  last_activity_at?: string | null;
  effective_subscription_status: string;
  plan_code: SubscriptionPlanCode | null;
  plan_name: string | null;
  max_active_members?: number | null;
  starts_at?: string | null;
  ends_at: string | null;
  grace_ends_at: string | null;
  saas_total_paid_inr?: number;
  saas_payment_count?: number;
  last_saas_payment_date?: string | null;
}

export interface AdminSubscriptionHistoryItem {
  id: string;
  plan_code: SubscriptionPlanCode;
  plan_name: string;
  status: string;
  starts_at: string;
  ends_at: string;
  grace_ends_at: string;
  notes: string | null;
  created_at: string;
}

export interface AdminGymDetail extends AdminGymRow {
  last_member_added_at?: string | null;
  last_payment_at?: string | null;
  plan_monthly_price_inr?: number | null;
  limits_json?: SubscriptionPlan["limits_json"] | null;
  subscription_notes?: string | null;
  subscription_history?: AdminSubscriptionHistoryItem[];
}

export interface AdminSaasPaymentRow {
  id: string;
  gym_id: string;
  amount_inr: number;
  payment_date: string;
  method: "upi" | "bank_transfer" | "cash" | "other";
  reference_no: string | null;
  notes: string | null;
  created_at: string;
}

export async function fetchAdminContext() {
  const { data, error } = await supabase.rpc("get_my_gym_context");
  if (error) throw new Error(error.message);
  return data as {
    profile: {
      id: string;
      role: "gym_owner" | "super_admin";
      full_name: string;
      email: string | null;
      phone: string | null;
    } | null;
  };
}

export async function fetchPlatformOverview(): Promise<PlatformOverview> {
  const { data, error } = await supabase.rpc("admin_get_platform_overview");
  if (error) throw new Error(error.message);
  return data as PlatformOverview;
}

export async function fetchAdminGyms(): Promise<AdminGymRow[]> {
  const { data, error } = await supabase.rpc("admin_list_gyms");
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminGymRow[];
}

export async function fetchAdminGymDetail(
  gymId: string
): Promise<AdminGymDetail | null> {
  const { data, error } = await supabase.rpc("admin_get_gym_detail", {
    p_gym_id: gymId,
  });
  if (!error && data) {
    return data as AdminGymDetail;
  }
  const list = await fetchAdminGyms();
  const match = list.find((g) => g.id === gymId) ?? null;
  if (match) return match;
  if (error) throw new Error(error.message);
  return null;
}

export async function fetchSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const { data, error } = await supabase
    .from("subscription_plans")
    .select("*")
    .order("monthly_price_inr", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as SubscriptionPlan[];
}

export async function fetchGymSaasPayments(
  gymId: string
): Promise<AdminSaasPaymentRow[]> {
  const { data, error } = await supabase
    .from("saas_payments")
    .select("*")
    .eq("gym_id", gymId)
    .order("payment_date", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminSaasPaymentRow[];
}

export async function activateGymSubscription(input: {
  gymId: string;
  planCode: SubscriptionPlanCode;
  durationDays: number;
  amountPaidInr: number;
  method: "upi" | "bank_transfer" | "cash" | "other";
  referenceNo?: string | null;
  notes?: string | null;
}) {
  const { data, error } = await supabase.rpc("admin_activate_subscription", {
    p_gym_id: input.gymId,
    p_plan_code: input.planCode,
    p_duration_days: input.durationDays,
    p_amount_paid_inr: input.amountPaidInr,
    p_payment_method: input.method,
    p_reference_no: input.referenceNo ?? null,
    p_notes: input.notes ?? null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function approveGymAccount(
  gymId: string,
  trialDays = 30,
  notes?: string | null
) {
  const { data, error } = await supabase.rpc("admin_approve_gym", {
    p_gym_id: gymId,
    p_trial_days: trialDays,
    p_notes: notes ?? null,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function toggleGymAccountStatus(
  gymId: string,
  accountStatus: GymAccountStatus
) {
  const { data, error } = await supabase.rpc("admin_toggle_gym_status", {
    p_gym_id: gymId,
    p_account_status: accountStatus,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function upsertSubscriptionPlan(input: {
  code: SubscriptionPlanCode;
  name: string;
  monthlyPriceInr: number;
  maxActiveMembers: number | null;
  waCreditsMonthly: number;
  smsCreditsMonthly: number;
  csvExport: boolean;
  advancedReports: boolean;
  campaigns: boolean;
  isActive: boolean;
}) {
  const { data, error } = await supabase.rpc("admin_upsert_plan", {
    p_code: input.code,
    p_name: input.name,
    p_monthly_price_inr: input.monthlyPriceInr,
    p_max_active_members: input.maxActiveMembers,
    p_wa_credits_monthly: input.waCreditsMonthly,
    p_sms_credits_monthly: input.smsCreditsMonthly,
    p_csv_export: input.csvExport,
    p_advanced_reports: input.advancedReports,
    p_campaigns: input.campaigns,
    p_is_active: input.isActive,
  });
  if (error) throw new Error(error.message);
  return data;
}
