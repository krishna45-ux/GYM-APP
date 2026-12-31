import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Image, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { ThemedText } from "@/components/ui/themed-text";
import {
  getAppLockConfig,
  promptBiometricUnlock,
  verifyOwnerPin,
} from "@/lib/app-lock";
import { spacing, useAppPalette } from "@/theme";

export function AppLockGate({ children }: { children: ReactNode }) {
  const palette = useAppPalette();
  const [checked, setChecked] = useState(false);
  const [locked, setLocked] = useState(false);
  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const lockEnabledRef = useRef(false);
  const biometricInFlightRef = useRef(false);

  const tryBiometric = useCallback(async () => {
    if (biometricInFlightRef.current) return;
    biometricInFlightRef.current = true;
    try {
      const ok = await promptBiometricUnlock();
      if (ok) {
        setLocked(false);
        setPinInput("");
        setError(null);
      }
    } finally {
      biometricInFlightRef.current = false;
    }
  }, []);

  const checkLock = useCallback(async () => {
    const cfg = await getAppLockConfig();
    lockEnabledRef.current = cfg.enabled && cfg.hasPin;
    setBiometricsAvailable(cfg.biometricsAvailable);
    if (cfg.enabled && cfg.hasPin) {
      setLocked(true);
      setChecked(true);
      if (cfg.biometricsAvailable) {
        await tryBiometric();
      }
    } else {
      setLocked(false);
      setChecked(true);
    }
  }, [tryBiometric]);

  useEffect(() => {
    void checkLock();
    const sub = AppState.addEventListener("change", (next) => {
      if (biometricInFlightRef.current) return;
      if (next === "inactive" || next === "background") {
        // Lock synchronously using cached ref so app-switcher snapshots never show member data.
        if (lockEnabledRef.current) {
          setLocked(true);
        }
      } else if (next === "active") {
        void checkLock();
      }
    });
    return () => sub.remove();
  }, [checkLock]);

  // Block sensitive children until initial lock state is resolved.
  if (!checked) {
    return (
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        style={{ flex: 1, backgroundColor: palette.background }}
      />
    );
  }

  if (!locked) return <>{children}</>;

  const handlePinUnlock = async () => {
    const res = await verifyOwnerPin(pinInput.trim());
    if (res.ok) {
      setLocked(false);
      setPinInput("");
      setError(null);
    } else if (res.lockedOutSeconds > 0) {
      setError(
        `Too many incorrect attempts. Try again in ${res.lockedOutSeconds}s.`
      );
    } else {
      setError("Incorrect PIN. Please try again.");
    }
  };

  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      style={{
        flex: 1,
        backgroundColor: palette.background,
        justifyContent: "center",
        padding: spacing.xl,
      }}
    >
      <SurfaceCard style={{ gap: spacing.lg }}>
        <View style={{ alignItems: "center", gap: spacing.sm }}>
          <Image
            source={require("../../assets/images/icon.png")}
            style={{ width: 56, height: 56, borderRadius: 14 }}
            accessibilityLabel="GymKhata logo"
          />
          <View style={{ gap: spacing.xs, alignItems: "center" }}>
            <ThemedText variant="title">GymKhata Locked</ThemedText>
            <ThemedText variant="subhead" muted style={{ textAlign: "center" }}>
              Verify your identity to access gym business and payment records.
            </ThemedText>
          </View>
        </View>

        <FormField
          label="Owner PIN"
          value={pinInput}
          onChangeText={(t) => {
            setPinInput(t.replace(/\D/g, "").slice(0, 6));
            setError(null);
          }}
          keyboardType="number-pad"
          secureToggle
          maxLength={6}
          placeholder="Enter PIN"
          error={error}
        />

        <View style={{ gap: spacing.sm }}>
          <AppButton title="Unlock with PIN" onPress={() => void handlePinUnlock()} />
          {biometricsAvailable ? (
            <AppButton
              title="Use Biometrics / Face ID"
              variant="secondary"
              onPress={() => void tryBiometric()}
            />
          ) : null}
        </View>
      </SurfaceCard>
    </SafeAreaView>
  );
}
