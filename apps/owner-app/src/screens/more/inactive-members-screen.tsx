import {
  buildWhatsAppUrl,
  INACTIVITY_REASONS,
  searchMembersElastic,
  type HighlightSpan,
} from "@gymkhata/shared";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Linking, Pressable, ScrollView, View } from "react-native";
import { MemberCard } from "@/components/member-card";
import { ElasticSearchBar } from "@/components/ui/search-bar";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EmptyState } from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { useGymWorkspace } from "@/features/hooks";
import { radius, shadows, spacing, useAppPalette } from "@/theme";

export function InactiveMembersScreen() {
  const palette = useAppPalette();
  const { gym, membersWithStatus } = useGymWorkspace();
  const [segment, setSegment] = useState<"inactive" | "left">("inactive");
  const [reasonFilter, setReasonFilter] = useState<string>("");
  const [search, setSearch] = useState("");

  const scopedBase = useMemo(
    () =>
      membersWithStatus.filter(({ member }) => {
        if (member.lifecycle_status !== segment) return false;
        const reason =
          segment === "inactive" ? member.inactive_reason : member.left_reason;
        if (reasonFilter && reason !== reasonFilter) return false;
        return true;
      }),
    [membersWithStatus, segment, reasonFilter]
  );

  const hits = useMemo(
    () => searchMembersElastic(scopedBase, search),
    [scopedBase, search]
  );

  return (
    <FlatList
      data={hits}
      keyExtractor={(h) => h.item.member.id}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.md,
        paddingBottom: spacing.xxl,
      }}
      ListHeaderComponent={
        <View style={{ gap: spacing.md }}>
          <SegmentedControl
            value={segment}
            onChange={setSegment}
            options={[
              { key: "inactive", label: "Inactive Members" },
              { key: "left", label: "Left Gym" },
            ]}
          />

          <ElasticSearchBar
            value={search}
            onChangeText={setSearch}
            resultCount={hits.length}
            placeholder="Search name, phone, ID, or reason..."
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.xs }}
          >
            <Pressable
              onPress={() => setReasonFilter("")}
              style={{
                backgroundColor:
                  reasonFilter === "" ? palette.tint : palette.surface,
                borderRadius: radius.full,
                paddingHorizontal: spacing.md,
                paddingVertical: 6,
                boxShadow: reasonFilter === "" ? undefined : shadows.card,
              }}
            >
              <ThemedText
                variant="caption"
                style={{
                  color: reasonFilter === "" ? palette.onTint : palette.text,
                  fontWeight: "600",
                }}
              >
                All Reasons
              </ThemedText>
            </Pressable>
            {INACTIVITY_REASONS.map((r) => (
              <Pressable
                key={r}
                onPress={() => setReasonFilter((p) => (p === r ? "" : r))}
                style={{
                  backgroundColor:
                    reasonFilter === r ? palette.tint : palette.surface,
                  borderRadius: radius.full,
                  paddingHorizontal: spacing.md,
                  paddingVertical: 6,
                  boxShadow: reasonFilter === r ? undefined : shadows.card,
                }}
              >
                <ThemedText
                  variant="caption"
                  style={{
                    color: reasonFilter === r ? palette.onTint : palette.text,
                    fontWeight: "600",
                  }}
                >
                  {r}
                </ThemedText>
              </Pressable>
            ))}
          </ScrollView>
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
          onQuickWhatsApp={() =>
            void Linking.openURL(
              buildWhatsAppUrl(
                hit.item.member.phone,
                `Hi ${hit.item.member.full_name}, we miss you at ${gym?.name ?? "our gym"}! Come visit us for a special comeback offer.`
              )
            )
          }
        />
      )}
      ListEmptyComponent={
        <EmptyState
          title={`No ${segment} members`}
          description="Members marked Inactive or Left retain their full historical ledger here."
        />
      }
    />
  );
}
