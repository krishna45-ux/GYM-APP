import {
  buildWhatsAppUrl,
  computeMemberFacets,
  formatDateDisplay,
  formatINR,
  getYearMonth,
  renderMessageTemplate,
  searchMembersElastic,
  type HighlightSpan,
  type MemberWithStatus,
} from "@gymkhata/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { MemberCard } from "@/components/member-card";
import { AppButton } from "@/components/ui/button";
import { ElasticSearchBar } from "@/components/ui/search-bar";
import {
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { logDeepLinkMessage } from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace } from "@/features/hooks";
import { radius, shadows, spacing, useAppPalette } from "@/theme";

type FilterKey =
  | "active"
  | "all"
  | "green"
  | "yellow"
  | "red"
  | "expiring"
  | "new"
  | "inactive"
  | "left";

type SortKey = "relevance" | "expiry" | "status" | "name" | "joining";

const FILTERS: readonly { key: FilterKey; label: string }[] = [
  { key: "active", label: "Active" },
  { key: "green", label: "Paid" },
  { key: "yellow", label: "Udhaar" },
  { key: "red", label: "Expired" },
  { key: "expiring", label: "Expiring 5d" },
  { key: "new", label: "New" },
  { key: "all", label: "All" },
  { key: "inactive", label: "Inactive" },
  { key: "left", label: "Left" },
];

const SORTS: readonly { key: SortKey; label: string }[] = [
  { key: "status", label: "Status" },
  { key: "expiry", label: "Expiry" },
  { key: "name", label: "Name" },
  { key: "joining", label: "Joined" },
];

