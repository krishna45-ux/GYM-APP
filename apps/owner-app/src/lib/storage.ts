import "expo-sqlite/localStorage/install";

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();

export const appStorage = {
  get<T>(key: string, fallback: T): T {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set<T>(key: string, value: T): void {
    try {
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
      listeners.get(key)?.forEach((fn) => fn());
    } catch {
      // Ignore quota / transient storage errors gracefully
    }
  },
  remove(key: string): void {
    try {
      globalThis.localStorage?.removeItem(key);
      listeners.get(key)?.forEach((fn) => fn());
    } catch {
      // Ignore
    }
  },
  subscribe(key: string, listener: Listener): () => void {
    if (!listeners.has(key)) listeners.set(key, new Set());
    listeners.get(key)!.add(listener);
    return () => {
      listeners.get(key)?.delete(listener);
    };
  },
};
