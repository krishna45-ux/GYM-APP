import {
  evaluateAppUpdate,
  type AppReleaseConfig,
  type AppReleaseKey,
  type AppUpdateEvaluation,
} from "@gymkhata/shared";
import Constants from "expo-constants";
import { appStorage } from "./storage";
import { isSupabaseConfigured, supabase } from "./supabase";

const RELEASE_CACHE_PREFIX = "app_release_config_v1:";
const SNOOZE_PREFIX = "app_release_snooze_v1:";
const FETCH_TIMEOUT_MS = 6000;
const SOFT_UPDATE_SNOOZE_MS = 12 * 60 * 60 * 1000;

export interface InstalledBuildInfo {
  versionName: string;
  versionCode: number;
}

export function getInstalledBuildInfo(): InstalledBuildInfo {
  const androidCode = Constants.platform?.android?.versionCode;
  const configAndroidCode = Constants.expoConfig?.android?.versionCode;
  const iosBuild = Number(Constants.platform?.ios?.buildNumber);

  const versionCode =
    typeof androidCode === "number" && Number.isFinite(androidCode) && androidCode >= 1
      ? Math.trunc(androidCode)
      : typeof configAndroidCode === "number" &&
          Number.isFinite(configAndroidCode) &&
          configAndroidCode >= 1
        ? Math.trunc(configAndroidCode)
        : Number.isFinite(iosBuild) && iosBuild >= 1
          ? Math.trunc(iosBuild)
          : 1;

  const versionName = Constants.expoConfig?.version?.trim() || "0.1.0";
  return { versionName, versionCode };
}

export function getCachedReleaseConfig(
  appKey: AppReleaseKey
): AppReleaseConfig | null {
  return appStorage.get<AppReleaseConfig | null>(
    `${RELEASE_CACHE_PREFIX}${appKey}`,
    null
  );
}

export function getCachedUpdateEvaluation(
  appKey: AppReleaseKey
): AppUpdateEvaluation {
  const { versionCode } = getInstalledBuildInfo();
  return evaluateAppUpdate(versionCode, getCachedReleaseConfig(appKey));
}

export function isSoftUpdateSnoozed(
  appKey: AppReleaseKey,
  latestVersionCode: number
): boolean {
  const snooze = appStorage.get<{
    versionCode: number;
    dismissedAt: number;
  } | null>(`${SNOOZE_PREFIX}${appKey}`, null);
  if (!snooze || snooze.versionCode !== latestVersionCode) return false;
  return Date.now() - snooze.dismissedAt < SOFT_UPDATE_SNOOZE_MS;
}

export function snoozeSoftUpdate(
  appKey: AppReleaseKey,
  latestVersionCode: number
): void {
  appStorage.set(`${SNOOZE_PREFIX}${appKey}`, {
    versionCode: latestVersionCode,
    dismissedAt: Date.now(),
  });
}

export async function fetchAndEvaluateAppUpdate(
  appKey: AppReleaseKey
): Promise<{
  evaluation: AppUpdateEvaluation;
  fromCache: boolean;
  error: string | null;
}> {
  const { versionCode } = getInstalledBuildInfo();
  const cached = getCachedReleaseConfig(appKey);

  if (!isSupabaseConfigured || !supabase) {
    return {
      evaluation: evaluateAppUpdate(versionCode, cached),
      fromCache: true,
      error: null,
    };
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const queryPromise = supabase
      .from("app_release_config")
      .select(
        "app_key, latest_version_code, latest_version_name, min_supported_version_code, force_update, apk_download_url, update_title, update_message, updated_by, updated_at"
      )
      .eq("app_key", appKey)
      .maybeSingle();

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(
        () => reject(new Error("Update check timed out")),
        FETCH_TIMEOUT_MS
      );
    });

    const { data, error } = await Promise.race([queryPromise, timeoutPromise]);
    if (error) {
      return {
        evaluation: evaluateAppUpdate(versionCode, cached),
        fromCache: true,
        error: error.message,
      };
    }

    const config = (data as AppReleaseConfig | null) ?? null;
    if (config) {
      appStorage.set(`${RELEASE_CACHE_PREFIX}${appKey}`, config);
    }

    return {
      evaluation: evaluateAppUpdate(versionCode, config),
      fromCache: false,
      error: null,
    };
  } catch (err) {
    return {
      evaluation: evaluateAppUpdate(versionCode, cached),
      fromCache: true,
      error: err instanceof Error ? err.message : "Could not check for updates",
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}
