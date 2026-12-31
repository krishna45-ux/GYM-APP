import { Stack } from "expo-router";
import { useAdminPalette } from "@/theme/palette";

export default function GymsStack() {
  const p = useAdminPalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: p.surface },
        headerTintColor: p.text,
      }}
    >
      <Stack.Screen name="index" options={{ title: "GymKhata Platform" }} />
    </Stack>
  );
}
