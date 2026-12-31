import { QueryClientProvider } from "@tanstack/react-query";
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
} from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { useColorScheme } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AppLockGate } from "@/components/app-lock-gate";
import { AppUpdateGate } from "@/components/app-update-gate";
import { AppButton } from "@/components/ui/button";
import { SurfaceCard } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { AuthProvider, useAuth } from "@/features/auth-context";
import { initNetworkListener, queryClient } from "@/lib/query-client";
import { appStorage } from "@/lib/storage";
import {
  ThemePreferenceContext,
  spacing,
  useAppPalette,
  type ThemePreference,
} from "@/theme";

SplashScreen.preventAutoHideAsync();
initNetworkListener();

function RootNavigator() {
  const palette = useAppPalette();
  const router = useRouter();
  const segments = useSegments();
  const {
    hydrated,
    session,
    gymContext,
    contextLoading,
    contextError,
    refreshGymContext,
    signOut,
  } = useAuth();

  useEffect(() => {
    if (!hydrated) return;
    void SplashScreen.hideAsync();
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const segs = segments as string[];
    const inAuthGroup = segs[0] === "(auth)";
    if (segs[0] === "privacy") return;

    if (!session) {
      if (!inAuthGroup || segs[1] !== "sign-in") {
        router.replace("/(auth)/sign-in");
      }
      return;
    }

    if (contextLoading && !gymContext) return;
    if (contextError && !gymContext) return;

    if (!gymContext?.gym) {
      if (!inAuthGroup || segs[1] !== "onboarding") {
        router.replace("/(auth)/onboarding");
      }
      return;
    }

    if (gymContext.gym.account_status !== "active") {
      if (!inAuthGroup || segs[1] !== "pending-approval") {
        router.replace("/(auth)/pending-approval");
      }
      return;
    }

    if (inAuthGroup) {
      router.replace("/");
    }
  }, [hydrated, session, gymContext, contextLoading, contextError, segments, router]);

  if (!hydrated || (session && contextLoading && !gymContext)) {
    return <LoadingState message="Opening GymKhata..." />;
  }

  if (session && contextError && !gymContext) {
    return (
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        style={{
          flex: 1,
          backgroundColor: palette.background,
          justifyContent: "center",
          padding: spacing.xl,
        }}
      >
        <SurfaceCard marginLine style={{ gap: spacing.md }}>
          <ThemedText variant="title">Could Not Load Gym</ThemedText>
          <ThemedText variant="subhead" muted>
            {contextError}
          </ThemedText>
          <AppButton
            title="Retry Connection"
            onPress={() => void refreshGymContext()}
          />
          <AppButton
            title="Sign Out"
            variant="ghost"
            onPress={() => void signOut()}
          />
        </SurfaceCard>
      </SafeAreaView>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
        contentStyle: { backgroundColor: palette.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen
        name="member/new"
        options={{ title: "Add New Member", presentation: "modal" }}
      />
      <Stack.Screen name="member/[id]" options={{ title: "Member Profile" }} />
      <Stack.Screen
        name="payment/new"
        options={{ title: "Record Payment", presentation: "modal" }}
      />
      <Stack.Screen name="payment/[id]" options={{ title: "Payment Details" }} />
      <Stack.Screen
        name="inactive"
        options={{ title: "Inactive & Former Members" }}
      />
      <Stack.Screen
        name="messages"
        options={{ title: "Messages & Templates" }}
      />
      <Stack.Screen name="import-csv" options={{ title: "CSV Bulk Import" }} />
      <Stack.Screen name="plans" options={{ title: "Membership Plans" }} />
      <Stack.Screen name="settings" options={{ title: "Gym Settings" }} />
      <Stack.Screen name="privacy" options={{ title: "Privacy & Terms" }} />
      <Stack.Screen name="search" options={{ title: "Search GymKhata" }} />
    </Stack>
  );
}

export default function RootLayout() {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    appStorage.get<ThemePreference>("theme_preference", "light")
  );

  const setPreference = (next: ThemePreference) => {
    setPreferenceState(next);
    appStorage.set("theme_preference", next);
  };

  const resolvedScheme =
    preference === "system"
      ? systemScheme === "dark"
        ? "dark"
        : "light"
      : preference;

  const navTheme =
    resolvedScheme === "dark"
      ? {
          ...DarkTheme,
          colors: {
            ...DarkTheme.colors,
            primary: "#DE6A64",
            background: "#14110E",
            card: "#1E1A16",
            text: "#F3EDE2",
            border: "#342C24",
            notification: "#DE6A64",
          },
        }
      : {
          ...DefaultTheme,
          colors: {
            ...DefaultTheme.colors,
            primary: "#841D24",
            background: "#F5F1E8",
            card: "#FFFCF7",
            text: "#1F1A15",
            border: "#E0D7C6",
            notification: "#841D24",
          },
        };

  return (
    <SafeAreaProvider>
      <ThemePreferenceContext value={{ preference, setPreference }}>
        <ThemeProvider value={navTheme}>
          <StatusBar style={resolvedScheme === "dark" ? "light" : "dark"} />
          <QueryClientProvider client={queryClient}>
            <AppUpdateGate>
              <AuthProvider>
                <AppLockGate>
                  <RootNavigator />
                </AppLockGate>
              </AuthProvider>
            </AppUpdateGate>
          </QueryClientProvider>
        </ThemeProvider>
      </ThemePreferenceContext>
    </SafeAreaProvider>
  );
}
