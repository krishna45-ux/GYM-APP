import { phoneToSyntheticAuthEmail } from "@gymkhata/shared";
import { useState } from "react";
import { Image, KeyboardAvoidingView, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminInput,
  AdminText,
} from "@/components/ui";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useAdminPalette } from "@/theme/palette";

type AdminAuthMode = "phone" | "email";

export function AdminSignInScreen({
  blockedRoleMessage,
  onSignOut,
}: {
  blockedRoleMessage?: string | null;
  onSignOut?: () => void;
}) {
  const p = useAdminPalette();
  const [authMode, setAuthMode] = useState<AdminAuthMode>("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setError(null);
    if (!isSupabaseConfigured) {
      setError(
        "Supabase environment variables are missing. Check apps/super-admin-app/.env and restart Expo."
      );
      return;
    }

    let loginEmail = email.trim();
    if (authMode === "phone") {
      try {
        loginEmail = phoneToSyntheticAuthEmail(phone);
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "Enter a valid 10-digit mobile number."
        );
        return;
      }
    }

    if (!loginEmail || password.length < 6) {
      setError("Enter valid credentials and password (minimum 6 characters).");
      return;
    }

    setLoading(true);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password,
      });
      if (err) throw err;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Sign in failed";
      if (msg.toLowerCase().includes("invalid login credentials")) {
        setError(
          authMode === "phone"
            ? "Incorrect admin mobile number or password."
            : "Incorrect admin email or password."
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: p.bg }}
    >
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            padding: 20,
            gap: 18,
          }}
        >
          <AdminCard variant="hero" style={{ gap: 12, paddingVertical: 24 }}>
            <Image
              source={require("../../assets/images/icon.png")}
              style={{
                width: 64,
                height: 64,
                borderRadius: 16,
                borderColor: "rgba(129, 140, 248, 0.45)",
                borderWidth: 1.5,
              }}
              accessibilityLabel="GymKhata Admin logo"
            />
          <View style={{ gap: 4 }}>
            <AdminText
              variant="caption"
              style={{
                color: p.heroAccent,
                fontWeight: "700",
                letterSpacing: 1.2,
              }}
            >
              PLATFORM CONSOLE
            </AdminText>
            <AdminText variant="hero" style={{ color: p.heroText }}>
              GymKhata Admin
            </AdminText>
            <AdminText variant="subhead" style={{ color: p.heroMuted }}>
              Approve new gyms, manage SaaS subscriptions, and monitor platform health.
            </AdminText>
          </View>
        </AdminCard>

        {!isSupabaseConfigured ? (
          <AdminCard
            style={{
              backgroundColor: p.redBg,
              borderColor: p.redBorder,
              gap: 6,
            }}
          >
            <AdminBadge label="CONFIGURATION REQUIRED" tone="red" />
            <AdminText variant="subhead" style={{ color: p.redText }}>
              Supabase URL or publishable key is not configured in apps/super-admin-app/.env.
            </AdminText>
          </AdminCard>
        ) : null}

        {blockedRoleMessage ? (
          <AdminCard
            style={{
              backgroundColor: p.redBg,
              borderColor: p.redBorder,
              gap: 12,
            }}
          >
            <AdminBadge label="ACCESS RESTRICTED" tone="red" />
            <AdminText variant="subhead" style={{ color: p.redText }}>
              {blockedRoleMessage}
            </AdminText>
            {onSignOut ? (
              <AdminButton
                title="Sign Out"
                variant="destructive"
                onPress={onSignOut}
              />
            ) : null}
          </AdminCard>
        ) : (
          <AdminCard style={{ gap: 16 }}>
            <View
              style={{
                flexDirection: "row",
                backgroundColor: p.surfaceAlt,
                borderRadius: 11,
                padding: 3,
                gap: 3,
              }}
            >
              {(
                [
                  { key: "phone", label: "Mobile Number" },
                  { key: "email", label: "Email Address" },
                ] as const
              ).map((tab) => {
                const active = authMode === tab.key;
                return (
                  <Pressable
                    key={tab.key}
                    onPress={() => {
                      setAuthMode(tab.key);
                      setError(null);
                    }}
                    style={{
                      flex: 1,
                      paddingVertical: 9,
                      borderRadius: 8,
                      backgroundColor: active ? p.surface : "transparent",
                      alignItems: "center",
                      boxShadow: active
                        ? "0 1px 2px rgba(15, 23, 42, 0.08)"
                        : undefined,
                    }}
                  >
                    <AdminText
                      variant="subhead"
                      style={{
                        fontWeight: active ? "700" : "500",
                        color: active ? p.text : p.muted,
                      }}
                    >
                      {tab.label}
                    </AdminText>
                  </Pressable>
                );
              })}
            </View>

            {error ? (
              <View
                style={{
                  backgroundColor: p.redBg,
                  borderColor: p.redBorder,
                  borderWidth: 1,
                  borderRadius: 10,
                  padding: 10,
                }}
              >
                <AdminText variant="subhead" style={{ color: p.redText }} selectable>
                  {error}
                </AdminText>
              </View>
            ) : null}

            <View style={{ gap: 12 }}>
              {authMode === "phone" ? (
                <AdminInput
                  label="Admin Mobile Number"
                  keyboardType="phone-pad"
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="9876543210"
                />
              ) : (
                <AdminInput
                  label="Admin Email"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={email}
                  onChangeText={setEmail}
                  placeholder="admin@gymkhata.app"
                />
              )}

              <AdminInput
                label="Password"
                secureToggle
                value={password}
                onChangeText={setPassword}
                placeholder="Enter your password"
              />
            </View>

            <AdminButton
              title="Sign In to Console"
              size="lg"
              loading={loading}
              disabled={!isSupabaseConfigured}
              sf="arrow.right.circle.fill"
              md="login"
              onPress={() => void handleSignIn()}
            />

            <AdminText variant="caption" muted style={{ textAlign: "center" }}>
              Restricted to authorized Platform Super Admins only.
            </AdminText>
          </AdminCard>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
