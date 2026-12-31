import { Stack } from "expo-router";
import { useAdminPalette } from "@/theme/palette";

export const unstable_settings = { anchor: "updates" };

export default function UpdatesStack() {
  const p = useAdminPalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.surface },
        headerTintColor: p.text,
      }}
    >
      <Stack.Screen name="updates" options={{ title: "APK Releases" }} />
    </Stack>
  );
}
