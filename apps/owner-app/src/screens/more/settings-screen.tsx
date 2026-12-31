import { formatDateDisplay, formatINR } from "@gymkhata/shared";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, Switch, View } from "react-native";
import { useAppUpdate } from "@/components/app-update-gate";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { FormField } from "@/components/ui/input";
import { ErrorBanner } from "@/components/ui/state-view";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import { deleteMyOwnerAccount, updateGymSettings } from "@/features/api";
import { useAuth } from "@/features/auth-context";
import { useGymWorkspace, useInvalidateWorkspace } from "@/features/hooks";
import {
  disableAppLock,
  getAppLockConfig,
  saveOwnerPin,
} from "@/lib/app-lock";
import { pickAndCompressImage, uploadGymMediaImage } from "@/lib/media";
import {
  radius,
  spacing,
  useAppPalette,
  useThemePreference,
  type ThemePreference,
} from "@/theme";

export function SettingsScreen() {
  const palette = useAppPalette();
  const { preference, setPreference } = useThemePreference();
  const { gymContext, signOut } = useAuth();
  const { buildInfo, evaluation, checking, checkForUpdates, openDownload } =
    useAppUpdate();
  const { gym, kpis } = useGymWorkspace();
  const invalidate = useInvalidateWorkspace();

  const [name, setName] = useState(gym?.name ?? "");
  const [phone, setPhone] = useState(gym?.phone ?? "");
  const [address, setAddress] = useState(gym?.address ?? "");
  const [city, setCity] = useState(gym?.city ?? "");
  const [prefix, setPrefix] = useState(gym?.member_id_prefix ?? "M");
  const [defaultFee, setDefaultFee] = useState(String(gym?.default_fee ?? 1000));
  const [defaultDuration, setDefaultDuration] = useState(
    String(gym?.default_duration_days ?? 30)
  );
  const [defaultAdmission, setDefaultAdmission] = useState(
    String(gym?.default_admission_fee ?? 0)
  );
  const [dailyAlert, setDailyAlert] = useState(
    gym?.reminder_settings_json?.daily_summary_enabled ?? true
  );
  const [alertHour, setAlertHour] = useState(
    String(gym?.reminder_settings_json?.daily_summary_hour ?? 9)
  );

  const [lockEnabled, setLockEnabled] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getAppLockConfig().then((cfg) => setLockEnabled(cfg.enabled));
  }, []);

  if (!gym) return null;
  const sub = gymContext?.subscription;
  const canWrite = sub?.can_write ?? true;

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await updateGymSettings(gym.id, {
        name: name.trim(),
        phone: phone.trim() || null,
        address: address.trim() || null,
        city: city.trim() || null,
        member_id_prefix:
          prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") || "M",
        default_fee: Math.max(0, Number(defaultFee) || 1000),
        default_duration_days: Math.max(1, Math.trunc(Number(defaultDuration) || 30)),
        default_admission_fee: Math.max(0, Number(defaultAdmission) || 0),
        reminder_settings_json: {
          daily_summary_enabled: dailyAlert,
          daily_summary_hour: Math.min(23, Math.max(0, Math.trunc(Number(alertHour) || 9))),
          daily_summary_minute: 0,
          expiring_soon_days:
            gym.reminder_settings_json?.expiring_soon_days ?? 5,
        },
      });
      await invalidate();
      Alert.alert("Saved", "Gym settings updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadLogo = async () => {
    try {
      const uri = await pickAndCompressImage();
      if (!uri) return;
      setSaving(true);
      const path = await uploadGymMediaImage({
        gymId: gym.id,
        objectPath: "logo.jpg",
        localUri: uri,
      });
      await updateGymSettings(gym.id, { logo_url: path });
      await invalidate();
      Alert.alert("Logo Updated", "Gym logo saved.");
    } catch (err) {
      Alert.alert(
        "Upload Error",
        err instanceof Error ? err.message : "Could not upload logo"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleEnablePin = async () => {
    if (newPin.trim().length < 4) {
      Alert.alert("PIN Too Short", "Enter a 4 to 6 digit numeric PIN.");
      return;
    }
    await saveOwnerPin(newPin.trim());
    setLockEnabled(true);
    setNewPin("");
    Alert.alert("App Lock Enabled", "GymKhata will require PIN or Biometrics on reopen.");
  };

  const handleSignOut = () => {
    Alert.alert("Sign Out?", "You can sign back in anytime with your credentials.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: () => void signOut() },
    ]);
  };

  const handleDeleteAccount = () => {
    if (deleteConfirm.trim().toUpperCase() !== "DELETE") {
      Alert.alert("Confirm Deletion", "Type DELETE in the box to confirm permanent removal.");
      return;
    }
    Alert.alert(
      "Permanently Delete Account & Gym Data?",
      "This permanently erases your login, gym profile, members, payment records, and uploaded photos. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Permanently",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteMyOwnerAccount(gym.id);
              await signOut();
            } catch (err) {
              Alert.alert(
                "Deletion Failed",
                err instanceof Error ? err.message : "Could not delete account."
              );
            } finally {
              setDeleting(false);
            }
          },
        },
      ]
    );
  };

  const supportPhone = (process.env.EXPO_PUBLIC_SUPPORT_PHONE ?? "").trim();
  const hasSupportPhone = supportPhone.replace(/\D/g, "").length >= 10;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.lg,
        paddingBottom: spacing.xxl,
      }}
    >
      {error ? <ErrorBanner message={error} /> : null}

      {/* Subscription Card */}
      <SurfaceCard style={{ gap: spacing.sm }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <ThemedText variant="headline">Subscription Plan</ThemedText>
          <StatusBadge
            label={sub?.plan_name ?? "Trial"}
            tone={sub?.status === "read_only" ? "red" : "green"}
          />
        </View>
        <ThemedText variant="subhead" muted tabularNums>
          Status: {sub?.status ?? "trial"} • Active Members:{" "}
          {kpis?.totalActiveMembers ?? 0}
          {sub?.limits_json?.max_active_members
            ? ` / ${sub.limits_json.max_active_members}`
            : " (Unlimited)"}
        </ThemedText>
        {sub?.ends_at ? (
          <ThemedText variant="caption" muted>
            Valid till {formatDateDisplay(sub.ends_at)} (Grace till{" "}
            {formatDateDisplay(sub.grace_ends_at)})
          </ThemedText>
        ) : null}
        {hasSupportPhone ? (
          <AppButton
            title="Upgrade / Renew Plan (WhatsApp)"
            size="sm"
            variant="secondary"
            sf="message.fill"
            md="chat"
            onPress={() => {
              const digits = supportPhone.replace(/\D/g, "");
              const waNum = digits.length === 10 ? `91${digits}` : digits;
              void Linking.openURL(
                `https://wa.me/${waNum}?text=${encodeURIComponent(
                  `Hi GymKhata Support, I want to upgrade/renew the plan for ${gym.name}.`
                )}`
              );
            }}
          />
        ) : null}
      </SurfaceCard>

      {/* Appearance */}
      <SurfaceCard style={{ gap: spacing.md }}>
        <ThemedText variant="headline">Appearance</ThemedText>
        <View style={{ flexDirection: "row", gap: spacing.xs }}>
          {(["light", "dark", "system"] as const).map((pref: ThemePreference) => (
            <Pressable
              key={pref}
              onPress={() => setPreference(pref)}
              style={{
                flex: 1,
                backgroundColor:
                  preference === pref ? palette.tint : palette.surfaceSecondary,
                borderColor:
                  preference === pref ? palette.tint : palette.border,
                borderWidth: 1,
                borderRadius: radius.sm,
                paddingVertical: spacing.sm + 1,
                alignItems: "center",
              }}
            >
              <ThemedText
                variant="caption"
                style={{
                  color: preference === pref ? palette.onTint : palette.text,
                  fontWeight: "700",
                  textTransform: "capitalize",
                }}
              >
                {pref}
              </ThemedText>
            </Pressable>
          ))}
        </View>
      </SurfaceCard>

      {/* PIN / Biometric Lock */}
      <SurfaceCard style={{ gap: spacing.md }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <View style={{ flex: 1 }}>
            <ThemedText variant="headline">App Lock (PIN / Face ID)</ThemedText>
            <ThemedText variant="caption" muted>
              Protect revenue & udhaar records when sharing your phone.
            </ThemedText>
          </View>
          <StatusBadge
            label={lockEnabled ? "On" : "Off"}
            tone={lockEnabled ? "green" : "neutral"}
          />
        </View>
        {lockEnabled ? (
          <AppButton
            title="Disable App Lock"
            size="sm"
            variant="secondary"
            onPress={async () => {
              await disableAppLock();
              setLockEnabled(false);
            }}
          />
        ) : (
          <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "flex-end" }}>
            <View style={{ flex: 1 }}>
              <FormField
                label="Set 4–6 Digit PIN"
                keyboardType="number-pad"
                secureToggle
                maxLength={6}
                value={newPin}
                onChangeText={(t) => setNewPin(t.replace(/\D/g, ""))}
              />
            </View>
            <AppButton title="Enable" size="md" onPress={() => void handleEnablePin()} />
          </View>
        )}
      </SurfaceCard>

      {/* Gym Profile & Defaults */}
      <SurfaceCard style={{ gap: spacing.md }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <ThemedText variant="headline">Gym Profile & Defaults</ThemedText>
          {canWrite ? (
            <AppButton
              title="Upload Logo"
              size="sm"
              variant="secondary"
              onPress={() => void handleUploadLogo()}
            />
          ) : null}
        </View>

        <FormField label="Gym Name" value={name} onChangeText={setName} />
        <FormField label="Contact Phone" value={phone} onChangeText={setPhone} />
        <FormField label="Address" value={address} onChangeText={setAddress} />
        <FormField label="City" value={city} onChangeText={setCity} />

        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <FormField
              label="Member ID Prefix"
              maxLength={6}
              autoCapitalize="characters"
              value={prefix}
              onChangeText={setPrefix}
            />
          </View>
          <View style={{ flex: 1 }}>
            <FormField
              label={`Default Fee (${formatINR(Number(defaultFee) || 0)})`}
              keyboardType="numeric"
              value={defaultFee}
              onChangeText={setDefaultFee}
            />
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <FormField
              label="Default Days"
              keyboardType="number-pad"
              value={defaultDuration}
              onChangeText={setDefaultDuration}
            />
          </View>
          <View style={{ flex: 1 }}>
            <FormField
              label="Admission Fee (₹)"
              keyboardType="numeric"
              value={defaultAdmission}
              onChangeText={setDefaultAdmission}
            />
          </View>
        </View>

        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <View style={{ flex: 1 }}>
            <ThemedText variant="subhead" style={{ fontWeight: "600" }}>
              Daily Morning Summary Alert
            </ThemedText>
            <ThemedText variant="caption" muted>
              Local phone alert listing expiring & udhaar members.
            </ThemedText>
          </View>
          <Switch value={dailyAlert} onValueChange={setDailyAlert} />
        </View>

        {dailyAlert ? (
          <FormField
            label="Summary Hour (0–23)"
            keyboardType="number-pad"
            value={alertHour}
            onChangeText={setAlertHour}
          />
        ) : null}

        {canWrite ? (
          <AppButton
            title="Save Gym Settings"
            loading={saving}
            onPress={() => void handleSave()}
          />
        ) : null}
      </SurfaceCard>

      <AppButton
        title="Privacy Policy & Terms"
        variant="secondary"
        onPress={() => router.push("/privacy")}
      />

      <SurfaceCard style={{ gap: spacing.sm }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: spacing.sm,
          }}
        >
          <View style={{ flex: 1 }}>
            <ThemedText variant="headline">App Version & Updates</ThemedText>
            <ThemedText variant="caption" muted tabularNums>
              Installed: v{buildInfo.versionName} (Build {buildInfo.versionCode})
            </ThemedText>
          </View>
          <StatusBadge
            label={
              evaluation.status === "up_to_date"
                ? "Up to Date"
                : `v${evaluation.config?.latest_version_name ?? "New"} Ready`
            }
            tone={evaluation.status === "up_to_date" ? "green" : "info"}
          />
        </View>
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          {evaluation.status !== "up_to_date" ? (
            <AppButton
              title="Download APK"
              size="sm"
              sf="square.and.arrow.down"
              md="download"
              style={{ flex: 1 }}
              onPress={() => void openDownload()}
            />
          ) : null}
          <AppButton
            title="Check for Updates"
            size="sm"
            variant="secondary"
            sf="arrow.clockwise"
            md="refresh"
            loading={checking}
            style={{ flex: 1 }}
            onPress={() => void checkForUpdates({ userInitiated: true })}
          />
        </View>
      </SurfaceCard>

      <AppButton
        title="Sign Out"
        variant="secondary"
        sf="rectangle.portrait.and.arrow.right"
        md="logout"
        onPress={handleSignOut}
      />

      {/* Account Deletion (App Store / Play Store + DPDP) */}
      <SurfaceCard
        style={{
          gap: spacing.md,
          borderColor: palette.redBorder,
          backgroundColor: palette.redBg,
        }}
      >
        <View style={{ gap: 2 }}>
          <ThemedText variant="headline" style={{ color: palette.redText }}>
            Delete Account & Gym Data
          </ThemedText>
          <ThemedText variant="caption" style={{ color: palette.redText }}>
            Permanently erases your account, members, payment history, and uploaded photos. Export CSV/PDF first if you need a backup.
          </ThemedText>
        </View>
        <FormField
          label="Type DELETE to confirm"
          autoCapitalize="characters"
          placeholder="DELETE"
          value={deleteConfirm}
          onChangeText={setDeleteConfirm}
        />
        <AppButton
          title="Delete My Account Permanently"
          variant="destructive"
          loading={deleting}
          disabled={deleteConfirm.trim().toUpperCase() !== "DELETE"}
          onPress={handleDeleteAccount}
        />
      </SurfaceCard>

      <ThemedText variant="caption" muted style={{ textAlign: "center" }}>
        GymKhata v{buildInfo.versionName} (Build {buildInfo.versionCode}) • Digital Gym Register
      </ThemedText>
    </ScrollView>
  );
}
