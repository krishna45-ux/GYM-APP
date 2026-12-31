import { Stack } from "expo-router";
import { useAppPalette } from "@/theme";

export const unstable_settings = {
  anchor: "reports",
};

export default function ReportsStack() {
  const palette = useAppPalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
      }}
    >
      <Stack.Screen name="reports" options={{ title: "Business Reports" }} />
    </Stack>
  );
}
