import { describe, expect, it } from "vitest";
import type { AppReleaseConfig } from "../types/domain";
import { evaluateAppUpdate, isSafeDownloadUrl } from "./app-update";

const baseConfig: AppReleaseConfig = {
  app_key: "owner_app",
  latest_version_code: 3,
  latest_version_name: "0.3.0",
  min_supported_version_code: 1,
  force_update: false,
  apk_download_url: "https://github.com/example/gymkhata/releases/download/v0.3.0/app.apk",
  update_title: "Update Available",
  update_message: "Bug fixes and improvements.",
};

describe("isSafeDownloadUrl", () => {
  it("accepts http and https URLs and rejects other schemes", () => {
    expect(isSafeDownloadUrl("https://example.com/app.apk")).toBe(true);
    expect(isSafeDownloadUrl("http://192.168.1.2/app.apk")).toBe(true);
    expect(isSafeDownloadUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeDownloadUrl("file:///sdcard/app.apk")).toBe(false);
    expect(isSafeDownloadUrl("")).toBe(false);
    expect(isSafeDownloadUrl(null)).toBe(false);
  });
});

describe("evaluateAppUpdate", () => {
  it("returns up_to_date when config is missing or download URL is empty", () => {
    expect(evaluateAppUpdate(1, null).status).toBe("up_to_date");
    expect(
      evaluateAppUpdate(1, { ...baseConfig, force_update: true, apk_download_url: null }).status
    ).toBe("up_to_date");
  });

  it("returns soft_update when installed < latest and force_update is false", () => {
    const res = evaluateAppUpdate(2, baseConfig);
    expect(res.status).toBe("soft_update");
    expect(res.hasDownloadUrl).toBe(true);
  });

  it("returns force_update when force_update is true and installed < latest", () => {
    const res = evaluateAppUpdate(2, { ...baseConfig, force_update: true });
    expect(res.status).toBe("force_update");
  });

  it("returns force_update when installed < min_supported_version_code even if force_update is false", () => {
    const res = evaluateAppUpdate(1, {
      ...baseConfig,
      min_supported_version_code: 2,
      force_update: false,
    });
    expect(res.status).toBe("force_update");
  });

  it("returns up_to_date when installed matches or exceeds latest_version_code", () => {
    expect(evaluateAppUpdate(3, { ...baseConfig, force_update: true }).status).toBe(
      "up_to_date"
    );
    expect(evaluateAppUpdate(4, { ...baseConfig, force_update: true }).status).toBe(
      "up_to_date"
    );
  });
});
