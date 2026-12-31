import {
  isSafeDownloadUrl,
  type AppUpdateEvaluation,
} from "@gymkhata/shared";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert, AppState, Linking, Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminText,
} from "@/components/ui";
import { checkSelfAppUpdate, getAdminBuildInfo } from "@/features/release-api";
import { useAdminPalette } from "@/theme/palette";

export function AdminUpdateGate({ children }: { children: ReactNode }) {
  const p = useAdminPalette();
  const buildInfo = useMemo(() => getAdminBuildInfo(), []);
  const [evaluation, setEvaluation] = useState<AppUpdateEvaluation>(() => ({
    status: "up_to_date",
    installedVersionCode: buildInfo.versionCode,
    hasDownloadUrl: false,
    config: null,
  }));
  const [checking, setChecking] = useState(false);
  const [dismissedVersion, setDismissedVersion] = useState<number | null>(null);

  const runCheck = useCallback(async () => {
    setChecking(true);
    try {
      const next = await checkSelfAppUpdate("super_admin_app");
      setEvaluation(next);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runCheck();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void runCheck();
      }
    });
    return () => sub.remove();
  }, [runCheck]);

  const openDownload = useCallback(async () => {
    const url = evaluation.config?.apk_download_url?.trim();
    if (!url || !isSafeDownloadUrl(url)) {
      Alert.alert("Missing URL", "Configure an APK link in Supabase first.");
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Cannot Open Link", `Download URL:\n${url}`);
    }
  }, [evaluation.config?.apk_download_url]);

  const cfg = evaluation.config;

  if (evaluation.status === "force_update" && cfg) {
    return (
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        style={{
          flex: 1,
          backgroundColor: p.bg,
          justifyContent: "center",
          padding: 24,
        }}
      >
        <AdminCard style={{ gap: 16 }}>
          <View style={{ gap: 8, alignItems: "flex-start" }}>
            <AdminBadge label="Required Admin Update" tone="red" dot />
            <AdminText variant="title">{cfg.update_title}</AdminText>
            <AdminText variant="subhead" muted>
              {cfg.update_message}
            </AdminText>
          </View>
          <View
            style={{
              backgroundColor: p.surfaceAlt,
              borderRadius: 12,
              padding: 12,
              gap: 6,
            }}
          >
            <AdminText variant="caption" muted tabular>
              Installed: v{buildInfo.versionName} (Build {buildInfo.versionCode})
            </AdminText>
            <AdminText variant="caption" tabular style={{ fontWeight: "700" }}>
              Latest: v{cfg.latest_version_name} (Build {cfg.latest_version_code})
            </AdminText>
          </View>
          <AdminButton
            title="Download Admin APK"
            onPress={() => void openDownload()}
          />
          <AdminButton
            title="Re-check Update"
            variant="secondary"
            loading={checking}
            onPress={() => void runCheck()}
          />
        </AdminCard>
      </SafeAreaView>
    );
  }

  const showSoft =
    evaluation.status === "soft_update" &&
    cfg !== null &&
    dismissedVersion !== cfg.latest_version_code;

  return (
    <>
      {children}
      <Modal
        visible={showSoft}
        transparent
        animationType="fade"
        onRequestClose={() =>
          setDismissedVersion(cfg?.latest_version_code ?? null)
        }
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.55)",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <AdminCard style={{ gap: 14 }}>
            <View style={{ gap: 6 }}>
              <AdminBadge label="Admin APK Update Ready" tone="blue" />
              <AdminText variant="title">
                {cfg?.update_title ?? "Update Available"}
              </AdminText>
              <AdminText variant="subhead" muted>
                {cfg?.update_message}
              </AdminText>
            </View>
            <AdminButton
              title="Download Admin APK"
              onPress={() => void openDownload()}
            />
            <AdminButton
              title="Later"
              variant="ghost"
              onPress={() =>
                setDismissedVersion(cfg?.latest_version_code ?? null)
              }
            />
          </AdminCard>
        </View>
      </Modal>
    </>
  );
}
