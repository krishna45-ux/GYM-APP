import "react-native-url-polyfill/auto";
import "expo-sqlite/localStorage/install";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { AppState } from "react-native";

const CHUNK_SIZE = 1800;
const SECURE_OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function sanitizeKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._-]/g, "_");
}

/**
 * Chunked SecureStore adapter for Supabase auth sessions (iOS Keychain / Android Keystore).
 * Splits sessions larger than 1,800 bytes across chunks and migrates/removes any legacy
 * plaintext localStorage copy on first read.
 */
const secureSessionStorage = {
  async getItem(rawKey: string): Promise<string | null> {
    if (process.env.EXPO_OS === "web") {
      return globalThis.localStorage?.getItem(rawKey) ?? null;
    }
    const key = sanitizeKey(rawKey);
    try {
      const countRaw = await SecureStore.getItemAsync(`${key}.__chunks`);
      if (countRaw) {
        const count = Number(countRaw);
        if (Number.isInteger(count) && count > 0) {
          const parts: string[] = [];
          for (let i = 0; i < count; i++) {
            const part = await SecureStore.getItemAsync(`${key}.__c${i}`);
            if (part === null) return null;
            parts.push(part);
          }
          return parts.join("");
        }
      }
      const single = await SecureStore.getItemAsync(key);
      if (single !== null) return single;

      // One-time migration from legacy SQLite localStorage to encrypted SecureStore.
      const legacy = globalThis.localStorage?.getItem(rawKey) ?? null;
      if (legacy) {
        await secureSessionStorage.setItem(rawKey, legacy);
        globalThis.localStorage?.removeItem(rawKey);
        return legacy;
      }
      return null;
    } catch {
      return null;
    }
  },

  async setItem(rawKey: string, value: string): Promise<void> {
    if (process.env.EXPO_OS === "web") {
      globalThis.localStorage?.setItem(rawKey, value);
      return;
    }
    const key = sanitizeKey(rawKey);
    const prevCount = Number(
      (await SecureStore.getItemAsync(`${key}.__chunks`).catch(() => null)) ?? 0
    );
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) {
      chunks.push(value.slice(i, i + CHUNK_SIZE));
    }
    if (chunks.length === 0) chunks.push("");

    await Promise.all(
      chunks.map((chunk, i) =>
        SecureStore.setItemAsync(`${key}.__c${i}`, chunk, SECURE_OPTS)
      )
    );
    await SecureStore.setItemAsync(
      `${key}.__chunks`,
      String(chunks.length),
      SECURE_OPTS
    );
    await SecureStore.deleteItemAsync(key).catch(() => {});
    for (let i = chunks.length; i < prevCount; i++) {
      await SecureStore.deleteItemAsync(`${key}.__c${i}`).catch(() => {});
    }
    globalThis.localStorage?.removeItem(rawKey);
  },

  async removeItem(rawKey: string): Promise<void> {
    if (process.env.EXPO_OS === "web") {
      globalThis.localStorage?.removeItem(rawKey);
      return;
    }
    const key = sanitizeKey(rawKey);
    const prevCount = Number(
      (await SecureStore.getItemAsync(`${key}.__chunks`).catch(() => null)) ?? 0
    );
    for (let i = 0; i < prevCount; i++) {
      await SecureStore.deleteItemAsync(`${key}.__c${i}`).catch(() => {});
    }
    await SecureStore.deleteItemAsync(`${key}.__chunks`).catch(() => {});
    await SecureStore.deleteItemAsync(key).catch(() => {});
    globalThis.localStorage?.removeItem(rawKey);
  },
};

const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? "").trim();
const supabasePublishableKey = (
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ""
).trim();

export const isSupabaseConfigured =
  supabaseUrl.startsWith("https://") &&
  !supabaseUrl.includes("YOUR_PROJECT_REF") &&
  !supabaseUrl.includes("placeholder.supabase.co") &&
  supabasePublishableKey.length > 16 &&
  !supabasePublishableKey.includes("placeholder");

const FALLBACK_URL = "https://placeholder.supabase.co";
const FALLBACK_KEY = "sb_publishable_placeholder";

export const supabase: SupabaseClient = createClient(
  supabaseUrl || FALLBACK_URL,
  supabasePublishableKey || FALLBACK_KEY,
  {
    auth: {
      storage: secureSessionStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);

if (isSupabaseConfigured) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      void supabase.auth.startAutoRefresh();
    } else {
      void supabase.auth.stopAutoRefresh();
    }
  });
}
