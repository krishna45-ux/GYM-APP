import {
  isSafeDownloadUrl,
  type AppReleaseConfig,
  type AppReleaseKey,
} from "@gymkhata/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  View,
} from "react-native";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminInput,
  AdminSectionHeader,
  AdminText,
} from "@/components/ui";
import {
  fetchAppReleaseConfigs,
  getAdminBuildInfo,
  upsertAppReleaseConfig,
} from "@/features/release-api";
import { useAdminPalette } from "@/theme/palette";

const APP_TABS: { key: AppReleaseKey; label: string; subtitle: string }[] = [
  {
    key: "owner_app",
    label: "Gym Owner App",
    subtitle: "com.gymkhata.owner",
  },
  {
    key: "super_admin_app",
    label: "Super Admin App",
    subtitle: "com.gymkhata.superadmin",
  },
];

export function AppUpdatesScreen() {
  const p = useAdminPalette();
  const queryClient = useQueryClient();
  const adminBuild = useMemo(() => getAdminBuildInfo(), []);

  const releasesQuery = useQuery({
    queryKey: ["admin-app-releases"],
    queryFn: fetchAppReleaseConfigs,
  });

  const [selectedApp, setSelectedApp] = useState<AppReleaseKey>("owner_app");
  const [latestCode, setLatestCode] = useState("1");
  const [latestName, setLatestName] = useState("0.1.0");
  const [minCode, setMinCode] = useState("1");
  const [forceUpdate, setForceUpdate] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [title, setTitle] = useState("New Update Available");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  const currentServerConfig: AppReleaseConfig | undefined = useMemo(
    () => releasesQuery.data?.find((item) => item.app_key === selectedApp),
    [releasesQuery.data, selectedApp]
  );

  useEffect(() => {
    if (!currentServerConfig) return;
    setLatestCode(String(currentServerConfig.latest_version_code));
    setLatestName(currentServerConfig.latest_version_name);
    setMinCode(String(currentServerConfig.min_supported_version_code));
    setForceUpdate(Boolean(currentServerConfig.force_update));
    setDownloadUrl(currentServerConfig.apk_download_url ?? "");
    setTitle(currentServerConfig.update_title);
    setMessage(currentServerConfig.update_message);
  }, [currentServerConfig]);

  const parsedLatest = Math.max(1, Math.trunc(Number(latestCode) || 1));
  const parsedMin = Math.max(1, Math.trunc(Number(minCode) || 1));

  const applyPreset = (mode: "soft" | "force") => {
    if (mode === "soft") {
      setForceUpdate(false);
      setMinCode("1");
    } else {
      setForceUpdate(true);
      setMinCode(String(parsedLatest));
    }
  };

  const handleTestLink = async () => {
    const trimmed = downloadUrl.trim();
    if (!isSafeDownloadUrl(trimmed)) {
      Alert.alert("Invalid URL", "Enter a valid https:// or http:// APK URL first.");
      return;
    }
    try {
      await Linking.openURL(trimmed);
    } catch {
      Alert.alert("Cannot Open URL", trimmed);
    }
  };

  const handlePublish = async () => {
    if (!Number.isInteger(Number(latestCode)) || parsedLatest < 1) {
      Alert.alert("Invalid Version Code", "Latest Version Code must be a number >= 1.");
      return;
    }
    if (!Number.isInteger(Number(minCode)) || parsedMin < 1) {
      Alert.alert("Invalid Min Version", "Min Supported Version Code must be >= 1.");
      return;
    }
    if (parsedMin > parsedLatest) {
      Alert.alert(
        "Version Mismatch",
        "Min Supported Version Code cannot be greater than Latest Version Code."
      );
      return;
    }
    const trimmedName = latestName.trim();
    if (!trimmedName) {
      Alert.alert("Missing Version Name", "Enter version name like 0.2.0.");
      return;
    }
    const trimmedUrl = downloadUrl.trim();
    if (trimmedUrl && !isSafeDownloadUrl(trimmedUrl)) {
      Alert.alert("Invalid Download Link", "Link must start with https:// or http://");
      return;
    }
    if (forceUpdate && !trimmedUrl) {
      Alert.alert(
        "APK Link Required",
        "Paste the APK download link before enabling Force Update, otherwise users will have nowhere to download from."
      );
      return;
    }
    if (!title.trim() || !message.trim()) {
      Alert.alert("Missing Message", "Title and update message cannot be empty.");
      return;
    }

    setSaving(true);
    try {
      await upsertAppReleaseConfig({
        appKey: selectedApp,
        latestVersionCode: parsedLatest,
        latestVersionName: trimmedName,
        minSupportedVersionCode: parsedMin,
        forceUpdate,
        apkDownloadUrl: trimmedUrl || null,
        updateTitle: title.trim(),
        updateMessage: message.trim(),
      });
      await queryClient.invalidateQueries({ queryKey: ["admin-app-releases"] });
      Alert.alert(
        "Release Updated",
        forceUpdate || parsedMin > 1
          ? `Older builds of ${selectedApp === "owner_app" ? "Gym Owner App" : "Super Admin App"} will now be blocked until they install Build ${parsedLatest}.`
          : `Users below Build ${parsedLatest} will see an optional update popup.`
      );
    } catch (err) {
      Alert.alert(
        "Publish Failed",
        err instanceof Error ? err.message : "Could not save release config"
      );
    } finally {
      setSaving(false);
    }
  };

  if (releasesQuery.isLoading && !releasesQuery.data) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: p.bg,
          alignItems: "center",
          justifyContent: "center",
          gap: 10,
        }}
      >
        <ActivityIndicator color={p.accent} />
        <AdminText variant="subhead" muted>
          Loading APK release configuration…
        </AdminText>
      </View>
    );
  }

  if (releasesQuery.isError && !releasesQuery.data) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: p.bg,
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          gap: 12,
        }}
      >
        <AdminText variant="title">Could Not Load Releases</AdminText>
        <AdminText variant="subhead" muted style={{ textAlign: "center" }}>
          {releasesQuery.error instanceof Error
            ? releasesQuery.error.message
            : "Check Supabase migration 202612310005_app_releases.sql and network connection."}
        </AdminText>
        <AdminButton
          title="Retry"
          onPress={() => void releasesQuery.refetch()}
        />
      </View>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: p.bg }}
      contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
      refreshControl={
        <RefreshControl
          refreshing={releasesQuery.isRefetching}
          onRefresh={() => void releasesQuery.refetch()}
          tintColor={p.accent}
        />
      }
    >
      {/* Target App Switcher */}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {APP_TABS.map((tab) => {
          const active = selectedApp === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setSelectedApp(tab.key)}
              style={{
                flex: 1,
                backgroundColor: active ? p.accent : p.surface,
                borderRadius: 14,
                borderCurve: "continuous",
                padding: 12,
                gap: 2,
              }}
            >
              <AdminText
                variant="headline"
                style={{ color: active ? "#FFFFFF" : p.text }}
              >
                {tab.label}
              </AdminText>
              <AdminText
                variant="caption"
                style={{
                  color: active ? "rgba(255,255,255,0.8)" : p.muted,
                }}
              >
                {tab.subtitle}
              </AdminText>
            </Pressable>
          );
        })}
      </View>

      {/* Live Status Card */}
      <AdminCard style={{ gap: 10 }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <AdminText variant="headline">Live Server Rule</AdminText>
          <AdminBadge
            label={
              currentServerConfig?.force_update ||
              (currentServerConfig?.min_supported_version_code ?? 1) > 1
                ? "Force Gate Active"
                : "Optional Update"
            }
            tone={
              currentServerConfig?.force_update ||
              (currentServerConfig?.min_supported_version_code ?? 1) > 1
                ? "red"
                : "blue"
            }
            dot
          />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <AdminText variant="subhead" muted>
            Latest Published
          </AdminText>
          <AdminText variant="subhead" tabular style={{ fontWeight: "700" }}>
            v{currentServerConfig?.latest_version_name ?? "0.1.0"} (Build{" "}
            {currentServerConfig?.latest_version_code ?? 1})
          </AdminText>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <AdminText variant="subhead" muted>
            Min Allowed Build
          </AdminText>
          <AdminText variant="subhead" tabular style={{ fontWeight: "700" }}>
            Build {currentServerConfig?.min_supported_version_code ?? 1}
          </AdminText>
        </View>
      </AdminCard>

      {/* Release Configuration Form */}
      <AdminSectionHeader title="Configure Update & Force Lock" />
      <AdminCard style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <AdminButton
            title="Soft Notify"
            size="sm"
            variant={!forceUpdate && parsedMin <= 1 ? "primary" : "secondary"}
            style={{ flex: 1 }}
            onPress={() => applyPreset("soft")}
          />
          <AdminButton
            title="Force Lock Old APKs"
            size="sm"
            variant={forceUpdate ? "destructive" : "secondary"}
            style={{ flex: 1 }}
            onPress={() => applyPreset("force")}
          />
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <AdminInput
              label="Latest Version Code"
              keyboardType="number-pad"
              value={latestCode}
              onChangeText={(t) => setLatestCode(t.replace(/\D/g, ""))}
              placeholder="2"
            />
          </View>
          <View style={{ flex: 1 }}>
            <AdminInput
              label="Version Name"
              autoCapitalize="none"
              value={latestName}
              onChangeText={setLatestName}
              placeholder="0.2.0"
            />
          </View>
        </View>

        <AdminInput
          label="Min Supported Version Code"
          keyboardType="number-pad"
          value={minCode}
          onChangeText={(t) => setMinCode(t.replace(/\D/g, ""))}
          placeholder="1"
        />
        <AdminText variant="caption" muted>
          Any phone running an APK with android.versionCode smaller than{" "}
          {parsedMin} cannot open the app until updated.
        </AdminText>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingVertical: 6,
            gap: 12,
          }}
        >
          <View style={{ flex: 1 }}>
            <AdminText variant="headline">Force Update Toggle</AdminText>
            <AdminText variant="caption" muted>
              Block all users below Build {parsedLatest} without a "Later" button
            </AdminText>
          </View>
          <Switch
            value={forceUpdate}
            onValueChange={setForceUpdate}
            trackColor={{ true: p.redSolid }}
          />
        </View>

        <AdminInput
          label="APK Download URL (GitHub Release / Drive / Supabase)"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          value={downloadUrl}
          onChangeText={setDownloadUrl}
          placeholder="https://github.com/.../releases/download/v0.2.0/GymKhata-Owner.apk"
        />
        {downloadUrl.trim().length > 0 ? (
          <AdminButton
            title="Test Download Link in Browser"
            size="sm"
            variant="secondary"
            onPress={() => void handleTestLink()}
          />
        ) : null}

        <AdminInput
          label="Update Popup Title"
          value={title}
          onChangeText={setTitle}
          placeholder="GymKhata Owner Update Available"
        />

        <AdminInput
          label="Update Message"
          multiline
          numberOfLines={3}
          style={{ minHeight: 80, textAlignVertical: "top" }}
          value={message}
          onChangeText={setMessage}
          placeholder="What changed in this APK update..."
        />

        <AdminButton
          title="Publish Release Settings"
          loading={saving}
          onPress={() => void handlePublish()}
        />
      </AdminCard>

      {/* Free Checklist */}
      <AdminCard variant="subtle" style={{ gap: 6 }}>
        <AdminText variant="headline">How to Release an Update (₹0 Cost)</AdminText>
        <AdminText variant="caption" muted>
          1. Bump android.versionCode (+1) in app.json & android/app/build.gradle.{"\n"}
          2. Build APK using the SAME keystore so owners can install over the existing app without losing data.{"\n"}
          3. Upload APK to GitHub Releases (free, unlimited size), Google Drive, or Supabase Storage bucket "app-releases" (≤ 50 MB).{"\n"}
          4. Paste the direct link above and tap Publish. All open Owner apps see it immediately!
        </AdminText>
        <AdminText variant="caption" muted style={{ marginTop: 4 }} tabular>
          This Admin APK: v{adminBuild.versionName} (Build {adminBuild.versionCode})
        </AdminText>
      </AdminCard>
    </ScrollView>
  );
}