export function MembersScreen() {
  const palette = useAppPalette();
  const params = useLocalSearchParams<{ filter?: string }>();
  const { gymContext } = useAuth();
  const {
    gym,
    today,
    membersWithStatus,
    templates,
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useGymWorkspace();

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("active");
  const [sortBy, setSortBy] = useState<SortKey>("status");

  useEffect(() => {
    if (params.filter && FILTERS.some((f) => f.key === params.filter)) {
      setFilter(params.filter as FilterKey);
    }
  }, [params.filter]);

  const currentYearMonth = getYearMonth(today);
  const canWrite = gymContext?.subscription?.can_write ?? true;

  const elasticHits = useMemo(() => {
    return searchMembersElastic(membersWithStatus, search);
  }, [membersWithStatus, search]);

  const facetCounts = useMemo(
    () => computeMemberFacets(elasticHits.map((h) => h.item)),
    [elasticHits]
  );

  const filteredHits = useMemo(() => {
    const list = elasticHits.filter(({ item: { member, status } }) => {
      switch (filter) {
        case "all":
          return true;
        case "active":
          return member.lifecycle_status === "active";
        case "green":
          return (
            member.lifecycle_status === "active" && status.cardStatus === "green"
          );
        case "yellow":
          return (
            member.lifecycle_status === "active" && status.cardStatus === "yellow"
          );
        case "red":
          return (
            member.lifecycle_status === "active" && status.cardStatus === "red"
          );
        case "expiring":
          return member.lifecycle_status === "active" && status.isExpiringSoon;
        case "new":
          return (
            !member.is_anonymized &&
            member.joining_date.startsWith(currentYearMonth)
          );
        case "inactive":
          return member.lifecycle_status === "inactive";
        case "left":
          return member.lifecycle_status === "left";
      }
    });

    if (search.trim().length > 0 && sortBy === "relevance") {
      return list;
    }

    const statusOrder = { red: 0, yellow: 1, green: 2 };
    return [...list].sort((a, b) => {
      if (search.trim().length > 0 && a.score !== b.score) {
        return b.score - a.score;
      }
      if (sortBy === "name") {
        return a.item.member.full_name.localeCompare(b.item.member.full_name);
      }
      if (sortBy === "joining") {
        return b.item.member.joining_date.localeCompare(a.item.member.joining_date);
      }
      if (sortBy === "expiry") {
        const ea = a.item.status.latestCycle?.expiry_date ?? "9999-12-31";
        const eb = b.item.status.latestCycle?.expiry_date ?? "9999-12-31";
        return ea.localeCompare(eb);
      }
      const sa = statusOrder[a.item.status.cardStatus];
      const sb = statusOrder[b.item.status.cardStatus];
      if (sa !== sb) return sa - sb;
      return a.item.member.full_name.localeCompare(b.item.member.full_name);
    });
  }, [elasticHits, filter, sortBy, search, currentYearMonth]);

  const handleQuickWhatsApp = async (item: MemberWithStatus) => {
    if (!gym) return;
    const { member, status } = item;
    const eventKey =
      status.cardStatus === "yellow"
        ? "udhaar_reminder"
        : status.cardStatus === "red"
          ? "expired_renewal"
          : "upcoming_due";
    const tpl = templates.find((t) => t.event_key === eventKey) ?? templates[0];
    const body = renderMessageTemplate(
      tpl?.body_template ??
        "Hi {{member_name}}, reminder from {{gym_name}}. Pending amount: {{due_amount}}.",
      {
        member_name: member.full_name,
        member_id: member.member_code,
        gym_name: gym.name,
        fee_amount: formatINR(member.default_fee),
        due_amount: formatINR(
          status.cardStatus === "red"
            ? status.pendingFeesTotal
            : status.totalOpenBalance
        ),
        due_date: status.activeCycle?.promised_payment_date
          ? formatDateDisplay(status.activeCycle.promised_payment_date)
          : "as soon as possible",
        expiry_date: status.latestCycle
          ? formatDateDisplay(status.latestCycle.expiry_date)
          : "-",
      }
    );

    if (canWrite) {
      void logDeepLinkMessage({
        gymId: gym.id,
        memberId: member.id,
        templateId: tpl?.id,
        channel: "whatsapp",
        category: "utility",
        renderedBody: body,
      });
    }
    await Linking.openURL(buildWhatsAppUrl(member.phone, body));
  };

  const getFacetCount = (key: FilterKey): number | null => {
    switch (key) {
      case "active":
        return facetCounts.active;
      case "all":
        return facetCounts.all;
      case "green":
        return facetCounts.green;
      case "yellow":
        return facetCounts.yellow;
      case "red":
        return facetCounts.red;
      case "expiring":
        return facetCounts.expiring;
      case "inactive":
        return facetCounts.inactive;
      case "left":
        return facetCounts.left;
      default:
        return null;
    }
  };

  if (isLoading && membersWithStatus.length === 0) {
    return <LoadingState message="Loading members..." />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <FlatList
        data={filteredHits}
        keyExtractor={(hit) => hit.item.member.id}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />
        }
        contentContainerStyle={{
          padding: spacing.lg,
          gap: spacing.md,
          paddingBottom: spacing.xxl,
        }}
        ListHeaderComponent={
          <View style={{ gap: spacing.md, marginBottom: spacing.xs }}>
            {error ? (
              <ErrorBanner message={error.message} onRetry={() => void refetch()} />
            ) : null}

            <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <ElasticSearchBar
                  value={search}
                  onChangeText={setSearch}
                  resultCount={filteredHits.length}
                  placeholder="Search name, phone, M-0001, udhaar..."
                />
              </View>
              <AppButton
                title="+ Add"
                size="md"
                disabled={!canWrite}
                onPress={() => router.push("/member/new")}
              />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing.xs + 2 }}
            >
              {FILTERS.map((f) => {
                const selected = filter === f.key;
                const count = getFacetCount(f.key);
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => setFilter(f.key)}
                    style={{
                      backgroundColor: selected ? palette.tint : palette.surface,
                      borderColor: selected ? palette.tint : palette.border,
                      borderWidth: 1,
                      borderRadius: radius.full,
                      paddingHorizontal: spacing.md,
                      paddingVertical: 7,
                    }}
                  >
                    <ThemedText
                      variant="caption"
                      style={{
                        color: selected ? palette.onTint : palette.textSecondary,
                        fontWeight: "700",
                      }}
                      tabularNums
                    >
                      {f.label}
                      {count !== null ? ` (${count})` : ""}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <ThemedText variant="caption" muted tabularNums>
                {filteredHits.length} member{filteredHits.length === 1 ? "" : "s"}
                {search.trim() ? " • Ranked by relevance" : ""}
              </ThemedText>
              <View style={{ flexDirection: "row", gap: spacing.xs, alignItems: "center" }}>
                {SORTS.map((s) => (
                  <Pressable
                    key={s.key}
                    onPress={() => setSortBy(s.key)}
                    style={{
                      paddingHorizontal: spacing.sm,
                      paddingVertical: 4,
                      borderRadius: radius.sm,
                      backgroundColor:
                        sortBy === s.key ? palette.surfaceSecondary : "transparent",
                    }}
                  >
                    <ThemedText
                      variant="caption"
                      style={{
                        fontWeight: sortBy === s.key ? "700" : "500",
                        color:
                          sortBy === s.key ? palette.tint : palette.textSecondary,
                      }}
                    >
                      {s.label}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        }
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
            onQuickWhatsApp={() => void handleQuickWhatsApp(hit.item)}
          />
        )}
        ListEmptyComponent={
          search || filter !== "active" ? (
            <EmptyState
              title="No matching members"
              description="Try clearing the search query or switching the status filter."
              actionTitle="Reset Filters"
              onAction={() => {
                setSearch("");
                setFilter("active");
              }}
            />
          ) : (
            <EmptyState
              title="No active members yet"
              description="Register your first member or bulk import via CSV."
              actionTitle="Add New Member"
              onAction={() => router.push("/member/new")}
            />
          )
        }
      />
    </View>
  );
}
