import { useState } from "react";
import { Alert, Image, Linking, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { deleteMyOwnerAccount } from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { spacing, useAppPalette } from "@/theme";

export function ApprovalPendingScreen() {
  const palette = useAppPalette();
  const { gymContext, contextLoading, refreshGymContext, signOut } = useAuth();
  const [deleting, setDeleting] = useState(false);
  const gym = gymContext?.gym;
  const profile = gymContext?.profile;
  const status = gym?.account_status ?? "pending_approval";

  const isRejected = status === "rejected";
  const isSuspended = status === "suspended";

  const supportPhone = (process.env.EXPO_PUBLIC_SUPPORT_PHONE ?? "").trim();
  const hasSupportPhone = supportPhone.replace(/\D/g, "").length >= 10;

  const handleMessageAdmin = () => {
    const clean = supportPhone.replace(/\D/g, "");
    const waNumber = clean.length === 10 ? `91${clean}` : clean;
    const msg = `Hi GymKhata Admin, I registered my gym "${gym?.name ?? ""}" (${gym?.phone ?? profile?.phone ?? ""}). Please review my account.`;
    void Linking.openURL(
      `https://wa.me/${waNumber}?text=${encodeURIComponent(msg)}`
    );
  };

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          padding: spacing.xl,
          gap: spacing.lg,
        }}
      >
        <View style={{ alignItems: "center" }}>
          <Image
            source={require("../../../assets/images/icon.png")}
            style={{ width: 64, height: 64, borderRadius: 16 }}
            accessibilityLabel="GymKhata logo"
          />
        </View>
      <SurfaceCard
        style={{
          gap: spacing.md,
          borderColor:
            isRejected || isSuspended
              ? palette.redBorder
              : palette.yellowBorder,
          backgroundColor:
            isRejected || isSuspended ? palette.redBg : palette.yellowBg,
        }}
      >
        <StatusBadge
          label={
            isRejected
              ? "Application Declined"
              : isSuspended
                ? "Account Suspended"
                : "Pending Approval"
          }
          tone={isRejected || isSuspended ? "red" : "yellow"}
        />

        <ThemedText
          variant="title"
          style={{
            color:
              isRejected || isSuspended ? palette.redText : palette.yellowText,
          }}
        >
          {isRejected
            ? "Registration Declined"
            : isSuspended
              ? "Gym Account Suspended"
              : "Waiting for Approval"}
        </ThemedText>

        <ThemedText
          variant="subhead"
          style={{
            color:
              isRejected || isSuspended ? palette.redText : palette.yellowText,
          }}
        >
          {isRejected
            ? "Your gym registration was not approved. Message support on WhatsApp if you believe this was a mistake."
            : isSuspended
              ? "Your gym account has been temporarily suspended by the administrator. Please reach out to support."
              : "Your gym details are saved safely. Once the platform administrator approves your gym, your 30-day free trial activates immediately."}
        </ThemedText>
      </SurfaceCard>

      {!isRejected && !isSuspended ? (
        <SurfaceCard style={{ gap: spacing.md }}>
          <ThemedText variant="headline">Onboarding Progress</ThemedText>
          <ProgressStep label="Gym account & profile submitted" done />
          <ProgressStep label="Admin review & verification" active />
          <ProgressStep label="30-day free trial activated" />
        </SurfaceCard>
      ) : null}

      {gym ? (
        <SurfaceCard style={{ gap: spacing.xs + 2 }}>
          <ThemedText variant="headline">{gym.name}</ThemedText>
          <ThemedText variant="subhead" muted>
            Owner: {profile?.full_name ?? "—"}
          </ThemedText>
          <ThemedText variant="subhead" muted selectable>
            Mobile: {gym.phone ?? profile?.phone ?? "—"}
          </ThemedText>
          {gym.city ? (
            <ThemedText variant="caption" muted>
              City: {gym.city}
            </ThemedText>
          ) : null}
        </SurfaceCard>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <AppButton
          title="Check Approval Status"
          size="lg"
          loading={contextLoading}
          sf="arrow.clockwise"
          md="refresh"
          onPress={() => void refreshGymContext()}
        />
        {hasSupportPhone ? (
          <AppButton
            title="Message Support on WhatsApp"
            variant="secondary"
            sf="message.fill"
            md="chat"
            onPress={handleMessageAdmin}
          />
        ) : null}
        <AppButton
          title="Sign Out"
          variant="ghost"
          onPress={() => void signOut()}
        />
        <AppButton
          title="Delete Account"
          variant="ghost"
          loading={deleting}
          onPress={() => {
            Alert.alert(
              "Delete Account?",
              "This permanently removes your pending registration and login.",
              [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Delete",
                  style: "destructive",
                  onPress: async () => {
                    setDeleting(true);
                    try {
                      await deleteMyOwnerAccount(gym?.id ?? null);
                      await signOut();
                    } catch (err) {
                      Alert.alert(
                        "Error",
                        err instanceof Error
                          ? err.message
                          : "Could not delete account."
                      );
                    } finally {
                      setDeleting(false);
                    }
                  },
                },
              ]
            );
          }}
        />
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ProgressStep({
  label,
  done = false,
  active = false,
}: {
  label: string;
  done?: boolean;
  active?: boolean;
}) {
  const palette = useAppPalette();
  const dotColor = done
    ? palette.greenSolid
    : active
      ? palette.yellowSolid
      : palette.border;

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
      <View
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: dotColor,
        }}
      />
      <ThemedText
        variant="subhead"
        style={{
          fontWeight: active || done ? "600" : "400",
          color: done || active ? palette.text : palette.textMuted,
        }}
      >
        {label}
      </ThemedText>
    </View>
  );
}
