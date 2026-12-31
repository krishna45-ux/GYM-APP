import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { appStorage } from "./storage";

const PIN_KEY = "gymkhata_owner_pin";
const LOCK_ENABLED_KEY = "gymkhata_app_lock_enabled";
const FAILED_ATTEMPTS_KEY = "gymkhata_pin_failed_attempts";
const LOCKOUT_UNTIL_KEY = "gymkhata_pin_lockout_until";
const LEGACY_LOCK_KEY = "app_lock_enabled";

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

const SECURE_STORE_OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export async function getAppLockConfig(): Promise<{
  enabled: boolean;
  hasPin: boolean;
  biometricsAvailable: boolean;
}> {
  const [secureEnabled, pin] = await Promise.all([
    SecureStore.getItemAsync(LOCK_ENABLED_KEY).catch(() => null),
    SecureStore.getItemAsync(PIN_KEY).catch(() => null),
  ]);
  const legacyEnabled = appStorage.get<boolean>(LEGACY_LOCK_KEY, false);
  const enabled = secureEnabled === "1" || (secureEnabled === null && legacyEnabled);
  if (secureEnabled === null && legacyEnabled && pin) {
    await SecureStore.setItemAsync(LOCK_ENABLED_KEY, "1", SECURE_STORE_OPTS).catch(
      () => {}
    );
    appStorage.remove(LEGACY_LOCK_KEY);
  }

  const hasHardware = await LocalAuthentication.hasHardwareAsync().catch(
    () => false
  );
  const enrolled = hasHardware
    ? await LocalAuthentication.isEnrolledAsync().catch(() => false)
    : false;

  return {
    enabled: enabled && Boolean(pin),
    hasPin: Boolean(pin),
    biometricsAvailable: hasHardware && enrolled,
  };
}

export async function saveOwnerPin(pin: string): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(PIN_KEY, pin, SECURE_STORE_OPTS),
    SecureStore.setItemAsync(LOCK_ENABLED_KEY, "1", SECURE_STORE_OPTS),
    SecureStore.deleteItemAsync(FAILED_ATTEMPTS_KEY).catch(() => {}),
    SecureStore.deleteItemAsync(LOCKOUT_UNTIL_KEY).catch(() => {}),
  ]);
  appStorage.remove(LEGACY_LOCK_KEY);
}

export async function getRemainingLockoutSeconds(): Promise<number> {
  const untilRaw = await SecureStore.getItemAsync(LOCKOUT_UNTIL_KEY).catch(
    () => null
  );
  const until = Number(untilRaw ?? 0);
  if (!Number.isFinite(until) || until <= Date.now()) return 0;
  return Math.ceil((until - Date.now()) / 1000);
}

export async function verifyOwnerPin(pin: string): Promise<{
  ok: boolean;
  lockedOutSeconds: number;
}> {
  const remaining = await getRemainingLockoutSeconds();
  if (remaining > 0) {
    return { ok: false, lockedOutSeconds: remaining };
  }

  const stored = await SecureStore.getItemAsync(PIN_KEY).catch(() => null);
  if (stored && stored === pin) {
    await Promise.all([
      SecureStore.deleteItemAsync(FAILED_ATTEMPTS_KEY).catch(() => {}),
      SecureStore.deleteItemAsync(LOCKOUT_UNTIL_KEY).catch(() => {}),
    ]);
    return { ok: true, lockedOutSeconds: 0 };
  }

  const attemptsRaw = await SecureStore.getItemAsync(FAILED_ATTEMPTS_KEY).catch(
    () => null
  );
  const nextAttempts = (Number(attemptsRaw ?? 0) || 0) + 1;
  if (nextAttempts >= MAX_ATTEMPTS) {
    await Promise.all([
      SecureStore.setItemAsync(FAILED_ATTEMPTS_KEY, "0", SECURE_STORE_OPTS).catch(
        () => {}
      ),
      SecureStore.setItemAsync(
        LOCKOUT_UNTIL_KEY,
        String(Date.now() + LOCKOUT_MS),
        SECURE_STORE_OPTS
      ).catch(() => {}),
    ]);
    return { ok: false, lockedOutSeconds: Math.ceil(LOCKOUT_MS / 1000) };
  }

  await SecureStore.setItemAsync(
    FAILED_ATTEMPTS_KEY,
    String(nextAttempts),
    SECURE_STORE_OPTS
  ).catch(() => {});
  return { ok: false, lockedOutSeconds: 0 };
}

export async function disableAppLock(): Promise<void> {
  appStorage.remove(LEGACY_LOCK_KEY);
  await Promise.all([
    SecureStore.deleteItemAsync(LOCK_ENABLED_KEY).catch(() => {}),
    SecureStore.deleteItemAsync(PIN_KEY).catch(() => {}),
    SecureStore.deleteItemAsync(FAILED_ATTEMPTS_KEY).catch(() => {}),
    SecureStore.deleteItemAsync(LOCKOUT_UNTIL_KEY).catch(() => {}),
  ]);
}

export async function promptBiometricUnlock(): Promise<boolean> {
  try {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock GymKhata",
      fallbackLabel: "Use PIN",
      disableDeviceFallback: false,
    });
    if (res.success) {
      await Promise.all([
        SecureStore.deleteItemAsync(FAILED_ATTEMPTS_KEY).catch(() => {}),
        SecureStore.deleteItemAsync(LOCKOUT_UNTIL_KEY).catch(() => {}),
      ]);
    }
    return res.success;
  } catch {
    return false;
  }
}
