import { phoneToSyntheticAuthEmail } from "@gymkhata/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Image, KeyboardAvoidingView, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ErrorBanner } from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { radius, spacing, useAppPalette } from "@/theme";

type AuthMode = "phone" | "email";

function friendlyAuthError(message: string, isPhoneMode: boolean): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return isPhoneMode
      ? "Incorrect mobile number or password."
      : "Incorrect email or password.";
  }
  if (lower.includes("user already registered")) {
    return isPhoneMode
      ? "This mobile number is already registered. Switch to Sign In."
      : "This email is already registered. Switch to Sign In.";
  }
  if (lower.includes("email not confirmed")) {
    return "Account confirmation pending. Contact support or disable 'Confirm email' in Supabase Auth settings.";
  }
  return message;
}

export function SignInScreen() {
  const palette = useAppPalette();
  const [mode, setMode] = useState<AuthMode>("phone");
  const [isSignUp, setIsSignUp] = useState(false);

  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handlePhoneAuth = async () => {
    setError(null);
    setInfo(null);

    if (!isSupabaseConfigured) {
      setError(
        "App backend is not configured. Check apps/owner-app/.env and restart Expo."
      );
      return;
    }

    let syntheticEmail: string;
    try {
      syntheticEmail = phoneToSyntheticAuthEmail(phone);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Enter a valid 10-digit mobile number."
      );
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    try {
      if (isSignUp) {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: syntheticEmail,
          password,
        });
        if (signUpErr) throw signUpErr;
        if (!data.session) {
          setInfo(
            "Account created, awaiting confirmation. Turn OFF 'Confirm email' under Supabase → Authentication → Providers → Email."
          );
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: syntheticEmail,
          password,
        });
        if (signInErr) throw signInErr;
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Authentication failed";
      setError(friendlyAuthError(raw, true));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async () => {
    setError(null);
    setInfo(null);
    if (!isSupabaseConfigured) {
      setError(
        "App backend is not configured. Check apps/owner-app/.env and restart Expo."
      );
      return;
    }
    if (!email.trim() || password.length < 6) {
      setError("Enter a valid email and a password of at least 6 characters.");
      return;
    }
    setLoading(true);
    try {
      if (isSignUp) {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (signUpErr) throw signUpErr;
        if (!data.session) {
          setInfo("Check your email inbox to confirm your account, then sign in.");
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInErr) throw signInErr;
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Authentication failed";
      setError(friendlyAuthError(raw, false));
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
            flexGrow: 1,
            justifyContent: "center",
            padding: spacing.xl,
            gap: spacing.lg,
          }}
        >
          <SurfaceCard
            variant="hero"
            style={{
              gap: spacing.sm,
              alignItems: "center",
              paddingVertical: spacing.xxl,
            }}
          >
            <Image
              source={require("../../../assets/images/icon.png")}
              style={{
                width: 72,
                height: 72,
                borderRadius: radius.lg,
                borderColor: palette.goldAccent,
                borderWidth: 1.5,
              }}
              accessibilityLabel="GymKhata logo"
            />
          <ThemedText
            variant="caption"
            style={{
              color: palette.goldAccent,
              fontWeight: "700",
              letterSpacing: 1.6,
            }}
          >
            DIGITAL GYM LEDGER
          </ThemedText>
          <ThemedText
            variant="largeTitle"
            style={{ color: palette.heroText, fontSize: 32, lineHeight: 38 }}
          >
            GymKhata
          </ThemedText>
          <ThemedText
            variant="subhead"
            style={{ color: palette.heroMuted, textAlign: "center", maxWidth: 280 }}
          >
            Members, 30-day cycles, fees & udhaar — organized in one calm register.
          </ThemedText>
        </SurfaceCard>

        {!isSupabaseConfigured ? (
          <SurfaceCard
            style={{
              backgroundColor: palette.redBg,
              borderColor: palette.redBorder,
              gap: spacing.xs,
            }}
          >
            <StatusBadge label="Backend Not Configured" tone="red" />
            <ThemedText variant="subhead" style={{ color: palette.redText }}>
              Check apps/owner-app/.env for valid Supabase keys and restart Expo.
            </ThemedText>
          </SurfaceCard>
        ) : null}

        <SurfaceCard style={{ gap: spacing.lg }}>
          <View style={{ gap: 2 }}>
            <ThemedText variant="title">
              {isSignUp ? "Create Gym Account" : "Welcome Back"}
            </ThemedText>
            <ThemedText variant="subhead" muted>
              {isSignUp
                ? "Register your gym to submit for quick activation."
                : "Sign in to open your gym register."}
            </ThemedText>
          </View>

          <SegmentedControl
            value={mode}
            onChange={(tab) => {
              setMode(tab);
              setError(null);
              setInfo(null);
            }}
            options={[
              { key: "phone", label: "Mobile Number" },
              { key: "email", label: "Email Address" },
            ]}
          />

          {error ? <ErrorBanner message={error} /> : null}
          {info ? (
            <SurfaceCard
              variant="memo"
              style={{ padding: spacing.md }}
            >
              <ThemedText
                variant="subhead"
                style={{ color: palette.yellowText }}
                selectable
              >
                {info}
              </ThemedText>
            </SurfaceCard>
          ) : null}

          <View style={{ gap: spacing.md }}>
            {mode === "phone" ? (
              <FormField
                label="Mobile Number"
                required
                placeholder="9876543210"
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />
            ) : (
              <FormField
                label="Email Address"
                required
                placeholder="owner@mygym.in"
                autoCapitalize="none"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
            )}

            <FormField
              label="Password"
              required
              placeholder="Minimum 6 characters"
              secureToggle
              value={password}
              onChangeText={setPassword}
            />

            <AppButton
              title={isSignUp ? "Create Gym Account" : "Sign In"}
              size="lg"
              loading={loading}
              disabled={!isSupabaseConfigured}
              sf="arrow.right.circle.fill"
              md="login"
              onPress={() =>
                void (mode === "phone" ? handlePhoneAuth() : handleEmailAuth())
              }
            />

            {isSignUp ? (
              <ThemedText variant="caption" muted style={{ textAlign: "center" }}>
                New gym accounts are reviewed by the administrator before the 30-day free trial begins.
              </ThemedText>
            ) : null}

            <AppButton
              title={
                isSignUp
                  ? "Already registered? Sign In"
                  : "New gym owner? Create Account"
              }
              variant="ghost"
              size="sm"
              onPress={() => {
                setIsSignUp((v) => !v);
                setError(null);
                setInfo(null);
              }}
            />
            <AppButton
              title="Privacy Policy & Terms"
              variant="ghost"
              size="sm"
              onPress={() => router.push("/privacy")}
            />
          </View>
        </SurfaceCard>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
