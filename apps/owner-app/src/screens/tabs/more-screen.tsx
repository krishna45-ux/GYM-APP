import { formatDateDisplay } from "@gymkhata/shared";
import { router } from "expo-router";
import { Alert, ScrollView, View } from "react-native";
import { SurfaceCard } from "@/components/ui/card";
import { GroupedRow, GroupedSection } from "@/components/ui/grouped-list";
import { ThemedText } from "@/components/ui/themed-text";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace } from "@/features/hooks";
import { radius, spacing, useAppPalette } from "@/theme";

export function MoreScreen() {
  const palette = useAppPalette();
  const { gymContext, signOut } = useAuth();
  const { kpis } = useGymWorkspace();

  const gym = gymContext?.gym;
  const sub = gymContext?.subscription;

  const initials = (gym?.name ?? "GK")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");

  const handleSignOut = () => {
    Alert.alert("Sign Out?", "You can sign back in anytime with your credentials.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: () => void signOut() },
    ]);
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.xl,
        paddingBottom: spacing.xxl,
      }}
    >
      <SurfaceCard variant="hero" style={{ gap: spacing.sm + 2 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.md,
          }}
        >
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: radius.md,
              backgroundColor: "rgba(217, 179, 92, 0.16)",
              borderColor: palette.goldAccent,
              borderWidth: 1,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ThemedText
              variant="headline"
              style={{ color: palette.goldAccent, fontWeight: "800" }}
            >
              {initials || "GK"}
            </ThemedText>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <ThemedText variant="title" style={{ color: palette.heroText }}>
              {gym?.name ?? "My Gym"}
            </ThemedText>
            <ThemedText variant="subhead" style={{ color: palette.heroMuted }}>
              {gymContext?.profile?.full_name ?? "Owner"}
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
              }}
            >
              {(sub?.plan_name ?? "Trial").replace(" (30 Days)", "").toUpperCase()}
            </ThemedText>
          </View>
        </View>
        {sub?.ends_at ? (
          <ThemedText variant="caption" style={{ color: palette.heroMuted }}>
            Valid till {formatDateDisplay(sub.ends_at)}
            {sub.status === "read_only" ? " • Read-only mode" : ""}
          </ThemedText>
        ) : null}
      </SurfaceCard>

      <GroupedSection title="Member Retention & Data">
        <GroupedRow
          title="Search Directory & Payments"
          subtitle="Instant search by name, ID, phone number, or payment"
          sf="magnifyingglass"
          md="search"
          onPress={() => router.push("/search")}
        />
        <GroupedRow
          title="Inactive & Former Members"
          subtitle="Review paused or left members & reactivate"
          trailing={`${kpis?.inactiveCount ?? 0} / ${kpis?.leftCount ?? 0}`}
          sf="person.crop.circle.badge.minus"
          md="person-off"
          iconBg={palette.yellowBg}
          iconColor={palette.yellowText}
          onPress={() => router.push("/inactive")}
        />
        <GroupedRow
          title="Messages & Templates"
          subtitle="1-tap WhatsApp / SMS reminders & comeback offers"
          sf="message.fill"
          md="chat"
          iconBg={palette.greenBg}
          iconColor={palette.greenText}
          onPress={() => router.push("/messages")}
        />
        <GroupedRow
          title="CSV Bulk Import"
          subtitle="Migrate existing register or spreadsheet members"
          sf="square.and.arrow.down"
          md="upload-file"
          iconBg={palette.infoBg}
          iconColor={palette.infoText}
          showDivider={false}
          onPress={() => router.push("/import-csv")}
        />
      </GroupedSection>

      <GroupedSection title="Gym Configuration">
        <GroupedRow
          title="Membership Plans"
          subtitle="Configure 30-day, 90-day, 180-day & annual fees"
          sf="list.bullet.rectangle"
          md="card-membership"
          onPress={() => router.push("/plans")}
        />
        <GroupedRow
          title="Gym Settings & Security"
          subtitle="Profile, prefix, morning alerts, theme, PIN/Face ID"
          sf="gearshape.fill"
          md="settings"
          showDivider={false}
          onPress={() => router.push("/settings")}
        />
      </GroupedSection>

      <GroupedSection>
        <GroupedRow
          title="Sign Out"
          sf="rectangle.portrait.and.arrow.right"
          md="logout"
          iconBg={palette.redBg}
          iconColor={palette.redSolid}
          destructive
          showDivider={false}
          onPress={handleSignOut}
        />
      </GroupedSection>
    </ScrollView>
  );
}
