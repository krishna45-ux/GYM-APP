export type UserRole = "gym_owner" | "super_admin";

export type SubscriptionPlanCode =
  | "free_trial"
  | "basic"
  | "standard"
  | "premium";

export type SubscriptionStatus =
  | "trial"
  | "active"
  | "grace_warning"
  | "read_only"
  | "cancelled";

export type LifecycleStatus = "active" | "inactive" | "left";

export type CardColorStatus = "green" | "yellow" | "red";

export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "other";

export type PaymentStatus = "active" | "voided";

export type CycleAnchorType =
  | "initial"
  | "continuous"
  | "fresh"
  | "rejoin"
  | "early_renewal";

export type AllocationType = "admission" | "cycle_fee";

export type InactivityReason =
  | "Lack of time"
  | "Health-related reason"
  | "Financial problems"
  | "Joined another gym"
  | "Personal reasons"
  | "Not satisfied with the gym"
  | "Other";

export type GenderOption = "male" | "female" | "other" | "prefer_not_to_say";

export interface PlanLimits {
  max_active_members: number | null;
  wa_credits_monthly: number;
  sms_credits_monthly: number;
  csv_export: boolean;
  advanced_reports: boolean;
  campaigns: boolean;
}

export interface SubscriptionPlan {
  id: string;
  code: SubscriptionPlanCode;
  name: string;
  monthly_price_inr: number;
  limits_json: PlanLimits;
  is_active: boolean;
}

export interface GymSubscription {
  id: string;
  gym_id: string;
  plan_id: string;
  plan_code?: SubscriptionPlanCode;
  plan_name?: string;
  limits_json?: PlanLimits;
  status: SubscriptionStatus;
  starts_at: string;
  ends_at: string;
  grace_ends_at: string;
  notes: string | null;
}

export interface ReminderSettings {
  daily_summary_enabled: boolean;
  daily_summary_hour: number;
  daily_summary_minute: number;
  expiring_soon_days: number;
}

export type GymAccountStatus =
  | "pending_approval"
  | "active"
  | "suspended"
  | "rejected";

export interface Gym {
  id: string;
  name: string;
  logo_url: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  timezone: string;
  currency: string;
  member_id_prefix: string;
  next_member_seq: number;
  default_fee: number;
  default_duration_days: number;
  default_admission_fee: number;
  reminder_settings_json: ReminderSettings;
  account_status: GymAccountStatus;
  created_at: string;
}

export interface MembershipPlan {
  id: string;
  gym_id: string;
  name: string;
  duration_days: number;
  fee_amount: number;
  is_default: boolean;
  is_active: boolean;
}

