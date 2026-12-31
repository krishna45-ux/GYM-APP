import type { InactivityReason, PaymentMethod, SubscriptionPlanCode } from "../types/domain";

export const APP_CONFIG = {
  workingName: "GymKhata",
  defaultTimezone: "Asia/Kolkata",
  defaultCurrency: "INR",
  defaultCurrencySymbol: "₹",
  defaultMemberPrefix: "M",
  defaultDurationDays: 30,
  defaultMonthlyFee: 1000,
  expiringSoonWindowDays: 5,
  expiredNudgeThresholdDays: 60,
  gracePeriodDays: 7,
  defaultTrialDays: 30,
} as const;

export const INACTIVITY_REASONS: readonly InactivityReason[] = [
  "Lack of time",
  "Health-related reason",
  "Financial problems",
  "Joined another gym",
  "Personal reasons",
  "Not satisfied with the gym",
  "Other",
] as const;

export const PAYMENT_METHODS: readonly {
  value: PaymentMethod;
  label: string;
}[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "other", label: "Other" },
] as const;

export const DEFAULT_SAAS_PLANS: readonly {
  code: SubscriptionPlanCode;
  name: string;
  monthlyPriceInr: number;
  maxActiveMembers: number | null;
  waCreditsMonthly: number;
  smsCreditsMonthly: number;
  csvExport: boolean;
  advancedReports: boolean;
  campaigns: boolean;
}[] = [
  {
    code: "free_trial",
    name: "Free Trial (30 Days)",
    monthlyPriceInr: 0,
    maxActiveMembers: 100,
    waCreditsMonthly: 0,
    smsCreditsMonthly: 0,
    csvExport: true,
    advancedReports: true,
    campaigns: false,
  },
  {
    code: "basic",
    name: "Basic",
    monthlyPriceInr: 299,
    maxActiveMembers: 100,
    waCreditsMonthly: 0,
    smsCreditsMonthly: 0,
    csvExport: true,
    advancedReports: false,
    campaigns: false,
  },
  {
    code: "standard",
    name: "Standard",
    monthlyPriceInr: 599,
    maxActiveMembers: 500,
    waCreditsMonthly: 300,
    smsCreditsMonthly: 100,
    csvExport: true,
    advancedReports: true,
    campaigns: true,
  },
  {
    code: "premium",
    name: "Premium",
    monthlyPriceInr: 999,
    maxActiveMembers: null,
    waCreditsMonthly: 1500,
    smsCreditsMonthly: 500,
    csvExport: true,
    advancedReports: true,
    campaigns: true,
  },
] as const;

export const DEFAULT_MESSAGE_TEMPLATES = [
  {
    event_key: "welcome" as const,
    category: "utility" as const,
    channel: "whatsapp" as const,
    title: "Welcome Message",
    body_template:
      "Welcome to {{gym_name}}, {{member_name}}! Your membership ({{member_id}}) starts on {{start_date}} and is valid till {{expiry_date}}. Fee: {{fee_amount}}.",
  },
  {
    event_key: "upcoming_due" as const,
    category: "utility" as const,
    channel: "whatsapp" as const,
    title: "Upcoming Expiry Reminder",
    body_template:
      "Hi {{member_name}}, your membership at {{gym_name}} expires on {{expiry_date}}. Renew on time to continue uninterrupted workouts. Renewal fee: {{fee_amount}}.",
  },
  {
    event_key: "udhaar_reminder" as const,
    category: "utility" as const,
    channel: "whatsapp" as const,
    title: "Udhaar Fee Reminder",
    body_template:
      "Hi {{member_name}}, friendly reminder from {{gym_name}}: your pending udhaar balance is {{due_amount}} (promised date: {{due_date}}). Kindly clear at your convenience.",
  },
  {
    event_key: "expired_renewal" as const,
    category: "utility" as const,
    channel: "whatsapp" as const,
    title: "Expired Membership Renewal",
    body_template:
      "Hi {{member_name}}, your membership at {{gym_name}} expired on {{expiry_date}}. Pending renewal amount: {{due_amount}}. Visit the desk to renew today!",
  },
  {
    event_key: "payment_receipt" as const,
    category: "utility" as const,
    channel: "whatsapp" as const,
    title: "Payment Receipt Confirmation",
    body_template:
      "Thank you {{member_name}}! Received {{paid_amount}} at {{gym_name}} on {{payment_date}}. Valid till {{expiry_date}}. Balance due: {{due_amount}}.",
  },
  {
    event_key: "comeback_offer" as const,
    category: "marketing" as const,
    channel: "whatsapp" as const,
    title: "Comeback Offer",
    body_template:
      "We miss you at {{gym_name}}, {{member_name}}! Restart your fitness journey with our special comeback offer: {{offer}}. Reply or visit us today!",
  },
] as const;
