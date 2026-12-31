import { Stack } from "expo-router";
import { useAppPalette } from "@/theme";

export const unstable_settings = {
  anchor: "fees",
};

export default function FeesStack() {
  const palette = useAppPalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
      }}
    >
      <Stack.Screen name="fees" options={{ title: "Fees & Udhaar" }} />
    </Stack>
  );
}
