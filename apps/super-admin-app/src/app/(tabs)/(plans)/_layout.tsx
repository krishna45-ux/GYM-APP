import { Stack } from "expo-router";
import { useAdminPalette } from "@/theme/palette";

export const unstable_settings = { anchor: "plans" };

export default function PlansStack() {
  const p = useAdminPalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.surface },
        headerTintColor: p.text,
      }}
    >
      <Stack.Screen name="plans" options={{ title: "Subscription Plan" }} />
    </Stack>
  );
}
