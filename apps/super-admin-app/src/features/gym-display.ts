import { diffDays, formatDateDisplay, getTodayInTimezone } from "@gymkhata/shared";
import type { AdminBadgeTone } from "@/components/ui";

export const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  all: "All",
  pending_approval: "Pending",
  trial: "Trial",
  active: "Active",
  grace_warning: "Grace",
  read_only: "Read-Only",
  suspended: "Suspended",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export function getStatusLabel(status: string): string {
  return SUBSCRIPTION_STATUS_LABELS[status] ?? status.toUpperCase();
}

export function getAccountBadgeTone(status: string): AdminBadgeTone {
  switch (status) {
    case "active":
      return "green";
    case "pending_approval":
      return "amber";
    case "suspended":
    case "rejected":
      return "red";
    default:
      return "neutral";
  }
}

export function getSubBadgeTone(status: string): AdminBadgeTone {
  switch (status) {
    case "active":
    case "trial":
      return "green";
    case "grace_warning":
      return "amber";
    case "read_only":
    case "cancelled":
      return "red";
    default:
      return "neutral";
  }
}

export function formatExpiryCountdown(endsAt: string | null): string {
  if (!endsAt) return "No expiry";
  const today = getTodayInTimezone("Asia/Kolkata");
  const daysLeft = diffDays(today, endsAt);
  if (daysLeft > 1) return `${daysLeft}d left`;
  if (daysLeft === 1) return "1d left";
  if (daysLeft === 0) return "Ends today";
  return `${Math.abs(daysLeft)}d ago`;
}

export function formatIsoDateOnly(timestamp: string | null | undefined): string {
  if (!timestamp) return "—";
  const isoDate = timestamp.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "—";
  try {
    return formatDateDisplay(isoDate);
  } catch {
    return isoDate;
  }
}

export function formatRelativeActivity(
  timestamp: string | null | undefined
): string {
  if (!timestamp) return "No activity yet";
  const ms = Date.parse(timestamp);
  if (Number.isNaN(ms)) return "—";
  const diffMinutes = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMinutes < 60) {
    return diffMinutes <= 1 ? "Active just now" : `Active ${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `Active ${diffHours}h ago`;
  const diffDaysCount = Math.floor(diffHours / 24);
  if (diffDaysCount === 1) return "Active yesterday";
  if (diffDaysCount < 30) return `Active ${diffDaysCount}d ago`;
  return `Active ${formatIsoDateOnly(timestamp)}`;
}

export function formatLocation(
  city?: string | null,
  state?: string | null
): string {
  const parts = [city?.trim(), state?.trim()].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "India";
}

export function formatCapacityText(
  activeMembers: number,
  maxActiveMembers?: number | null
): string {
  if (typeof maxActiveMembers === "number" && maxActiveMembers > 0) {
    return `${activeMembers} / ${maxActiveMembers} active`;
  }
  return `${activeMembers} active • Unlimited`;
}
