import {
  formatDateDisplay,
  formatINR,
  type HighlightSpan,
  type MemberWithStatus,
} from "@gymkhata/shared";
import { Pressable, View } from "react-native";
import { AppIcon } from "@/components/app-icon";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { radius, shadows, spacing, useAppPalette } from "@/theme";

/**
 * Refined Paper Register Member Card:
 * Crisp ivory sheet with subtle semantic stripe, initials medallion,
 * clear amount/expiry column, and compact collection actions.
 */
export function MemberCard({
  item,
  highlights,
  onPress,
  onQuickPay,
  onQuickWhatsApp,
}: {
  item: MemberWithStatus;
  highlights?: Record<string, HighlightSpan[]>;
  onPress: () => void;
  onQuickPay?: () => void;
  onQuickWhatsApp?: () => void;
}) {
  const palette = useAppPalette();
  const { member, status } = item;

  const isInactiveOrLeft = member.lifecycle_status !== "active";

  const tone = isInactiveOrLeft
    ? {
        stripe: palette.border,
        softBg: palette.surfaceSecondary,
        ink: palette.textSecondary,
        badgeLabel: member.lifecycle_status === "left" ? "Left Gym" : "Inactive",
        badgeTone: "neutral" as const,
      }
    : status.cardStatus === "green"
      ? {
          stripe: palette.greenSolid,
          softBg: palette.greenBg,
          ink: palette.greenText,
          badgeLabel: "Paid",
          badgeTone: "green" as const,
        }
      : status.cardStatus === "yellow"
        ? {
            stripe: palette.yellowSolid,
            softBg: palette.yellowBg,
            ink: palette.yellowText,
            badgeLabel: status.isPartialPaid ? "Udhaar • Partial" : "Udhaar",
            badgeTone: "yellow" as const,
          }
        : {
            stripe: palette.redSolid,
            softBg: palette.redBg,
            ink: palette.redText,
            badgeLabel: "Expired",
            badgeTone: "red" as const,
          };

  const initials = member.full_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const rightFigure = (() => {
    if (isInactiveOrLeft) return null;
    if (status.cardStatus === "red") {
      return {
        primary: formatINR(status.pendingFeesTotal),
        secondary: `${status.daysExpired ?? 0}d overdue`,
        color: palette.redText,
      };
    }
    if (status.cardStatus === "yellow") {
      return {
        primary: formatINR(status.totalOpenBalance),
        secondary: `${status.daysRemaining ?? 0}d left`,
        color: palette.yellowText,
      };
    }
    return {
      primary: `${status.daysRemaining ?? 0}d left`,
      secondary: status.activeCycle
        ? formatDateDisplay(status.activeCycle.expiry_date)
        : "",
      color: palette.greenText,
    };
  })();

  const subMeta = (() => {
    if (isInactiveOrLeft) {
      const d =
        member.lifecycle_status === "left"
          ? member.left_date
          : member.inactive_date;
      const reason =
        member.lifecycle_status === "left"
          ? member.left_reason
          : member.inactive_reason;
      return `${d ? formatDateDisplay(d) : ""}${reason ? ` • ${reason}` : ""}`;
    }
    if (status.cardStatus === "red" && status.latestCycle) {
      return `Ended ${formatDateDisplay(status.latestCycle.expiry_date)}`;
    }
    if (status.activeCycle) {
      return `Valid till ${formatDateDisplay(status.activeCycle.expiry_date)}`;
    }
    return "No active cycle";
  })();

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: pressed ? palette.surfaceSecondary : palette.surface,
        borderColor: palette.border,
        borderWidth: 1,
        borderLeftWidth: 3.5,
        borderLeftColor: tone.stripe,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        padding: spacing.md + 2,
        gap: spacing.sm + 2,
        boxShadow: shadows.paperStack,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.md,
        }}
      >
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: tone.softBg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ThemedText
            variant="subhead"
            style={{ color: tone.ink, fontWeight: "800" }}
          >
            {initials || "?"}
          </ThemedText>
        </View>

        <View style={{ flex: 1, gap: 2 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.xs + 2,
            }}
          >
            <HighlightedText
              text={member.full_name}
              highlights={highlights?.full_name}
              variant="headline"
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            />
            <HighlightedText
              text={member.member_code}
              highlights={highlights?.member_code}
              variant="caption"
              style={{ color: palette.textMuted, fontWeight: "700" }}
              tabularNums
            />
          </View>

          <HighlightedText
            text={member.phone}
            highlights={highlights?.phone}
            variant="caption"
            muted
            selectable
          />
        </View>

        {rightFigure ? (
          <View style={{ alignItems: "flex-end", gap: 2 }}>
            <ThemedText
              variant="headline"
              tabularNums
              style={{ color: rightFigure.color, fontWeight: "700" }}
            >
              {rightFigure.primary}
            </ThemedText>
            <ThemedText variant="caption" muted tabularNums>
              {rightFigure.secondary}
            </ThemedText>
          </View>
        ) : null}
      </View>

      <View style={{ height: 1, backgroundColor: palette.paperRule }} />

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: spacing.sm,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: spacing.xs + 2,
            flex: 1,
          }}
        >
          <StatusBadge label={tone.badgeLabel} tone={tone.badgeTone} />
          {!isInactiveOrLeft && status.isOverduePromise ? (
            <StatusBadge label="Overdue" tone="red" dot={false} />
          ) : null}
          {!isInactiveOrLeft && status.isExpiringSoon ? (
            <StatusBadge label="Expiring 5d" tone="info" dot={false} />
          ) : null}
          {subMeta ? (
            <ThemedText variant="caption" muted numberOfLines={1}>
              {subMeta}
            </ThemedText>
          ) : null}
        </View>

        {!isInactiveOrLeft && !member.is_anonymized ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {onQuickWhatsApp ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation?.();
                  onQuickWhatsApp();
                }}
                hitSlop={6}
                accessibilityLabel={`WhatsApp ${member.full_name}`}
                style={({ pressed }) => ({
                  backgroundColor: palette.background,
                  borderColor: palette.border,
                  borderWidth: 1,
                  borderRadius: radius.sm,
                  width: 34,
                  height: 32,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <AppIcon
                  sf="message.fill"
                  md="chat"
                  size={15}
                  color={palette.tint}
                />
              </Pressable>
            ) : null}

            {onQuickPay && status.cardStatus !== "green" ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation?.();
                  onQuickPay();
                }}
                hitSlop={6}
                accessibilityLabel={`Collect payment for ${member.full_name}`}
                style={({ pressed }) => ({
                  backgroundColor: palette.tint,
                  borderRadius: radius.sm,
                  paddingHorizontal: spacing.md,
                  height: 32,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <ThemedText
                  variant="caption"
                  style={{ color: palette.onTint, fontWeight: "700" }}
                >
                  Collect ₹
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
