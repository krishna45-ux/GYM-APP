import {
  APP_CONFIG,
  formatPhoneFromAuthEmail,
  gymOnboardingSchema,
} from "@gymkhata/shared";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { ErrorBanner } from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { onboardGymOwner } from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { spacing, useAppPalette } from "@/theme";

export function OnboardingScreen() {
  const palette = useAppPalette();
  const { session, refreshGymContext, signOut } = useAuth();

  const [gymName, setGymName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState(
    session?.user.phone ||
      formatPhoneFromAuthEmail(session?.user.email) ||
      ""
  );
  const [city, setCity] = useState("");
  const [defaultFee, setDefaultFee] = useState(
    String(APP_CONFIG.defaultMonthlyFee)
  );
  const [defaultDurationDays, setDefaultDurationDays] = useState(
    String(APP_CONFIG.defaultDurationDays)
  );
  const [defaultAdmissionFee, setDefaultAdmissionFee] = useState("0");
  const [memberIdPrefix, setMemberIdPrefix] = useState<string>(
    APP_CONFIG.defaultMemberPrefix
  );

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    const parsed = gymOnboardingSchema.safeParse({
      gymName,
      ownerName,
      phone,
      city,
      defaultFee,
      defaultDurationDays,
      defaultAdmissionFee,
      memberIdPrefix,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your entries.");
      return;
    }

    setLoading(true);
    try {
      await onboardGymOwner(parsed.data);
      await refreshGymContext();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete setup");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: spacing.lg,
          gap: spacing.lg,
          paddingBottom: spacing.xxl,
        }}
      >
        <View style={{ gap: spacing.xs }}>
          <ThemedText variant="largeTitle">Set Up Your Gym</ThemedText>
          <ThemedText variant="subhead" muted>
            Submit your gym profile for Super Admin approval. Your 30-day free trial (up to 100 active members) starts once approved.
          </ThemedText>
        </View>

        {error ? <ErrorBanner message={error} /> : null}

        <SurfaceCard style={{ gap: spacing.md }}>
          <FormField
            label="Gym Name"
            required
            placeholder="e.g. Iron Core Fitness"
            value={gymName}
            onChangeText={setGymName}
          />
          <FormField
            label="Owner Full Name"
            required
            placeholder="e.g. Rajesh Kumar"
            value={ownerName}
            onChangeText={setOwnerName}
          />
          <FormField
            label="Gym Contact Mobile"
            required
            placeholder="9876543210"
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />
          <FormField
            label="City"
            placeholder="e.g. Pune"
            value={city}
            onChangeText={setCity}
          />
        </SurfaceCard>

        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Membership Defaults</ThemedText>
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <FormField
                label="Monthly Fee (₹)"
                required
                keyboardType="numeric"
                value={defaultFee}
                onChangeText={setDefaultFee}
              />
            </View>
            <View style={{ flex: 1 }}>
              <FormField
                label="Default Days"
                required
                keyboardType="number-pad"
                value={defaultDurationDays}
                onChangeText={setDefaultDurationDays}
              />
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <FormField
                label="Admission Fee (₹)"
                keyboardType="numeric"
                value={defaultAdmissionFee}
                onChangeText={setDefaultAdmissionFee}
              />
            </View>
            <View style={{ flex: 1 }}>
              <FormField
                label="Member ID Prefix"
                placeholder="M"
                autoCapitalize="characters"
                maxLength={6}
                value={memberIdPrefix}
                onChangeText={setMemberIdPrefix}
                helper={`First ID: ${memberIdPrefix || "M"}-0001`}
              />
            </View>
          </View>
        </SurfaceCard>

        <AppButton
          title="Submit for Approval"
          size="lg"
          loading={loading}
          onPress={handleSubmit}
        />

        <AppButton
          title="Sign Out"
          variant="ghost"
          size="sm"
          onPress={() => void signOut()}
        />
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
