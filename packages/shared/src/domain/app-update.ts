import type {
  AppReleaseConfig,
  AppUpdateEvaluation,
} from "../types/domain";

/**
 * Only permit http/https release links so an invalid scheme cannot trigger
 * arbitrary deep links when the user taps "Download APK".
 */
export function isSafeDownloadUrl(url: string | null | undefined): boolean {
  const trimmed = url?.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Evaluates whether the installed APK build is up to date, has an optional
 * (soft) update available, or must be force-updated before continuing.
 *
 * Fails open to `up_to_date` when no release config exists or no valid
 * download URL is configured, avoiding permanent lockouts on typos or offline starts.
 */
export function evaluateAppUpdate(
  installedVersionCode: number,
  config: AppReleaseConfig | null | undefined
): AppUpdateEvaluation {
  const installed = Math.max(1, Math.trunc(Number(installedVersionCode) || 1));
  if (!config) {
    return {
      status: "up_to_date",
      installedVersionCode: installed,
      hasDownloadUrl: false,
      config: null,
    };
  }

  const hasDownloadUrl = isSafeDownloadUrl(config.apk_download_url);
  if (!hasDownloadUrl) {
    return {
      status: "up_to_date",
      installedVersionCode: installed,
      hasDownloadUrl: false,
      config,
    };
  }

  const latestCode = Math.max(1, Math.trunc(Number(config.latest_version_code) || 1));
  const minCode = Math.max(
    1,
    Math.trunc(Number(config.min_supported_version_code) || 1)
  );

  if (installed < minCode || (config.force_update && installed < latestCode)) {
    return {
      status: "force_update",
      installedVersionCode: installed,
      hasDownloadUrl: true,
      config,
    };
  }

  if (installed < latestCode) {
    return {
      status: "soft_update",
      installedVersionCode: installed,
      hasDownloadUrl: true,
      config,
    };
  }

  return {
    status: "up_to_date",
    installedVersionCode: installed,
    hasDownloadUrl: true,
    config,
  };
}
