import { router, Stack } from "expo-router";
import { Pressable, View } from "react-native";
import { AppIcon } from "@/components/app-icon";
import { useAuth } from "@/features/auth-context";
import { useAppPalette } from "@/theme";

export default function DashboardStack() {
  const palette = useAppPalette();
  const { gymContext } = useAuth();

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title: gymContext?.gym?.name ?? "Dashboard",
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Pressable
                onPress={() => router.push("/search")}
                accessibilityLabel="Search GymKhata"
                style={{ paddingHorizontal: 8, paddingVertical: 4 }}
              >
                <AppIcon
                  sf="magnifyingglass"
                  md="search"
                  size={21}
                  color={palette.text}
                />
              </Pressable>
              <Pressable
                onPress={() => router.push("/member/new")}
                accessibilityLabel="Add Member"
                style={{ paddingHorizontal: 8, paddingVertical: 4 }}
              >
                <AppIcon sf="plus" md="add" size={24} color={palette.tint} />
              </Pressable>
            </View>
          ),
        }}
      />
    </Stack>
  );
}
