import { APP_CONFIG } from "@gymkhata/shared";
import { Alert, ScrollView, View } from "react-native";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminIcon,
  AdminSectionHeader,
  AdminText,
} from "@/components/ui";
import { adminQueryClient } from "@/lib/query-client";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useAdminPalette } from "@/theme/palette";

export function AdminAccountScreen({
  email,
  fullName,
}: {
  email?: string | null;
  fullName?: string | null;
}) {
  const p = useAdminPalette();
  const initials = (fullName ?? "SA")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? "")
    .join("");

  const handleSignOut = () => {
    Alert.alert("Sign Out?", "You will need to sign in again to manage gyms.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign Out",
        style: "destructive",
        onPress: () => {
          adminQueryClient.clear();
          void supabase.auth.signOut();
        },
      },
    ]);
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}
    >
      <AdminCard variant="hero" style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View
            style={{
              width: 50,
              height: 50,
              borderRadius: 25,
              backgroundColor: "rgba(56, 189, 248, 0.2)",
              borderColor: "rgba(56, 189, 248, 0.4)",
              borderWidth: 1,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <AdminText variant="headline" style={{ color: p.heroAccent }}>
              {initials || "SA"}
            </AdminText>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <AdminText variant="title" style={{ color: p.heroText }}>
              {fullName ?? "Super Admin"}
            </AdminText>
            <AdminText variant="subhead" style={{ color: p.heroMuted }} selectable>
              {email ?? "Platform Administrator"}
            </AdminText>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <AdminBadge
            label={isSupabaseConfigured ? "LIVE DATABASE CONNECTED" : "ENV MISSING"}
            tone={isSupabaseConfigured ? "green" : "red"}
          />
        </View>
      </AdminCard>

      <AdminSectionHeader title="Platform Configuration" />
      <AdminCard style={{ gap: 10 }}>
        <MetaRow label="Product" value={APP_CONFIG.workingName} />
        <MetaRow
          label="Default Free Trial"
          value={`${APP_CONFIG.defaultTrialDays} days`}
        />
        <MetaRow
          label="Grace Period"
          value={`${APP_CONFIG.gracePeriodDays} days`}
        />
        <MetaRow label="Base Currency" value={APP_CONFIG.defaultCurrency} />
        <MetaRow label="Timezone" value={APP_CONFIG.defaultTimezone} />
      </AdminCard>

      <AdminCard style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AdminIcon
            sf="lock.shield.fill"
            md="verified-user"
            size={18}
            color={p.greenSolid}
          />
          <AdminText variant="headline">Security Policy</AdminText>
        </View>
        <AdminText variant="caption" muted>
          All platform endpoints enforce role-level checks on Supabase. Member PII is never exposed in the Super Admin overview.
        </AdminText>
      </AdminCard>

      <View style={{ paddingTop: 4 }}>
        <AdminButton
          title="Sign Out"
          variant="destructive"
          sf="rectangle.portrait.and.arrow.right"
          md="logout"
          onPress={handleSignOut}
        />
      </View>
    </ScrollView>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
      }}
    >
      <AdminText variant="subhead" muted>
        {label}
      </AdminText>
      <AdminText variant="subhead" tabular style={{ fontWeight: "600" }}>
        {value}
      </AdminText>
    </View>
  );
}
