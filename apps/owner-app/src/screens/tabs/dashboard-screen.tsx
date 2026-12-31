import { formatDateDisplay, formatINR } from "@gymkhata/shared";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { AppIcon } from "@/components/app-icon";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { GroupedRow, GroupedSection } from "@/components/ui/grouped-list";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace } from "@/features/hooks";
import { syncDailyMorningSummaryNotification } from "@/lib/notifications";
import { useNetworkStatus } from "@/lib/query-client";
import { radius, shadows, spacing, useAppPalette } from "@/theme";

export function DashboardScreen() {
  const palette = useAppPalette();
  const isOnline = useNetworkStatus();
  const { gymContext } = useAuth();
  const {
    gym,
    today,
    kpis,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useGymWorkspace();
  const [nudgeDismissed, setNudgeDismissed] = useState(false);

  useEffect(() => {
    if (!gym || !kpis) return;
    const settings = gym.reminder_settings_json;
    void syncDailyMorningSummaryNotification({
      enabled: settings?.daily_summary_enabled ?? true,
      hour: settings?.daily_summary_hour ?? 9,
      minute: settings?.daily_summary_minute ?? 0,
      kpis,
    });
  }, [gym, kpis]);

  if (isLoading && !kpis) {
    return <LoadingState message="Loading gym dashboard..." />;
  }

  const sub = gymContext?.subscription;
  const isGraceWarning = sub?.status === "grace_warning";
  const isReadOnly = sub?.status === "read_only" || !sub?.can_write;

  const totalCollectedPlusDue = kpis
    ? kpis.currentMonthRevenue + kpis.totalOutstanding
    : 0;
  const collectedRatio =
    totalCollectedPlusDue > 0 && kpis
      ? Math.min(1, kpis.currentMonthRevenue / totalCollectedPlusDue)
      : 1;

  const gymInitials = (gym?.name ?? "GK")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.lg + 2,
        paddingBottom: spacing.xxl,
      }}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
      }
    >
      {/* Gym Masthead */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: spacing.md,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, flex: 1 }}>
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: radius.md,
              backgroundColor: palette.heroBg,
              borderColor: palette.goldAccent,
              borderWidth: 1,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ThemedText
              variant="subhead"
              style={{ color: palette.goldAccent, fontWeight: "800" }}
            >
              {gymInitials || "GK"}
            </ThemedText>
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <ThemedText variant="title" numberOfLines={1}>
              {gym?.name ?? "GymKhata"}
            </ThemedText>
            <ThemedText variant="caption" muted>
              {formatDateDisplay(today)}
              {kpis ? ` • ${kpis.totalActiveMembers} active members` : ""}
            </ThemedText>
          </View>
        </View>

        <Pressable
          onPress={() => router.push("/search")}
          accessibilityRole="search"
          accessibilityLabel="Search members and payments"
          style={({ pressed }) => ({
            width: 40,
            height: 40,
            borderRadius: radius.md,
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: 1,
            alignItems: "center",
            justifyContent: "center",
            boxShadow: shadows.card,
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <AppIcon sf="magnifyingglass" md="search" size={18} color={palette.tint} />
        </Pressable>
      </View>

      {!isOnline ? (
        <SurfaceCard
          style={{
            backgroundColor: palette.infoBg,
            padding: spacing.md,
          }}
        >
          <ThemedText
            variant="subhead"
            style={{ color: palette.infoText, fontWeight: "600" }}
          >
            Offline Mode — showing last saved gym data. Changes require internet.
          </ThemedText>
        </SurfaceCard>
      ) : null}

      {isReadOnly ? (
        <SurfaceCard
          style={{
            backgroundColor: palette.redBg,
            borderColor: palette.redBorder,
            gap: spacing.xs,
          }}
        >
          <ThemedText variant="headline" style={{ color: palette.redText }}>
            Subscription Expired — Read-Only Mode
          </ThemedText>
          <ThemedText variant="subhead" style={{ color: palette.redText }}>
            View and export records anytime. Contact support in Settings to renew.
          </ThemedText>
        </SurfaceCard>
      ) : isGraceWarning ? (
        <SurfaceCard
          style={{
            backgroundColor: palette.yellowBg,
            borderColor: palette.yellowBorder,
            gap: spacing.xs,
          }}
        >
          <ThemedText variant="headline" style={{ color: palette.yellowText }}>
            Plan Expired — 7-Day Grace Warning
          </ThemedText>
          <ThemedText variant="subhead" style={{ color: palette.yellowText }}>
            Renew before{" "}
            {sub?.grace_ends_at
              ? formatDateDisplay(sub.grace_ends_at)
              : "end of grace"}{" "}
            to avoid read-only mode.
          </ThemedText>
        </SurfaceCard>
      ) : null}

      {error ? (
        <ErrorBanner message={error.message} onRetry={() => void refetch()} />
      ) : null}

      {!kpis ? null : (
        <>
          {/* Oxblood Ledger Hero Cover */}
          <SurfaceCard variant="hero" style={{ gap: spacing.lg }}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: spacing.sm,
              }}
            >
              <View style={{ gap: 2, flex: 1 }}>
                <ThemedText
                  variant="caption"
                  style={{
                    color: palette.goldAccent,
                    fontWeight: "700",
                    letterSpacing: 1.1,
                  }}
                >
                  COLLECTED THIS MONTH
                </ThemedText>
                <ThemedText
                  variant="largeTitle"
                  tabularNums
                  selectable
                  style={{ color: palette.heroText, fontSize: 32, lineHeight: 38 }}
                >
                  {formatINR(kpis.currentMonthRevenue)}
                </ThemedText>
              </View>
              <View
                style={{
                  backgroundColor: "rgba(217, 179, 92, 0.16)",
                  borderColor: "rgba(217, 179, 92, 0.42)",
                  borderWidth: 1,
                  borderRadius: radius.full,
                  paddingHorizontal: spacing.sm + 2,
                  paddingVertical: 3,
                }}
              >
                <ThemedText
                  variant="caption"
                  style={{
                    color: palette.goldAccent,
                    fontSize: 10.5,
                    fontWeight: "700",
                    letterSpacing: 0.4,
                  }}
                >
                  {(sub?.plan_name ?? "Trial").replace(" (30 Days)", "").toUpperCase()}
                </ThemedText>
              </View>
            </View>

            {/* Collection Progress Bar */}
            <View style={{ gap: spacing.xs + 2 }}>
              <View
                style={{
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: "rgba(253, 249, 241, 0.16)",
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    width: `${Math.round(collectedRatio * 100)}%`,
                    height: "100%",
                    backgroundColor: palette.goldAccent,
                    borderRadius: 4,
                  }}
                />
              </View>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <ThemedText
                  variant="caption"
                  style={{ color: palette.heroMuted }}
                  tabularNums
                >
                  {Math.round(collectedRatio * 100)}% collected
                </ThemedText>
                <ThemedText
                  variant="caption"
                  style={{ color: palette.heroMuted }}
                  tabularNums
                >
                  Outstanding: {formatINR(kpis.totalOutstanding)}
                </ThemedText>
              </View>
            </View>

            {/* Udhaar / Pending Split */}
            <View
              style={{
                flexDirection: "row",
                gap: spacing.md,
                paddingTop: spacing.md,
                borderTopWidth: 1,
                borderTopColor: palette.heroTrim,
              }}
            >
              <Pressable
                style={{ flex: 1, gap: 2 }}
                onPress={() => router.push("/fees")}
              >
                <ThemedText
                  variant="caption"
                  style={{ color: palette.heroMuted }}
                >
                  Udhaar (Active) ›
                </ThemedText>
                <ThemedText
                  variant="headline"
                  tabularNums
                  style={{ color: "#F7D174", fontWeight: "700" }}
                >
                  {formatINR(kpis.totalUdhaarAmount)}
                </ThemedText>
              </Pressable>

              <View
                style={{
                  width: 1,
                  backgroundColor: palette.heroTrim,
                }}
              />

              <Pressable
                style={{ flex: 1, gap: 2, paddingLeft: spacing.xs }}
                onPress={() => router.push("/fees")}
              >
                <ThemedText
                  variant="caption"
                  style={{ color: palette.heroMuted }}
                >
                  Pending (Expired) ›
                </ThemedText>
                <ThemedText
                  variant="headline"
                  tabularNums
                  style={{ color: "#F2A29E", fontWeight: "700" }}
                >
                  {formatINR(kpis.totalPendingFees)}
                </ThemedText>
              </Pressable>
            </View>
          </SurfaceCard>

          {/* Primary Actions */}
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <AppButton
              title="Add Member"
              sf="person.badge.plus"
              md="person-add"
              style={{ flex: 1 }}
              disabled={isReadOnly}
              onPress={() => router.push("/member/new")}
            />
            <AppButton
              title="Record Fee"
              variant="secondary"
              sf="indianrupeesign.circle"
              md="payments"
              style={{ flex: 1 }}
              disabled={isReadOnly}
              onPress={() => router.push("/payment/new")}
            />
          </View>

          {/* Smart 60-day Expired Nudge */}
          {!nudgeDismissed && kpis.expiredOver60DaysCount > 0 ? (
            <SurfaceCard variant="memo" style={{ gap: spacing.sm }}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: spacing.sm,
                }}
              >
                <ThemedText
                  variant="subhead"
                  style={{ color: palette.yellowText, fontWeight: "700", flex: 1 }}
                >
                  {kpis.expiredOver60DaysCount} member(s) expired over 60 days ago
                </ThemedText>
                <Pressable onPress={() => setNudgeDismissed(true)} hitSlop={8}>
                  <ThemedText
                    variant="caption"
                    style={{ color: palette.yellowText, fontWeight: "600" }}
                  >
                    Dismiss
                  </ThemedText>
                </Pressable>
              </View>
              <AppButton
                title="Review Long-Expired"
                size="sm"
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: "/members",
                    params: { filter: "red" },
                  })
                }
                style={{ alignSelf: "flex-start" }}
              />
            </SurfaceCard>
          ) : null}

          {/* Member Payment Status Strip */}
          <View style={{ gap: spacing.sm }}>
            <ThemedText
              variant="caption"
              style={{
                color: palette.textMuted,
                paddingHorizontal: spacing.xs,
                fontWeight: "700",
                letterSpacing: 0.7,
                textTransform: "uppercase",
              }}
            >
              Membership Status
            </ThemedText>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <StatusTile
                label="Paid"
                subtitle="Clear"
                count={kpis.greenCount}
                dotColor={palette.greenSolid}
                accentText={palette.greenText}
                onPress={() =>
                  router.push({
                    pathname: "/members",
                    params: { filter: "green" },
                  })
                }
              />
              <StatusTile
                label="Udhaar"
                subtitle="Credit Due"
                count={kpis.yellowCount}
                dotColor={palette.yellowSolid}
                accentText={palette.yellowText}
                onPress={() =>
                  router.push({
                    pathname: "/members",
                    params: { filter: "yellow" },
                  })
                }
              />
              <StatusTile
                label="Expired"
                subtitle="Renewal"
                count={kpis.redCount}
                dotColor={palette.redSolid}
                accentText={palette.redText}
                onPress={() =>
                  router.push({
                    pathname: "/members",
                    params: { filter: "red" },
                  })
                }
              />
            </View>
          </View>

          {/* Gym Pulse 2x2 Summary */}
          <View style={{ gap: spacing.sm }}>
            <ThemedText
              variant="caption"
              style={{
                color: palette.textMuted,
                paddingHorizontal: spacing.xs,
                fontWeight: "700",
                letterSpacing: 0.7,
                textTransform: "uppercase",
              }}
            >
              Gym Activity
            </ThemedText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              <PulseTile
                label="Active Members"
                value={String(kpis.totalActiveMembers)}
                sf="person.2.fill"
                md="group"
                iconColor={palette.tint}
                onPress={() => router.push("/members")}
              />
              <PulseTile
                label="Expiring (5 Days)"
                value={String(kpis.expiringSoonCount)}
                sf="clock.fill"
                md="schedule"
                iconColor={palette.yellowSolid}
                onPress={() =>
                  router.push({
                    pathname: "/members",
                    params: { filter: "expiring" },
                  })
                }
              />
              <PulseTile
                label="Joined This Month"
                value={String(kpis.newJoiningsThisMonth)}
                sf="person.badge.plus"
                md="person-add"
                iconColor={palette.greenSolid}
                onPress={() =>
                  router.push({
                    pathname: "/members",
                    params: { filter: "new" },
                  })
                }
              />
              <PulseTile
                label="Inactive / Left"
                value={`${kpis.inactiveCount} / ${kpis.leftCount}`}
                sf="person.crop.circle.badge.minus"
                md="person-off"
                iconColor={palette.textMuted}
                onPress={() => router.push("/inactive")}
              />
            </View>
          </View>

          {/* Grouped Shortcuts */}
          <GroupedSection title="Shortcuts">
            <GroupedRow
              title="Pending & Udhaar Dues"
              subtitle="Collect balances or send quick WhatsApp reminders"
              trailing={formatINR(kpis.totalOutstanding)}
              sf="indianrupeesign.circle.fill"
              md="payments"
              iconBg={palette.yellowBg}
              iconColor={palette.yellowText}
              onPress={() => router.push("/fees")}
            />
            <GroupedRow
              title="Monthly Reports & Charts"
              subtitle="Revenue, joinings, growth & CSV/PDF export"
              sf="chart.bar.fill"
              md="bar-chart"
              iconBg={palette.infoBg}
              iconColor={palette.infoText}
              onPress={() => router.push("/reports")}
            />
            <GroupedRow
              title="Reminders & Comeback Messages"
              subtitle="1-tap personalized WhatsApp & SMS templates"
              sf="message.fill"
              md="chat"
              iconBg={palette.greenBg}
              iconColor={palette.greenText}
              onPress={() => router.push("/messages")}
            />
            <GroupedRow
              title="Import Members from CSV"
              subtitle="Bulk upload register or spreadsheet records"
              sf="square.and.arrow.down"
              md="upload-file"
              showDivider={false}
              onPress={() => router.push("/import-csv")}
            />
          </GroupedSection>

          {kpis.totalActiveMembers === 0 &&
          kpis.inactiveCount === 0 &&
          kpis.leftCount === 0 ? (
            <EmptyState
              title="Your register is ready"
              description="Add your first member or bulk-import your existing notebook from a CSV file."
              actionTitle="Add First Member"
              onAction={() => router.push("/member/new")}
            />
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function StatusTile({
  label,
  subtitle,
  count,
  dotColor,
  accentText,
  onPress,
}: {
  label: string;
  subtitle: string;
  count: number;
  dotColor: string;
  accentText: string;
  onPress: () => void;
}) {
  const palette = useAppPalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        backgroundColor: pressed ? palette.surfaceSecondary : palette.surface,
        borderColor: palette.border,
        borderWidth: 1,
        borderTopWidth: 3,
        borderTopColor: dotColor,
        borderRadius: radius.md,
        borderCurve: "continuous",
        padding: spacing.md,
        gap: spacing.xs + 1,
        boxShadow: shadows.paperStack,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: dotColor,
          }}
        />
        <ThemedText
          variant="caption"
          style={{ color: accentText, fontWeight: "700" }}
          numberOfLines={1}
        >
          {label}
        </ThemedText>
      </View>
      <ThemedText variant="kpi" tabularNums>
        {count}
      </ThemedText>
      <ThemedText variant="caption" muted numberOfLines={1}>
        {subtitle}
      </ThemedText>
    </Pressable>
  );
}

function PulseTile({
  label,
  value,
  sf,
  md,
  iconColor,
  onPress,
}: {
  label: string;
  value: string;
  sf: Parameters<typeof AppIcon>[0]["sf"];
  md: Parameters<typeof AppIcon>[0]["md"];
  iconColor: string;
  onPress: () => void;
}) {
  const palette = useAppPalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: "46%",
        backgroundColor: pressed ? palette.surfaceSecondary : palette.surface,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: radius.md,
        borderCurve: "continuous",
        padding: spacing.md + 2,
        gap: spacing.sm,
        boxShadow: shadows.paperStack,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <ThemedText variant="kpi" tabularNums>
          {value}
        </ThemedText>
        <AppIcon sf={sf} md={md} size={18} color={iconColor} />
      </View>
      <ThemedText variant="caption" muted numberOfLines={1}>
        {label}
      </ThemedText>
    </Pressable>
  );
}
