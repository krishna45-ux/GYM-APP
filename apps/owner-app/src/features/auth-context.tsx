import type {
  Gym,
  GymSubscription,
  SubscriptionPlanCode,
} from "@gymkhata/shared";
import type { Session } from "@supabase/supabase-js";
import * as Notifications from "expo-notifications";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { disableAppLock } from "@/lib/app-lock";
import { clearAllCachedSnapshots, queryClient } from "@/lib/query-client";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export interface GymOwnerProfile {
  id: string;
  role: "gym_owner" | "super_admin";
  gym_id: string | null;
  full_name: string;
  phone: string | null;
  email: string | null;
}

export interface GymSubscriptionInfo extends GymSubscription {
  plan_code: SubscriptionPlanCode;
  plan_name: string;
  raw_status: string;
  can_write: boolean;
}

export interface GymContextPayload {
  profile: GymOwnerProfile | null;
  gym: Gym | null;
  active_member_count: number;
  subscription: GymSubscriptionInfo | null;
}

interface AuthContextValue {
  hydrated: boolean;
  session: Session | null;
  gymContext: GymContextPayload | null;
  contextLoading: boolean;
  contextError: string | null;
  refreshGymContext: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function clearOwnerLocalState() {
  queryClient.clear();
  clearAllCachedSnapshots();
  await disableAppLock();
  if (process.env.EXPO_OS !== "web") {
    await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [gymContext, setGymContext] = useState<GymContextPayload | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const hadSessionRef = useRef(false);

  const loadContext = useCallback(async (activeSession: Session | null) => {
    if (!activeSession || !isSupabaseConfigured) {
      setGymContext(null);
      setContextError(null);
      return;
    }
    setContextLoading(true);
    setContextError(null);
    try {
      const { data, error } = await supabase.rpc("get_my_gym_context");
      if (error) throw error;
      setGymContext(data as GymContextPayload);
    } catch (err) {
      setContextError(
        err instanceof Error ? err.message : "Failed to load gym profile"
      );
    } finally {
      setContextLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setHydrated(true);
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        hadSessionRef.current = Boolean(data.session);
        setSession(data.session);
        await loadContext(data.session);
      })
      .finally(() => {
        if (mounted) setHydrated(true);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const wasSignedIn = hadSessionRef.current;
      hadSessionRef.current = Boolean(nextSession);
      setSession(nextSession);
      if (event === "SIGNED_OUT" || (wasSignedIn && !nextSession)) {
        void clearOwnerLocalState();
      }
      void loadContext(nextSession);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadContext]);

  const refreshGymContext = useCallback(async () => {
    await loadContext(session);
  }, [loadContext, session]);

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured) {
      await supabase.auth.signOut().catch(() => {});
    }
    hadSessionRef.current = false;
    await clearOwnerLocalState();
    setSession(null);
    setGymContext(null);
    setContextError(null);
  }, []);

  return (
    <AuthContext
      value={{
        hydrated,
        session,
        gymContext,
        contextLoading,
        contextError,
        refreshGymContext,
        signOut,
      }}
    >
      {children}
    </AuthContext>
  );
}

export function useAuth() {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
