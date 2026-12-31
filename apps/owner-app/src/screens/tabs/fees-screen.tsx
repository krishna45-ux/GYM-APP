import {
  formatDateDisplay,
  formatINR,
  searchMembersElastic,
  searchPaymentsElastic,
  type HighlightSpan,
} from "@gymkhata/shared";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { MemberCard } from "@/components/member-card";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { ElasticSearchBar } from "@/components/ui/search-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace } from "@/features/hooks";
import { radius, shadows, spacing, useAppPalette } from "@/theme";

type FeesTab = "udhaar" | "expired" | "history";

export function FeesScreen() {
  const palette = useAppPalette();
  const { gymContext } = useAuth();
  const {
    membersWithStatus,
    payments,
    kpis,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useGymWorkspace();

  const [tab, setTab] = useState<FeesTab>("udhaar");
  const [search, setSearch] = useState("");
  const canWrite = gymContext?.subscription?.can_write ?? true;

  const memberMap = useMemo(() => {
    const m = new Map<string, (typeof membersWithStatus)[number]>();
    for (const item of membersWithStatus) m.set(item.member.id, item);
    return m;
  }, [membersWithStatus]);

  const udhaarBase = useMemo(
    () =>
      membersWithStatus.filter(
        (m) =>
          m.member.lifecycle_status === "active" &&
          m.status.cardStatus === "yellow"
      ),
    [membersWithStatus]
  );

  const expiredBase = useMemo(
    () =>
      membersWithStatus.filter(
        (m) =>
          m.member.lifecycle_status === "active" &&
          m.status.cardStatus === "red"
      ),
    [membersWithStatus]
  );

  const udhaarHits = useMemo(
    () => searchMembersElastic(udhaarBase, search),
    [udhaarBase, search]
  );
  const expiredHits = useMemo(
    () => searchMembersElastic(expiredBase, search),
    [expiredBase, search]
  );

  const paymentRecords = useMemo(
    () =>
      payments.map((payment) => ({
        payment,
        member: memberMap.get(payment.member_id)?.member ?? null,
      })),
    [payments, memberMap]
  );

  const paymentHits = useMemo(
    () => searchPaymentsElastic(paymentRecords, search),
    [paymentRecords, search]
  );

  if (isLoading && !kpis) {
    return <LoadingState message="Loading fee ledger..." />;
  }

  const totalPool = kpis
    ? Math.max(1, kpis.currentMonthRevenue + kpis.totalOutstanding)
    : 1;
  const collectedPct = kpis
    ? Math.round((kpis.currentMonthRevenue / totalPool) * 100)
    : 0;
  const udhaarPct = kpis
    ? Math.round((kpis.totalUdhaarAmount / totalPool) * 100)
    : 0;

  const header = (
    <View style={{ gap: spacing.md, marginBottom: spacing.xs }}>
      {error ? (
        <ErrorBanner message={error.message} onRetry={() => void refetch()} />
      ) : null}

      {kpis ? (
        <SurfaceCard marginLine style={{ gap: spacing.md }}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <View style={{ gap: 2 }}>
              <ThemedText variant="caption" muted style={{ fontWeight: "700" }}>
                COLLECTED THIS MONTH
              </ThemedText>
              <ThemedText
                variant="title"
                tabularNums
                style={{ color: palette.greenText, fontSize: 26 }}
              >
                {formatINR(kpis.currentMonthRevenue)}
              </ThemedText>
            </View>
            <AppButton
              title="+ Record Fee"
              size="sm"
              disabled={!canWrite}
              onPress={() => router.push("/payment/new")}
            />
          </View>

          {/* Stacked Fee Ratio Bar */}
          <View
            style={{
              height: 8,
              borderRadius: 4,
              backgroundColor: palette.redBg,
              overflow: "hidden",
              flexDirection: "row",
            }}
          >
            <View
              style={{
                width: `${collectedPct}%`,
                backgroundColor: palette.greenSolid,
              }}
            />
            <View
              style={{
                width: `${udhaarPct}%`,
                backgroundColor: palette.yellowSolid,
              }}
            />
          </View>

          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <ThemedText variant="caption" muted>
                Udhaar (Active)
              </ThemedText>
              <ThemedText
                variant="headline"
                tabularNums
                style={{ color: palette.yellowText }}
              >
                {formatINR(kpis.totalUdhaarAmount)}
              </ThemedText>
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText variant="caption" muted>
                Past Unpaid
              </ThemedText>
              <ThemedText
                variant="headline"
                tabularNums
                style={{ color: palette.redText }}
              >
                {formatINR(kpis.pendingPastUnpaid)}
              </ThemedText>
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText variant="caption" muted>
                Renewal Due
              </ThemedText>
              <ThemedText
                variant="headline"
                tabularNums
                style={{ color: palette.redText }}
              >
                {formatINR(kpis.pendingRenewalDue)}
              </ThemedText>
            </View>
          </View>
        </SurfaceCard>
      ) : null}

      <ElasticSearchBar
        value={search}
        onChangeText={setSearch}
        resultCount={
          tab === "udhaar"
            ? udhaarHits.length
            : tab === "expired"
              ? expiredHits.length
              : paymentHits.length
        }
        placeholder={
          tab === "history"
            ? "Search member, amount (e.g. 400), upi, cash..."
            : "Search pending member by name, phone, or ID..."
        }
      />

      <SegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { key: "udhaar", label: `Udhaar (${udhaarHits.length})` },
          { key: "expired", label: `Expired (${expiredHits.length})` },
          { key: "history", label: `History (${paymentHits.length})` },
        ]}
      />
    </View>
  );

  if (tab === "history") {
    return (
      <FlatList
        data={paymentHits}
        keyExtractor={(h) => h.item.payment.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1, backgroundColor: palette.background }}
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
        }
        contentContainerStyle={{
          padding: spacing.lg,
          gap: spacing.sm,
          paddingBottom: spacing.xxl,
        }}
        ListHeaderComponent={header}
        renderItem={({ item: hit }) => {
          const { payment: p, member: mem } = hit.item;
          const isVoid = p.status === "voided";
          return (
            <Pressable
              onPress={() =>
                router.push({ pathname: "/payment/[id]", params: { id: p.id } })
              }
              style={({ pressed }) => ({
                backgroundColor: pressed ? palette.surfaceSecondary : palette.surface,
                borderColor: palette.border,
                borderWidth: 1,
                borderLeftWidth: 3,
                borderLeftColor: isVoid ? palette.redSolid : palette.greenSolid,
                borderRadius: radius.md,
                borderCurve: "continuous",
                padding: spacing.md + 2,
                gap: spacing.xs,
                opacity: isVoid ? 0.65 : 1,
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
                <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs, flex: 1 }}>
                  <HighlightedText
                    text={mem?.full_name ?? "Member"}
                    highlights={hit.highlights.member_name}
                    variant="headline"
                  />
                  <ThemedText variant="caption" muted>
                    {mem?.member_code ?? ""}
                  </ThemedText>
                </View>
                <ThemedText
                  variant="headline"
                  tabularNums
                  style={{
                    color: isVoid ? palette.redText : palette.greenText,
                    textDecorationLine: isVoid ? "line-through" : "none",
                  }}
                >
                  {formatINR(p.amount)}
                </ThemedText>
              </View>

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <ThemedText variant="caption" muted>
                  {formatDateDisplay(p.payment_date)} • {p.method.toUpperCase()}
                  {p.notes ? ` • ${p.notes}` : ""}
                </ThemedText>
                {isVoid ? (
                  <StatusBadge label="Voided" tone="red" />
                ) : (
                  <StatusBadge label="Recorded" tone="green" />
                )}
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <EmptyState
            title={search ? "No matching payments" : "No payment records yet"}
            description={
              search
                ? "Try searching another name, amount, or payment mode."
                : "All manually recorded Cash, UPI, and Bank Transfer fees appear here."
            }
          />
        }
      />
    );
  }

  const hits = tab === "udhaar" ? udhaarHits : expiredHits;
  return (
    <FlatList
      data={hits}
      keyExtractor={(h) => h.item.member.id}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: palette.background }}
      refreshControl={
        <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
      }
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.md,
        paddingBottom: spacing.xxl,
      }}
      ListHeaderComponent={header}
      renderItem={({ item: hit }) => (
        <MemberCard
          item={hit.item}
          highlights={hit.highlights as Record<string, HighlightSpan[]>}
          onPress={() =>
            router.push({
              pathname: "/member/[id]",
              params: { id: hit.item.member.id },
            })
          }
          onQuickPay={
            canWrite
              ? () =>
                  router.push({
                    pathname: "/payment/new",
                    params: { memberId: hit.item.member.id },
                  })
              : undefined
          }
        />
      )}
      ListEmptyComponent={
        <EmptyState
          title={
            search
              ? "No matching members"
              : tab === "udhaar"
                ? "No active udhaar!"
                : "No expired memberships!"
          }
          description={
            search
              ? "Try clearing your search filter."
              : tab === "udhaar"
                ? "All active members have cleared their current cycle fees."
                : "Every active member is currently within a valid cycle."
          }
        />
      }
    />
  );
}
