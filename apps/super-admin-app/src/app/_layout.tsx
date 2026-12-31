import type { Session } from "@supabase/supabase-js";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, useColorScheme } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AdminButton, AdminCard, AdminText } from "@/components/ui";
import { fetchAdminContext } from "@/features/admin-api";
import { adminQueryClient } from "@/lib/query-client";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { AdminSignInScreen } from "@/screens/admin-sign-in-screen";
import { useAdminPalette } from "@/theme/palette";

SplashScreen.preventAutoHideAsync();

export default function AdminRootLayout() {
  const scheme = useColorScheme();
  const p = useAdminPalette();
  const [hydrated, setHydrated] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<"super_admin" | "gym_owner" | null>(null);
  const [checkingRole, setCheckingRole] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);

  const checkProfile = useCallback(async (active: Session | null) => {
    if (!active || !isSupabaseConfigured) {
      setRole(null);
      setRoleError(null);
      return;
    }
    setCheckingRole(true);
    setRoleError(null);
    try {
      const ctx = await fetchAdminContext();
      setRole(ctx.profile?.role ?? "gym_owner");
    } catch (err) {
      setRole(null);
      setRoleError(
        err instanceof Error
          ? err.message
          : "Could not verify admin privileges. Check your connection."
      );
    } finally {
      setCheckingRole(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setHydrated(true);
      void SplashScreen.hideAsync();
      return;
    }
    let mounted = true;
    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        await checkProfile(data.session);
      })
      .finally(() => {
        if (mounted) {
          setHydrated(true);
          void SplashScreen.hideAsync();
        }
      });

    const { data: sub } = supabase.auth.onAuthStateChange((ev, next) => {
      if (ev === "SIGNED_OUT" || !next) {
        adminQueryClient.clear();
      }
      setSession(next);
      void checkProfile(next);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [checkProfile]);

  const navTheme =
    scheme === "dark"
      ? {
          ...DarkTheme,
          colors: {
            ...DarkTheme.colors,
            primary: p.accent,
            background: p.bg,
            card: p.surface,
            text: p.text,
            border: p.border,
            notification: p.accent,
          },
        }
      : {
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            primary: p.accent,
            background: p.bg,
            card: p.surface,
            text: p.text,
            border: p.border,
            notification: p.accent,
          },
        };

  if (!hydrated || checkingRole) {
    return (
      <SafeAreaProvider>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <SafeAreaView
          edges={["top", "bottom", "left", "right"]}
          style={{
            flex: 1,
            backgroundColor: p.bg,
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
        >
          <ActivityIndicator size="large" color={p.accent} />
          <AdminText variant="subhead" muted>
            {checkingRole ? "Verifying admin access..." : "Opening Admin Console..."}
          </AdminText>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider value={navTheme}>
        <StatusBar style={scheme === "dark" ? "light" : "dark"} />
        <QueryClientProvider client={adminQueryClient}>
          {!session ? (
            <AdminSignInScreen />
          ) : roleError ? (
            <SafeAreaView
              edges={["top", "bottom", "left", "right"]}
              style={{
                flex: 1,
                backgroundColor: p.bg,
                justifyContent: "center",
                padding: 20,
              }}
            >
              <AdminCard style={{ gap: 12 }}>
                <AdminText variant="headline">Connection Error</AdminText>
                <AdminText variant="subhead" muted>
                  {roleError}
                </AdminText>
                <AdminButton
                  title="Retry"
                  onPress={() => void checkProfile(session)}
                />
                <AdminButton
                  title="Sign Out"
                  variant="secondary"
                  onPress={() => {
                    adminQueryClient.clear();
                    void supabase.auth.signOut();
                  }}
                />
              </AdminCard>
            </SafeAreaView>
          ) : role !== "super_admin" ? (
            <AdminSignInScreen
              blockedRoleMessage="This account is not a Platform Super Admin. Sign in with an administrator account or use the GymKhata Owner app."
              onSignOut={() => {
                adminQueryClient.clear();
                void supabase.auth.signOut();
              }}
            />
          ) : (
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: p.surface },
                headerTintColor: p.text,
                contentStyle: { backgroundColor: p.bg },
              }}
            >
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="gym/[id]" options={{ title: "Gym Account" }} />
            </Stack>
          )}
        </QueryClientProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
