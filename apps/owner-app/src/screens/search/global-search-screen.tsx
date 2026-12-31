import {
  buildWhatsAppUrl,
  formatDateDisplay,
  formatINR,
  renderMessageTemplate,
  searchMembersElastic,
  searchPaymentsElastic,
  type MemberWithStatus,
} from "@gymkhata/shared";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  FlatList,
  Linking,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { MemberCard } from "@/components/member-card";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { ElasticSearchBar } from "@/components/ui/search-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EmptyState } from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { logDeepLinkMessage } from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace } from "@/features/hooks";
import { appStorage } from "@/lib/storage";
import { radius, shadows, spacing, useAppPalette } from "@/theme";

const RECENT_KEY = "recent_elastic_searches";
const QUICK_TAGS = ["udhaar", "overdue", "expiring", "expired", "upi", "cash"] as const;

type SearchScope = "all" | "members" | "payments";

export function GlobalSearchScreen() {
  const palette = useAppPalette();
  const { gymContext } = useAuth();
  const { gym, membersWithStatus, payments, templates } = useGymWorkspace();

  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");
  const [recents, setRecents] = useState<string[]>(() =>
    appStorage.get<string[]>(RECENT_KEY, [])
  );

  const canWrite = gymContext?.subscription?.can_write ?? true;

  const memberMap = useMemo(() => {
    const m = new Map<string, MemberWithStatus>();
    for (const item of membersWithStatus) m.set(item.member.id, item);
    return m;
  }, [membersWithStatus]);

  const paymentRecords = useMemo(
    () =>
      payments.map((payment) => ({
        payment,
        member: memberMap.get(payment.member_id)?.member ?? null,
      })),
    [payments, memberMap]
  );

  const memberHits = useMemo(() => {
    if (!query.trim()) return [];
    return searchMembersElastic(membersWithStatus, query);
  }, [membersWithStatus, query]);

  const paymentHits = useMemo(() => {
    if (!query.trim()) return [];
    return searchPaymentsElastic(paymentRecords, query);
  }, [paymentRecords, query]);

  const saveRecent = (q: string) => {
    const clean = q.trim();
    if (clean.length < 2) return;
    const next = [clean, ...recents.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    setRecents(next);
    appStorage.set(RECENT_KEY, next);
  };

  const handleQuickWhatsApp = async (item: MemberWithStatus) => {
    if (!gym) return;
    const tpl = templates.find((t) => t.event_key === "udhaar_reminder") ?? templates[0];
    const body = renderMessageTemplate(
      tpl?.body_template ?? "Hi {{member_name}}, reminder from {{gym_name}}.",
      {
        member_name: item.member.full_name,
        member_id: item.member.member_code,
        gym_name: gym.name,
        fee_amount: formatINR(item.member.default_fee),
        due_amount: formatINR(
          item.status.cardStatus === "red"
            ? item.status.pendingFeesTotal
            : item.status.totalOpenBalance
        ),
        due_date: item.status.activeCycle?.promised_payment_date
          ? formatDateDisplay(item.status.activeCycle.promised_payment_date)
          : "-",
        expiry_date: item.status.latestCycle
          ? formatDateDisplay(item.status.latestCycle.expiry_date)
          : "-",
      }
    );
    if (canWrite) {
      void logDeepLinkMessage({
        gymId: gym.id,
        memberId: item.member.id,
        templateId: tpl?.id,
        channel: "whatsapp",
        category: "utility",
        renderedBody: body,
      });
    }
    await Linking.openURL(buildWhatsAppUrl(item.member.phone, body));
  };

  const showMembers = scope === "all" || scope === "members";
  const showPayments = scope === "all" || scope === "payments";

  type UnifiedRow =
    | { kind: "section"; id: string; title: string }
    | { kind: "member"; id: string; hit: (typeof memberHits)[number] }
    | { kind: "payment"; id: string; hit: (typeof paymentHits)[number] };

  const rows: UnifiedRow[] = useMemo(() => {
    if (!query.trim()) return [];
    const list: UnifiedRow[] = [];
    if (showMembers && memberHits.length > 0) {
      list.push({
        kind: "section",
        id: "sec-members",
        title: `Members (${memberHits.length})`,
      });
      for (const hit of memberHits) {
        list.push({ kind: "member", id: `m-${hit.item.member.id}`, hit });
      }
    }
    if (showPayments && paymentHits.length > 0) {
      list.push({
        kind: "section",
        id: "sec-payments",
        title: `Payments (${paymentHits.length})`,
      });
      for (const hit of paymentHits) {
        list.push({ kind: "payment", id: `p-${hit.item.payment.id}`, hit });
      }
    }
    return list;
  }, [query, showMembers, showPayments, memberHits, paymentHits]);

  const totalHits =
    (showMembers ? memberHits.length : 0) +
    (showPayments ? paymentHits.length : 0);

  return (
    <View style={{ flex: 1, backgroundColor: palette.background }}>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: spacing.lg,
          gap: spacing.md,
          paddingBottom: spacing.xxl,
        }}
        ListHeaderComponent={
          <View style={{ gap: spacing.md }}>
            <ElasticSearchBar
              value={query}
              onChangeText={setQuery}
              autoFocus
              resultCount={totalHits}
              placeholder="Name (even typos!), phone, M-0001, amount, upi..."
              onSubmitEditing={() => saveRecent(query)}
            />

            <SegmentedControl
              value={scope}
              onChange={setScope}
              options={[
                {
                  key: "all",
                  label: query.trim()
                    ? `All (${memberHits.length + paymentHits.length})`
                    : "All",
                },
                {
                  key: "members",
                  label: query.trim() ? `Members (${memberHits.length})` : "Members",
                },
                {
                  key: "payments",
                  label: query.trim()
                    ? `Payments (${paymentHits.length})`
                    : "Payments",
                },
              ]}
            />

            {!query.trim() ? (
              <View style={{ gap: spacing.lg, paddingTop: spacing.xs }}>
                <View style={{ gap: spacing.sm }}>
                  <ThemedText variant="caption" muted style={{ fontWeight: "700" }}>
                    QUICK FILTERS
                  </ThemedText>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: spacing.xs }}
                  >
                    {QUICK_TAGS.map((tag) => (
                      <Pressable
                        key={tag}
                        onPress={() => {
                          setQuery(tag);
                          saveRecent(tag);
                        }}
                        style={{
                          backgroundColor: palette.surface,
                          borderRadius: radius.full,
                          paddingHorizontal: spacing.md,
                          paddingVertical: 7,
                          boxShadow: shadows.card,
                        }}
                      >
                        <ThemedText
                          variant="caption"
                          style={{ color: palette.tint, fontWeight: "700" }}
                        >
                          #{tag}
                        </ThemedText>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>

                {recents.length > 0 ? (
                  <View style={{ gap: spacing.sm }}>
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <ThemedText variant="caption" muted style={{ fontWeight: "700" }}>
                        RECENT SEARCHES
                      </ThemedText>
                      <Pressable
                        onPress={() => {
                          setRecents([]);
                          appStorage.remove(RECENT_KEY);
                        }}
                      >
                        <ThemedText variant="caption" style={{ color: palette.tint }}>
                          Clear
                        </ThemedText>
                      </Pressable>
                    </View>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
                      {recents.map((item) => (
                        <Pressable
                          key={item}
                          onPress={() => setQuery(item)}
                          style={{
                            backgroundColor: palette.surfaceSecondary,
                            borderRadius: radius.md,
                            paddingHorizontal: spacing.md,
                            paddingVertical: 7,
                          }}
                        >
                          <ThemedText variant="caption" style={{ fontWeight: "600" }}>
                            {item}
                          </ThemedText>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          if (item.kind === "section") {
            return (
              <ThemedText
                variant="caption"
                muted
                style={{
                  fontWeight: "700",
                  letterSpacing: 0.5,
                  textTransform: "uppercase",
                  marginTop: spacing.xs,
                }}
              >
                {item.title}
              </ThemedText>
            );
          }

          if (item.kind === "member") {
            const { hit } = item;
            return (
              <MemberCard
                item={hit.item}
                highlights={hit.highlights}
                onPress={() => {
                  saveRecent(query);
                  router.push({
                    pathname: "/member/[id]",
                    params: { id: hit.item.member.id },
                  });
                }}
                onQuickPay={
                  canWrite
                    ? () => {
                        saveRecent(query);
                        router.push({
                          pathname: "/payment/new",
                          params: { memberId: hit.item.member.id },
                        });
                      }
                    : undefined
                }
                onQuickWhatsApp={() => void handleQuickWhatsApp(hit.item)}
              />
            );
          }

          const { payment, member } = item.hit.item;
          const isVoid = payment.status === "voided";
          return (
            <Pressable
              onPress={() => {
                saveRecent(query);
                router.push({
                  pathname: "/payment/[id]",
                  params: { id: payment.id },
                });
              }}
              style={({ pressed }) => ({
                backgroundColor: pressed ? palette.surfaceSecondary : palette.surface,
                borderRadius: radius.lg,
                padding: spacing.md,
                gap: 4,
                boxShadow: shadows.card,
              })}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <HighlightedText
                  text={member?.full_name ?? "Member"}
                  highlights={item.hit.highlights.member_name}
                  variant="headline"
                />
                <ThemedText
                  variant="headline"
                  tabularNums
                  style={{
                    color: isVoid ? palette.redText : palette.greenText,
                    textDecorationLine: isVoid ? "line-through" : "none",
                  }}
                >
                  {formatINR(payment.amount)}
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
                  {formatDateDisplay(payment.payment_date)} •{" "}
                  {payment.method.toUpperCase()}
                  {payment.notes ? ` • ${payment.notes}` : ""}
                </ThemedText>
                <StatusBadge
                  label={isVoid ? "Voided" : "Payment"}
                  tone={isVoid ? "red" : "green"}
                />
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          query.trim().length > 0 ? (
            <EmptyState
              title="No matching records"
              description="Try fewer words, last 4 digits of a mobile number, or a member code like M-0001."
              actionTitle="Clear Search"
              onAction={() => setQuery("")}
            />
          ) : undefined
        }
      />
    </View>
  );
}
