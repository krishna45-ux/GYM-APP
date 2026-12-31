import { z } from "zod";
import { isValidIsoDate } from "../format/date";

const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, { message: "Use valid YYYY-MM-DD date" });

export const phoneSchema = z
  .string()
  .trim()
  .refine((v) => v.replace(/\D/g, "").length >= 10, {
    message: "Enter a valid 10-digit mobile number",
  });

export const gymOnboardingSchema = z.object({
  gymName: z.string().trim().min(2, "Gym name must be at least 2 characters"),
  ownerName: z.string().trim().min(2, "Owner name is required"),
  phone: phoneSchema,
  city: z.string().trim().optional(),
  defaultFee: z.coerce.number().min(0, "Fee cannot be negative"),
  defaultDurationDays: z.coerce
    .number()
    .int()
    .min(1, "Duration must be at least 1 day")
    .max(730),
  defaultAdmissionFee: z.coerce.number().min(0).default(0),
  memberIdPrefix: z
    .string()
    .trim()
    .min(1)
    .max(6)
    .regex(/^[A-Za-z0-9]+$/, "Prefix must be letters or numbers only")
    .default("M"),
});

export const registerMemberSchema = z.object({
  fullName: z.string().trim().min(2, "Member name is required"),
  phone: phoneSchema,
  joiningDate: isoDateSchema,
  monthlyFee: z.coerce.number().min(0, "Fee cannot be negative"),
  durationDays: z.coerce.number().int().min(1).max(730),
  admissionFee: z.coerce.number().min(0).default(0),
  discountAmount: z.coerce.number().min(0).default(0),
  amountPaid: z.coerce.number().min(0).default(0),
  paymentMethod: z.enum(["cash", "upi", "bank_transfer", "other"]).default("cash"),
  promisedPaymentDate: isoDateSchema.nullable().optional(),
  gender: z.enum(["male", "female", "other", "prefer_not_to_say"]).nullable().optional(),
  dateOfBirth: isoDateSchema.nullable().optional(),
  whatsappOptIn: z.boolean().default(true),
  smsOptIn: z.boolean().default(true),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const recordPaymentSchema = z.object({
  memberId: z.string().uuid(),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  paymentDate: isoDateSchema,
  method: z.enum(["cash", "upi", "bank_transfer", "other"]),
  applyCredit: z.boolean().default(true),
  createRenewalCycle: z.boolean().default(false),
  renewalAnchor: z.enum(["continuous", "fresh"]).default("continuous"),
  renewalFee: z.coerce.number().min(0).optional(),
  renewalDiscount: z.coerce.number().min(0).default(0),
  renewalDurationDays: z.coerce.number().int().min(1).max(730).default(30),
  promisedPaymentDate: isoDateSchema.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const editPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  paymentDate: isoDateSchema,
  method: z.enum(["cash", "upi", "bank_transfer", "other"]),
  notes: z.string().trim().max(500).nullable().optional(),
  reason: z.string().trim().min(3, "Reason is required for audit log"),
});

export const voidPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  reason: z.string().trim().min(3, "Reason is required for voiding a payment"),
});

export const extendCycleSchema = z.object({
  cycleId: z.string().uuid(),
  daysAdded: z.coerce.number().int().min(1, "Must add at least 1 day").max(365),
  reason: z.string().trim().min(3, "Extension reason is required"),
});

export const updateMemberStatusSchema = z.object({
  memberId: z.string().uuid(),
  targetStatus: z.enum(["active", "inactive", "left"]),
  eventDate: isoDateSchema,
  reason: z.string().trim().max(150).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const membershipPlanSchema = z.object({
  name: z.string().trim().min(2, "Plan name is required"),
  durationDays: z.coerce.number().int().min(1).max(730),
  feeAmount: z.coerce.number().min(0),
  isDefault: z.boolean().default(false),
});
