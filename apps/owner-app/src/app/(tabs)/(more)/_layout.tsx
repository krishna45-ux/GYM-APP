import { Stack } from "expo-router";
import { useAppPalette } from "@/theme";

export const unstable_settings = {
  anchor: "more",
};

export default function MoreStack() {
  const palette = useAppPalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
      }}
    >
      <Stack.Screen name="more" options={{ title: "More & Settings" }} />
    </Stack>
  );
}
