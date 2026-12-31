import { formatDateDisplay, formatINR } from "@gymkhata/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminIcon,
  AdminSectionHeader,
  AdminText,
} from "@/components/ui";
import {
  approveGymAccount,
  fetchAdminGyms,
  fetchPlatformOverview,
  toggleGymAccountStatus,
  type AdminGymRow,
} from "@/features/admin-api";
import {
  formatCapacityText,
  formatExpiryCountdown,
  formatLocation,
  formatRelativeActivity,
  getAccountBadgeTone,
  getStatusLabel,
  getSubBadgeTone,
} from "@/features/gym-display";
import { useAdminPalette } from "@/theme/palette";

const FILTERS = [
  "all",
  "pending_approval",
  "trial",
  "active",
  "grace_warning",
  "read_only",
  "suspended",
  "rejected",
] as const;

type FilterKey = (typeof FILTERS)[number];

export function OverviewAndGymsScreen() {
  const p = useAdminPalette();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [busyGymId, setBusyGymId] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["admin-overview"],
    queryFn: fetchPlatformOverview,
  });

  const gymsQuery = useQuery({
    queryKey: ["admin-gyms"],
    queryFn: fetchAdminGyms,
  });

  const refreshAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-overview"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-gyms"] }),
    ]);
  };

  const counts = useMemo(() => {
    const map: Record<FilterKey, number> = {
      all: 0,
      pending_approval: 0,
      trial: 0,
      active: 0,
      grace_warning: 0,
      read_only: 0,
      suspended: 0,
      rejected: 0,
    };
    for (const g of gymsQuery.data ?? []) {
      map.all += 1;
      if (g.account_status === "pending_approval") map.pending_approval += 1;
      if (g.account_status === "suspended") map.suspended += 1;
      if (g.account_status === "rejected") map.rejected += 1;
      if (g.account_status === "active") {
        const sub = g.effective_subscription_status;
        if (sub === "trial") map.trial += 1;
        else if (sub === "active") map.active += 1;
        else if (sub === "grace_warning") map.grace_warning += 1;
        else if (sub === "read_only") map.read_only += 1;
      }
    }
    return map;
  }, [gymsQuery.data]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (gymsQuery.data ?? []).filter((g) => {
      if (filter === "pending_approval" && g.account_status !== "pending_approval") {
        return false;
      } else if (filter === "suspended" && g.account_status !== "suspended") {
        return false;
      } else if (filter === "rejected" && g.account_status !== "rejected") {
        return false;
      } else if (
        (filter === "trial" ||
          filter === "active" ||
          filter === "grace_warning" ||
          filter === "read_only") &&
        (g.account_status !== "active" || g.effective_subscription_status !== filter)
      ) {
        return false;
      }

      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        (g.owner_name ?? "").toLowerCase().includes(q) ||
        (g.city ?? "").toLowerCase().includes(q) ||
        (g.state ?? "").toLowerCase().includes(q) ||
        (g.phone ?? "").toLowerCase().includes(q) ||
        (g.owner_phone ?? "").toLowerCase().includes(q) ||
        (g.email ?? "").toLowerCase().includes(q) ||
        (g.owner_email ?? "").toLowerCase().includes(q) ||
        (g.member_id_prefix ?? "").toLowerCase().includes(q)
      );
    });
  }, [gymsQuery.data, search, filter]);

  const handleQuickApprove = async (gym: AdminGymRow) => {
    setBusyGymId(gym.id);
    try {
      await approveGymAccount(gym.id, 30);
      await refreshAll();
      Alert.alert("Approved", `${gym.name} is now active with a 30-day free trial.`);
    } catch (err) {
      Alert.alert(
        "Approval Failed",
        err instanceof Error ? err.message : "Could not approve gym."
      );
    } finally {
      setBusyGymId(null);
    }
  };

  const handleQuickReject = (gym: AdminGymRow) => {
    Alert.alert(
      "Reject Registration?",
      `Reject ${gym.name}? The owner will see a declined status until you approve it later.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reject",
          style: "destructive",
          onPress: async () => {
            setBusyGymId(gym.id);
            try {
              await toggleGymAccountStatus(gym.id, "rejected");
              await refreshAll();
            } catch (err) {
              Alert.alert(
                "Error",
                err instanceof Error ? err.message : "Could not reject gym."
              );
            } finally {
              setBusyGymId(null);
            }
          },
        },
      ]
    );
  };

  const ov = overviewQuery.data;
  const pendingCount = ov?.pending_approval_gyms ?? counts.pending_approval;

  const renderGym = ({ item }: { item: AdminGymRow }) => {
    const isPending = item.account_status === "pending_approval";
    const isSuspended = item.account_status === "suspended";
    const isRejected = item.account_status === "rejected";
    const subStatus = item.effective_subscription_status;

    const maxMembers = item.max_active_members;
    const hasCap = typeof maxMembers === "number" && maxMembers > 0;
    const usageRatio = hasCap ? Math.min(1, item.active_members / maxMembers) : 0;
    const capBarColor =
      usageRatio >= 0.9 ? p.redSolid : usageRatio >= 0.75 ? p.yellowSolid : p.accent;

    const initials = item.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? "")
      .join("");

    const phone = item.owner_phone ?? item.phone;
    const email = item.owner_email ?? item.email;
    const location = formatLocation(item.city, item.state);

    const primaryBadgeLabel = isPending
      ? "PENDING APPROVAL"
      : isSuspended
        ? "SUSPENDED"
        : isRejected
          ? "REJECTED"
          : getStatusLabel(subStatus).toUpperCase();
    const primaryBadgeTone =
      isPending || isSuspended || isRejected
        ? getAccountBadgeTone(item.account_status)
        : getSubBadgeTone(subStatus);

    return (
      <Pressable
        onPress={() =>
          router.push({ pathname: "/gym/[id]", params: { id: item.id } })
        }
        style={({ pressed }) => ({ opacity: pressed ? 0.88 : 1 })}
      >
        <AdminCard
          style={{
            gap: 10,
            borderColor: isPending ? p.yellowBorder : p.border,
          }}
        >
          {/* Header Row */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 11 }}>
            <View
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                backgroundColor: isPending ? p.yellowBg : p.accentSoft,
                borderColor: isPending ? p.yellowBorder : p.border,
                borderWidth: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <AdminText
                variant="subhead"
                style={{
                  fontWeight: "800",
                  color: isPending ? p.yellowText : p.accent,
                }}
              >
                {initials || "GY"}
              </AdminText>
            </View>

            <View style={{ flex: 1, gap: 2 }}>
              <AdminText variant="headline" numberOfLines={1}>
                {item.name}
              </AdminText>
              <AdminText variant="caption" muted numberOfLines={1}>
                {item.owner_name ? `${item.owner_name} • ` : ""}
                {location}
              </AdminText>
            </View>

            <AdminBadge label={primaryBadgeLabel} tone={primaryBadgeTone} />
          </View>

          {/* Contact Strip */}
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 10,
            }}
          >
            <AdminText variant="caption" muted>
              {phone ?? "No phone"}
              {email ? ` • ${email}` : ""}
              {item.member_id_prefix ? ` • ID: ${item.member_id_prefix}` : ""}
            </AdminText>
          </View>

          {isPending ? (
            <View
              style={{
                backgroundColor: p.yellowBg,
                borderColor: p.yellowBorder,
                borderWidth: 1,
                borderRadius: 12,
                padding: 10,
                gap: 8,
              }}
            >
              <AdminText variant="caption" style={{ color: p.yellowText }}>
                Awaiting approval • Default fee{" "}
                {typeof item.default_fee === "number"
                  ? `${formatINR(item.default_fee)} / ${item.default_duration_days ?? 30}d`
                  : "—"}
              </AdminText>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <AdminButton
                    title="Approve (30d Trial)"
                    size="sm"
                    variant="success"
                    loading={busyGymId === item.id}
                    sf="checkmark.circle.fill"
                    md="check-circle"
                    onPress={() => void handleQuickApprove(item)}
                  />
                </View>
                <AdminButton
                  title="Reject"
                  size="sm"
                  variant="secondary"
                  disabled={busyGymId === item.id}
                  onPress={() => handleQuickReject(item)}
                />
              </View>
            </View>
          ) : (
            <View
              style={{
                backgroundColor: p.surfaceAlt,
                borderRadius: 12,
                padding: 10,
                gap: 6,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <AdminText variant="subhead" style={{ fontWeight: "700" }}>
                  {item.plan_name ?? "No Active Plan"}
                </AdminText>
                <AdminText
                  variant="caption"
                  tabular
                  style={{
                    color:
                      subStatus === "grace_warning" || subStatus === "read_only"
                        ? p.yellowText
                        : p.muted,
                    fontWeight: "600",
                  }}
                >
                  {item.ends_at
                    ? `${formatDateDisplay(item.ends_at)} (${formatExpiryCountdown(item.ends_at)})`
                    : "No expiry"}
                </AdminText>
              </View>

              <View style={{ gap: 4 }}>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                  }}
                >
                  <AdminText variant="caption" muted tabular>
                    {formatCapacityText(item.active_members, maxMembers)}
                    {typeof item.inactive_members === "number"
                      ? ` · ${item.inactive_members} inactive · ${item.left_members ?? 0} left`
                      : ` · ${item.total_members} total`}
                  </AdminText>
                  {hasCap ? (
                    <AdminText variant="caption" muted tabular>
                      {Math.round(usageRatio * 100)}%
                    </AdminText>
                  ) : null}
                </View>
                {hasCap ? (
                  <View
                    style={{
                      height: 5,
                      borderRadius: 3,
                      backgroundColor: p.border,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        width: `${Math.round(usageRatio * 100)}%`,
                        height: "100%",
                        borderRadius: 3,
                        backgroundColor: capBarColor,
                      }}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          )}

          {/* Footer Meta Row */}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <AdminText variant="caption" muted>
              {isPending
                ? `Registered ${formatDateDisplay(item.created_at.slice(0, 10))}`
                : item.last_activity_at
                  ? formatRelativeActivity(item.last_activity_at)
                  : `Total members: ${item.total_members}`}
            </AdminText>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              {typeof item.saas_total_paid_inr === "number" &&
              item.saas_total_paid_inr > 0 ? (
                <AdminText variant="caption" tabular style={{ fontWeight: "700" }}>
                  {formatINR(item.saas_total_paid_inr)}
                </AdminText>
              ) : null}
              <AdminIcon
                sf="chevron.right"
                md="chevron-right"
                size={15}
                color={p.muted}
              />
            </View>
          </View>
        </AdminCard>
      </Pressable>
    );
  };

  return (
    <FlatList
      data={filtered}
      keyExtractor={(g) => g.id}
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={gymsQuery.isRefetching || overviewQuery.isRefetching}
          onRefresh={() => {
            void overviewQuery.refetch();
            void gymsQuery.refetch();
          }}
        />
      }
      ListHeaderComponent={
        <View style={{ gap: 12, marginBottom: 4 }}>
          {overviewQuery.error || gymsQuery.error ? (
            <AdminCard
              style={{
                backgroundColor: p.redBg,
                borderColor: p.redBorder,
                gap: 8,
              }}
            >
              <AdminText variant="subhead" style={{ color: p.redText }}>
                {(overviewQuery.error ?? gymsQuery.error)?.message}
              </AdminText>
              <AdminButton
                title="Retry"
                variant="secondary"
                size="sm"
                onPress={() => {
                  void overviewQuery.refetch();
                  void gymsQuery.refetch();
                }}
              />
            </AdminCard>
          ) : null}

          {/* Executive Hero Summary */}
          {ov ? (
            <AdminCard variant="hero" style={{ gap: 14 }}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                }}
              >
                <View style={{ gap: 2 }}>
                  <AdminText
                    variant="caption"
                    style={{
                      color: p.heroAccent,
                      fontWeight: "700",
                      letterSpacing: 1,
                    }}
                  >
                    THIS MONTH SAAS REVENUE
                  </AdminText>
                  <AdminText variant="hero" tabular style={{ color: p.heroText }}>
                    {formatINR(ov.current_month_saas_revenue_inr)}
                  </AdminText>
                </View>
                <AdminBadge
                  label={`${ov.active_gyms} / ${ov.total_gyms} LIVE`}
                  tone="blue"
                />
              </View>

              <View
                style={{
                  flexDirection: "row",
                  borderTopWidth: 1,
                  borderTopColor: "rgba(148, 163, 184, 0.2)",
                  paddingTop: 12,
                  gap: 12,
                }}
              >
                <View style={{ flex: 1 }}>
                  <AdminText variant="caption" style={{ color: p.heroMuted }}>
                    Active Members
                  </AdminText>
                  <AdminText variant="kpi" tabular style={{ color: p.heroText }}>
                    {ov.total_active_members}
                  </AdminText>
                </View>
                <View style={{ flex: 1 }}>
                  <AdminText variant="caption" style={{ color: p.heroMuted }}>
                    On Trial
                  </AdminText>
                  <AdminText variant="kpi" tabular style={{ color: p.heroText }}>
                    {counts.trial}
                  </AdminText>
                </View>
                <View style={{ flex: 1 }}>
                  <AdminText variant="caption" style={{ color: p.heroMuted }}>
                    Grace Due
                  </AdminText>
                  <AdminText
                    variant="kpi"
                    tabular
                    style={{
                      color: counts.grace_warning > 0 ? "#FCD34D" : p.heroText,
                    }}
                  >
                    {counts.grace_warning}
                  </AdminText>
                </View>
              </View>
            </AdminCard>
          ) : overviewQuery.isLoading ? (
            <ActivityIndicator color={p.accent} style={{ paddingVertical: 20 }} />
          ) : null}

          {/* Pending Approvals Alert Strip */}
          {pendingCount > 0 ? (
            <Pressable onPress={() => setFilter("pending_approval")}>
              <AdminCard
                style={{
                  backgroundColor: p.yellowBg,
                  borderColor: p.yellowBorder,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingVertical: 12,
                  gap: 10,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    flex: 1,
                  }}
                >
                  <AdminIcon
                    sf="clock.badge.exclamationmark"
                    md="pending-actions"
                    size={20}
                    color={p.yellowText}
                  />
                  <AdminText
                    variant="subhead"
                    style={{ color: p.yellowText, fontWeight: "700", flex: 1 }}
                  >
                    {pendingCount} gym{pendingCount === 1 ? "" : "s"} waiting for approval
                  </AdminText>
                </View>
                <AdminText
                  variant="caption"
                  style={{ color: p.yellowText, fontWeight: "700" }}
                >
                  Review →
                </AdminText>
              </AdminCard>
            </Pressable>
          ) : null}

          {/* Search */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: p.surface,
              borderColor: p.border,
              borderWidth: 1,
              borderRadius: 12,
              paddingHorizontal: 12,
              minHeight: 46,
              gap: 8,
            }}
          >
            <AdminIcon sf="magnifyingglass" md="search" size={18} color={p.muted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search gym, owner, city, phone, or prefix..."
              placeholderTextColor={p.muted}
              style={{
                flex: 1,
                color: p.text,
                fontSize: 14.5,
                paddingVertical: 10,
              }}
            />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch("")} hitSlop={8}>
                <AdminIcon sf="xmark.circle.fill" md="close" size={18} color={p.muted} />
              </Pressable>
            ) : null}
          </View>

          {/* Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            {FILTERS.map((key) => {
              const active = filter === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setFilter(key)}
                  style={{
                    backgroundColor: active ? p.accent : p.surface,
                    borderColor: active ? p.accent : p.border,
                    borderWidth: 1,
                    borderRadius: 999,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                  }}
                >
                  <AdminText
                    variant="caption"
                    tabular
                    style={{
                      color: active ? "#FFFFFF" : p.textSecondary,
                      fontWeight: "700",
                    }}
                  >
                    {getStatusLabel(key)} ({counts[key]})
                  </AdminText>
                </Pressable>
              );
            })}
          </ScrollView>

          <AdminSectionHeader
            title="Registered Gyms"
            right={`${filtered.length} shown`}
          />
        </View>
      }
      renderItem={renderGym}
      ListEmptyComponent={
        gymsQuery.isLoading ? undefined : (
          <AdminCard style={{ alignItems: "center", paddingVertical: 28, gap: 6 }}>
            <AdminIcon
              sf="building.2"
              md="store"
              size={28}
              color={p.muted}
            />
            <AdminText variant="headline">No gyms found</AdminText>
            <AdminText variant="caption" muted style={{ textAlign: "center" }}>
              {search || filter !== "all"
                ? "Try clearing your search or selecting another filter."
                : "New self-service gym sign-ups will appear here for approval."}
            </AdminText>
          </AdminCard>
        )
      }
    />
  );
}
