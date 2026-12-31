import {
  isSafeDownloadUrl,
  type AppUpdateEvaluation,
} from "@gymkhata/shared";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Alert,
  AppState,
  Image,
  Linking,
  Modal,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { ThemedText } from "@/components/ui/themed-text";
import {
  fetchAndEvaluateAppUpdate,
  getCachedUpdateEvaluation,
  getInstalledBuildInfo,
  isSoftUpdateSnoozed,
  snoozeSoftUpdate,
  type InstalledBuildInfo,
} from "@/lib/app-version";
import { radius, spacing, useAppPalette } from "@/theme";

const APP_KEY = "owner_app" as const;

interface AppUpdateContextValue {
  buildInfo: InstalledBuildInfo;
  evaluation: AppUpdateEvaluation;
  checking: boolean;
  lastError: string | null;
  checkForUpdates: (opts?: { userInitiated?: boolean }) => Promise<void>;
  openDownload: () => Promise<void>;
}

const AppUpdateContext = createContext<AppUpdateContextValue | null>(null);

export function useAppUpdate(): AppUpdateContextValue {
  const ctx = use(AppUpdateContext);
  if (!ctx) {
    throw new Error("useAppUpdate must be used inside AppUpdateGate");
  }
  return ctx;
}

export function AppUpdateGate({ children }: { children: ReactNode }) {
  const palette = useAppPalette();
  const buildInfo = useMemo(() => getInstalledBuildInfo(), []);

  const [evaluation, setEvaluation] = useState<AppUpdateEvaluation>(() =>
    getCachedUpdateEvaluation(APP_KEY)
  );
  const [checking, setChecking] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [softModalVisible, setSoftModalVisible] = useState(() => {
    const initial = getCachedUpdateEvaluation(APP_KEY);
    return (
      initial.status === "soft_update" &&
      initial.config !== null &&
      !isSoftUpdateSnoozed(APP_KEY, initial.config.latest_version_code)
    );
  });

  const inFlightRef = useRef(false);

  const checkForUpdates = useCallback(
    async (opts?: { userInitiated?: boolean }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setChecking(true);
      try {
        const result = await fetchAndEvaluateAppUpdate(APP_KEY);
        setEvaluation(result.evaluation);
        setLastError(result.error);

        const cfg = result.evaluation.config;
        if (result.evaluation.status === "force_update") {
          setSoftModalVisible(false);
        } else if (result.evaluation.status === "soft_update" && cfg) {
          if (
            opts?.userInitiated ||
            !isSoftUpdateSnoozed(APP_KEY, cfg.latest_version_code)
          ) {
            setSoftModalVisible(true);
          }
        } else {
          setSoftModalVisible(false);
          if (opts?.userInitiated) {
            if (result.error) {
              Alert.alert("Update Check Failed", result.error);
            } else {
              Alert.alert(
                "Up to Date",
                `GymKhata v${buildInfo.versionName} (Build ${buildInfo.versionCode}) is already the latest version.`
              );
            }
          }
        }
      } finally {
        inFlightRef.current = false;
        setChecking(false);
      }
    },
    [buildInfo.versionCode, buildInfo.versionName]
  );

  useEffect(() => {
    void checkForUpdates();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") {
        void checkForUpdates();
      }
    });
    return () => sub.remove();
  }, [checkForUpdates]);

  const openDownload = useCallback(async () => {
    const url = evaluation.config?.apk_download_url?.trim();
    if (!isSafeDownloadUrl(url) || !url) {
      Alert.alert(
        "Download Link Missing",
        "Ask support for the latest GymKhata APK link."
      );
      return;
    }
    try {
      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        Alert.alert("Cannot Open Link", `Copy and open manually:\n${url}`);
        return;
      }
      await Linking.openURL(url);
    } catch {
      Alert.alert("Could Not Open Browser", `Download URL:\n${url}`);
    }
  }, [evaluation.config?.apk_download_url]);

  const handleDismissSoft = useCallback(() => {
    if (evaluation.config) {
      snoozeSoftUpdate(APP_KEY, evaluation.config.latest_version_code);
    }
    setSoftModalVisible(false);
  }, [evaluation.config]);

  const ctxValue = useMemo<AppUpdateContextValue>(
    () => ({
      buildInfo,
      evaluation,
      checking,
      lastError,
      checkForUpdates,
      openDownload,
    }),
    [buildInfo, evaluation, checking, lastError, checkForUpdates, openDownload]
  );

  const cfg = evaluation.config;

  // Hard gate: never render app content or allow dismissal until APK is updated.
  if (evaluation.status === "force_update" && cfg) {
    return (
      <AppUpdateContext value={ctxValue}>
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
              <StatusBadge label="Required App Update" tone="red" />
              <ThemedText variant="title" style={{ textAlign: "center" }}>
                {cfg.update_title}
              </ThemedText>
              <ThemedText
                variant="subhead"
                muted
                style={{ textAlign: "center" }}
              >
                {cfg.update_message}
              </ThemedText>
            </View>

            <View
              style={{
                backgroundColor: palette.surfaceSecondary,
                borderRadius: radius.md,
                padding: spacing.md,
                gap: spacing.xs,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <ThemedText variant="caption" muted>
                  Installed APK
                </ThemedText>
                <ThemedText variant="caption" style={{ fontWeight: "700" }}>
                  v{buildInfo.versionName} (Build {buildInfo.versionCode})
                </ThemedText>
              </View>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <ThemedText variant="caption" muted>
                  Latest Available
                </ThemedText>
                <ThemedText
                  variant="caption"
                  style={{ fontWeight: "700", color: palette.greenText }}
                >
                  v{cfg.latest_version_name} (Build {cfg.latest_version_code})
                </ThemedText>
              </View>
            </View>

            <View style={{ gap: spacing.sm }}>
              <AppButton
                title="Download New APK"
                sf="square.and.arrow.down"
                md="download"
                onPress={() => void openDownload()}
              />
              <AppButton
                title="Re-check After Installing"
                variant="secondary"
                sf="arrow.clockwise"
                md="refresh"
                loading={checking}
                onPress={() => void checkForUpdates({ userInitiated: true })}
              />
            </View>
          </SurfaceCard>
        </SafeAreaView>
      </AppUpdateContext>
    );
  }

  return (
    <AppUpdateContext value={ctxValue}>
      {children}
      <Modal
        visible={softModalVisible && evaluation.status === "soft_update" && Boolean(cfg)}
        transparent
        animationType="fade"
        onRequestClose={handleDismissSoft}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(20, 14, 10, 0.56)",
            justifyContent: "center",
            padding: spacing.xl,
          }}
        >
          <SurfaceCard style={{ gap: spacing.md }}>
            <View style={{ gap: spacing.xs }}>
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: spacing.sm,
                }}
              >
                <StatusBadge label="New APK Ready" tone="info" />
                {cfg ? (
                  <ThemedText variant="caption" muted tabularNums>
                    v{buildInfo.versionName} → v{cfg.latest_version_name}
                  </ThemedText>
                ) : null}
              </View>
              <ThemedText variant="title">
                {cfg?.update_title ?? "Update Available"}
              </ThemedText>
              <ThemedText variant="subhead" muted>
                {cfg?.update_message}
              </ThemedText>
            </View>

            <View style={{ gap: spacing.sm }}>
              <AppButton
                title="Download Update APK"
                sf="square.and.arrow.down"
                md="download"
                onPress={() => void openDownload()}
              />
              <AppButton
                title="Later"
                variant="ghost"
                onPress={handleDismissSoft}
              />
            </View>
          </SurfaceCard>
        </View>
      </Modal>
    </AppUpdateContext>
  );
}
