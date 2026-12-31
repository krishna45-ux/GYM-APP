import NetInfo from "@react-native-community/netinfo";
import { onlineManager, QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { appStorage } from "./storage";

const CACHE_INDEX_KEY = "cache:__index__";
let listenerInitialized = false;

export function initNetworkListener() {
  if (listenerInitialized) return;
  listenerInitialized = true;
  onlineManager.setEventListener((setOnline) => {
    return NetInfo.addEventListener((state) => {
      setOnline(Boolean(state.isConnected));
    });
  });
}

export function useNetworkStatus(): boolean {
  const [isOnline, setIsOnline] = useState(true);
  useEffect(() => {
    return NetInfo.addEventListener((state) => {
      setIsOnline(state.isConnected ?? true);
    });
  }, []);
  return isOnline;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2,
      gcTime: 1000 * 60 * 60 * 24,
      retry: 2,
    },
  },
});

/**
 * Persists lightweight offline read snapshots so gym owners in low-signal basements
 * can always view their member list and balances immediately.
 */
export function cacheReadSnapshot<T>(key: string, data: T): void {
  const storageKey = `cache:${key}`;
  appStorage.set(storageKey, { savedAt: Date.now(), data });
  const existing = appStorage.get<string[]>(CACHE_INDEX_KEY, []);
  if (!existing.includes(storageKey)) {
    appStorage.set(CACHE_INDEX_KEY, [...existing, storageKey]);
  }
}

export function readCachedSnapshot<T>(key: string): T | undefined {
  const entry = appStorage.get<{ savedAt: number; data: T } | null>(
    `cache:${key}`,
    null
  );
  return entry?.data;
}

/**
 * Clears all persisted offline gym snapshots (called on sign-out to prevent
 * cross-tenant data remnants on shared phones).
 */
export function clearAllCachedSnapshots(): void {
  const keys = appStorage.get<string[]>(CACHE_INDEX_KEY, []);
  for (const key of keys) {
    appStorage.remove(key);
  }
  appStorage.remove(CACHE_INDEX_KEY);
}
