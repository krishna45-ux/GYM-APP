import { Stack } from "expo-router";
import { useAdminPalette } from "@/theme/palette";

export const unstable_settings = { anchor: "account" };

export default function AccountStack() {
  const p = useAdminPalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.surface },
        headerTintColor: p.text,
      }}
    >
      <Stack.Screen name="account" options={{ title: "Super Admin" }} />
    </Stack>
  );
}
