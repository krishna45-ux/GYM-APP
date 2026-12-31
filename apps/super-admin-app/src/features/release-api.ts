import {
  evaluateAppUpdate,
  isSafeDownloadUrl,
  type AppReleaseConfig,
  type AppReleaseKey,
  type AppUpdateEvaluation,
} from "@gymkhata/shared";
import Constants from "expo-constants";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export interface AdminBuildInfo {
  versionName: string;
  versionCode: number;
}

export function getAdminBuildInfo(): AdminBuildInfo {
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

function getClient() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      "Supabase is not configured. Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to apps/super-admin-app/.env."
    );
  }
  return supabase;
}

export async function fetchAppReleaseConfigs(): Promise<AppReleaseConfig[]> {
  const client = getClient();
  const { data, error } = await client
    .from("app_release_config")
    .select(
      "app_key, latest_version_code, latest_version_name, min_supported_version_code, force_update, apk_download_url, update_title, update_message, updated_by, updated_at"
    )
    .order("app_key", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as AppReleaseConfig[];
}

export async function checkSelfAppUpdate(
  appKey: AppReleaseKey = "super_admin_app"
): Promise<AppUpdateEvaluation> {
  const { versionCode } = getAdminBuildInfo();
  if (!isSupabaseConfigured || !supabase) {
    return evaluateAppUpdate(versionCode, null);
  }

  const { data, error } = await supabase
    .from("app_release_config")
    .select(
      "app_key, latest_version_code, latest_version_name, min_supported_version_code, force_update, apk_download_url, update_title, update_message, updated_by, updated_at"
    )
    .eq("app_key", appKey)
    .maybeSingle();

  if (error) {
    return evaluateAppUpdate(versionCode, null);
  }
  return evaluateAppUpdate(versionCode, (data as AppReleaseConfig | null) ?? null);
}

export interface UpsertAppReleaseInput {
  appKey: AppReleaseKey;
  latestVersionCode: number;
  latestVersionName: string;
  minSupportedVersionCode: number;
  forceUpdate: boolean;
  apkDownloadUrl: string | null;
  updateTitle: string;
  updateMessage: string;
}

export async function upsertAppReleaseConfig(
  input: UpsertAppReleaseInput
): Promise<AppReleaseConfig> {
  const client = getClient();

  const trimmedUrl = input.apkDownloadUrl?.trim() || null;
  if (trimmedUrl && !isSafeDownloadUrl(trimmedUrl)) {
    throw new Error("APK download URL must start with https:// or http://");
  }
  if (input.minSupportedVersionCode > input.latestVersionCode) {
    throw new Error(
      "Min supported version code cannot be greater than latest version code."
    );
  }
  if (input.forceUpdate && !trimmedUrl) {
    throw new Error(
      "Please paste a valid APK download link before enabling Force Update."
    );
  }

  const { data, error } = await client.rpc("admin_upsert_app_release", {
    p_app_key: input.appKey,
    p_latest_version_code: input.latestVersionCode,
    p_latest_version_name: input.latestVersionName.trim(),
    p_min_supported_version_code: input.minSupportedVersionCode,
    p_force_update: input.forceUpdate,
    p_apk_download_url: trimmedUrl,
    p_update_title: input.updateTitle.trim(),
    p_update_message: input.updateMessage.trim(),
  });

  if (error) {
    throw new Error(error.message);
  }
  return data as AppReleaseConfig;
}
