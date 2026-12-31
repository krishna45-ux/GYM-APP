import { toWhatsAppNumber } from "../format/member-id";

export interface TemplateMergeContext {
  member_name: string;
  member_id?: string;
  gym_name: string;
  fee_amount?: string;
  due_amount?: string;
  paid_amount?: string;
  due_date?: string;
  start_date?: string;
  expiry_date?: string;
  payment_date?: string;
  offer?: string;
}

export function renderMessageTemplate(
  template: string,
  ctx: TemplateMergeContext
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = ctx[key as keyof TemplateMergeContext];
    return val !== undefined && val !== "" ? String(val) : "-";
  });
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = toWhatsAppNumber(phone);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildSmsUrl(phone: string, message: string): string {
  const cleanPhone = phone.replace(/[^+\d]/g, "");
  return `sms:${cleanPhone}?body=${encodeURIComponent(message)}`;
}