export interface Member {
  id: string;
  gym_id: string;
  member_code: string;
  full_name: string;
  phone: string;
  joining_date: string;
  default_fee: number;
  default_duration_days: number;
  photo_url: string | null;
  gender: GenderOption | null;
  date_of_birth: string | null;
  notes: string | null;
  whatsapp_opt_in: boolean;
  sms_opt_in: boolean;
  lifecycle_status: LifecycleStatus;
  inactive_date: string | null;
  inactive_reason: string | null;
  left_date: string | null;
  left_reason: string | null;
  credit_balance: number;
  is_anonymized: boolean;
  anonymized_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MembershipCycle {
  id: string;
  gym_id: string;
  member_id: string;
  plan_id: string | null;
  cycle_number: number;
  start_date: string;
  original_expiry_date: string;
  expiry_date: string;
  duration_days: number;
  base_fee: number;
  discount_amount: number;
  admission_fee: number;
  net_total_due: number;
  amount_paid: number;
  balance_due: number;
  promised_payment_date: string | null;
  anchor_type: CycleAnchorType;
  notes: string | null;
  created_at: string;
}

export interface CycleAdjustment {
  id: string;
  gym_id: string;
  cycle_id: string;
  days_added: number;
  old_expiry_date: string;
  new_expiry_date: string;
  reason: string;
  created_by: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  gym_id: string;
  member_id: string;
  amount: number;
  payment_date: string;
  method: PaymentMethod;
  status: PaymentStatus;
  notes: string | null;
  void_reason: string | null;
  voided_at: string | null;
  idempotency_key: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentAllocation {
  id: string;
  gym_id: string;
  payment_id: string;
  cycle_id: string;
  allocation_type: AllocationType;
  amount_applied: number;
  created_at: string;
}

export interface PaymentAuditLog {
  id: string;
  gym_id: string;
  payment_id: string;
  action: "created" | "edited" | "voided";
  before_json: Record<string, unknown> | null;
  after_json: Record<string, unknown> | null;
  reason: string | null;
  actor_id: string | null;
  created_at: string;
}

export interface MemberStatusEvent {
  id: string;
  gym_id: string;
  member_id: string;
  from_status: LifecycleStatus | null;
  to_status: LifecycleStatus;
  event_date: string;
  reason: string | null;
  notes: string | null;
  created_at: string;
}

export interface MessageTemplate {
  id: string;
  gym_id: string;
  category: "utility" | "marketing";
  event_key:
    | "welcome"
    | "upcoming_due"
    | "udhaar_reminder"
    | "expired_renewal"
    | "payment_receipt"
    | "renewal_confirm"
    | "comeback_offer"
    | "custom";
  channel: "whatsapp" | "sms";
  title: string;
  body_template: string;
  is_active: boolean;
}

export interface DerivedMemberStatus {
  cardStatus: CardColorStatus;
  activeCycle: MembershipCycle | null;
  latestCycle: MembershipCycle | null;
  totalOpenBalance: number;
  pastUnpaidBalance: number;
  renewalDueAmount: number;
  pendingFeesTotal: number;
  isOverduePromise: boolean;
  overduePromisedDate: string | null;
  isExpiringSoon: boolean;
  daysRemaining: number | null;
  daysExpired: number | null;
  expiredOver60Days: boolean;
  isPartialPaid: boolean;
  totalPaidAllTime: number;
}

export interface MemberWithStatus {
  member: Member;
  cycles: MembershipCycle[];
  status: DerivedMemberStatus;
}

export interface DashboardKPIs {
  totalActiveMembers: number;
  greenCount: number;
  yellowCount: number;
  redCount: number;
  inactiveCount: number;
  leftCount: number;
  currentMonthRevenue: number;
  totalUdhaarAmount: number;
  pendingPastUnpaid: number;
  pendingRenewalDue: number;
  totalPendingFees: number;
  totalOutstanding: number;
  newJoiningsThisMonth: number;
  expiringSoonCount: number;
  expiredOver60DaysCount: number;
}

export interface MonthlyReportSummary {
  yearMonth: string;
  totalNewJoinings: number;
  totalRenewalsStarted: number;
  totalActiveMembersSnapshot: number;
  totalMembersLeftInMonth: number;
  netMemberGrowth: number;
  totalFeeCollection: number;
  totalPendingFeesCurrent: number;
  totalUdhaarCurrent: number;
  paymentCount: number;
  collectionByMethod: Record<PaymentMethod, number>;
}

export type AppReleaseKey = "owner_app" | "super_admin_app";

export interface AppReleaseConfig {
  app_key: AppReleaseKey;
  latest_version_code: number;
  latest_version_name: string;
  min_supported_version_code: number;
  force_update: boolean;
  apk_download_url: string | null;
  update_title: string;
  update_message: string;
  updated_by?: string | null;
  updated_at?: string;
}

export type AppUpdateStatus = "up_to_date" | "soft_update" | "force_update";

export interface AppUpdateEvaluation {
  status: AppUpdateStatus;
  installedVersionCode: number;
  hasDownloadUrl: boolean;
  config: AppReleaseConfig | null;
}

