import { Linking, ScrollView, View } from "react-native";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { ThemedText } from "@/components/ui/themed-text";
import { spacing, useAppPalette } from "@/theme";

export function PrivacyScreen() {
  const palette = useAppPalette();
  const supportPhone = (process.env.EXPO_PUBLIC_SUPPORT_PHONE ?? "").trim();
  const privacyUrl = (process.env.EXPO_PUBLIC_PRIVACY_URL ?? "").trim();
  const termsUrl = (process.env.EXPO_PUBLIC_TERMS_URL ?? "").trim();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.md,
        paddingBottom: spacing.xxl,
      }}
    >
      <SurfaceCard style={{ gap: spacing.sm }}>
        <ThemedText variant="title">Privacy Policy & Terms</ThemedText>
        <ThemedText variant="caption" muted>
          Summary of how GymKhata collects, protects, and deletes your data.
        </ThemedText>
      </SurfaceCard>

      <PolicyBlock
        title="1. Data We Collect"
        body="Gym profile details (name, phone, address, city, defaults), owner login credentials (managed securely by Supabase Auth), member details entered by you (name, mobile number, fee cycles, payment entries, optional photo/notes), and subscription records."
      />
      <PolicyBlock
        title="2. How Data Is Stored & Protected"
        body="Each gym's records are isolated in Supabase PostgreSQL with Row-Level Security so one gym cannot read or edit another gym's data. Login tokens are stored in device-encrypted storage (iOS Keychain / Android Keystore). Member photos live in private storage accessed only through short-lived signed links."
      />
      <PolicyBlock
        title="3. Payments & Messaging"
        body="GymKhata does not process, hold, or collect member fees online. All fee records are manually entered by the gym owner. WhatsApp and SMS reminders open your phone's own messaging app only when you tap send; marketing offers should go only to members who opted in."
      />
      <PolicyBlock
        title="4. Data Retention & Deletion"
        body="You can permanently anonymize any individual member's personal information from their profile for DPDP compliance while preserving numeric ledger totals. You can also permanently delete your entire gym account and uploaded media from Settings → Delete Account & Data."
      />
      <PolicyBlock
        title="5. Age & Terms of Use"
        body="GymKhata is designed for gym owners and business operators (18+). You are responsible for obtaining consent from your members before storing their contact details or sending promotional messages."
      />

      {privacyUrl.startsWith("https://") || termsUrl.startsWith("https://") ? (
        <View style={{ gap: spacing.sm }}>
          {privacyUrl.startsWith("https://") ? (
            <AppButton
              title="Open Full Privacy Policy"
              variant="secondary"
              onPress={() => void Linking.openURL(privacyUrl)}
            />
          ) : null}
          {termsUrl.startsWith("https://") ? (
            <AppButton
              title="Open Full Terms of Service"
              variant="secondary"
              onPress={() => void Linking.openURL(termsUrl)}
            />
          ) : null}
        </View>
      ) : null}

      {supportPhone.replace(/\D/g, "").length >= 10 ? (
        <AppButton
          title="Contact Security & Privacy Support"
          variant="secondary"
          sf="message.fill"
          md="chat"
          onPress={() => {
            const digits = supportPhone.replace(/\D/g, "");
            const wa = digits.length === 10 ? `91${digits}` : digits;
            void Linking.openURL(
              `https://wa.me/${wa}?text=${encodeURIComponent(
                "Hi GymKhata Support, I have a privacy or security question."
              )}`
            );
          }}
        />
      ) : null}
    </ScrollView>
  );
}

function PolicyBlock({ title, body }: { title: string; body: string }) {
  return (
    <SurfaceCard style={{ gap: spacing.xs }}>
      <ThemedText variant="headline">{title}</ThemedText>
      <ThemedText variant="subhead" muted>
        {body}
      </ThemedText>
    </SurfaceCard>
  );
}
