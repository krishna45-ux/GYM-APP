export function formatMemberCode(prefix: string, sequence: number): string {
  const cleanPrefix = prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || "M";
  const padded = String(Math.max(1, Math.trunc(sequence))).padStart(4, "0");
  return `${cleanPrefix}-${padded}`;
}

/**
 * Normalizes Indian & international phone numbers cleanly for lookup & WhatsApp deep links.
 */
export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, "");
}

export function toIndianE164(raw: string): string {
  let digits = normalizePhoneDigits(raw);
  if (digits.startsWith("00") && digits.length >= 12) {
    digits = digits.slice(2);
  }
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) {
    return `+91${digits.slice(1)}`;
  }
  return raw.trim().startsWith("+") ? `+${digits}` : `+${digits}`;
}

export function toWhatsAppNumber(raw: string): string {
  const e164 = toIndianE164(raw);
  return e164.replace(/^\+/, "");
}

const SYNTHETIC_PHONE_EMAIL_DOMAIN = "phone.gymkhata.app";

/**
 * Maps a mobile number to a deterministic synthetic auth email for zero-cost
 * Supabase phone+password login without requiring a paid SMS OTP gateway.
 */
export function phoneToSyntheticAuthEmail(rawPhone: string): string {
  let digits = normalizePhoneDigits(rawPhone);
  if (digits.startsWith("00") && digits.length >= 12) {
    digits = digits.slice(2);
  }
  if (digits.length < 10 || digits.length > 15) {
    throw new Error("Enter a valid 10-digit mobile number.");
  }
  const e164Digits = toIndianE164(digits).replace(/^\+/, "");
  if (e164Digits.length < 10 || e164Digits.length > 15) {
    throw new Error("Enter a valid mobile number.");
  }
  return `${e164Digits}@${SYNTHETIC_PHONE_EMAIL_DOMAIN}`;
}

export function isSyntheticPhoneAuthEmail(
  email: string | null | undefined
): boolean {
  return Boolean(
    email && email.toLowerCase().endsWith(`@${SYNTHETIC_PHONE_EMAIL_DOMAIN}`)
  );
}

export function formatPhoneFromAuthEmail(
  email: string | null | undefined
): string | null {
  if (!isSyntheticPhoneAuthEmail(email)) return null;
  const localPart = email!.split("@")[0]?.replace(/\D/g, "") ?? "";
  return localPart ? `+${localPart}` : null;
}
