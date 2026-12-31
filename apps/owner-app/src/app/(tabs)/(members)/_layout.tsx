import { Stack } from "expo-router";
import { useAppPalette } from "@/theme";

export const unstable_settings = {
  anchor: "members",
};

export default function MembersStack() {
  const palette = useAppPalette();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.surface },
        headerTintColor: palette.text,
      }}
    >
      <Stack.Screen name="members" options={{ title: "Members" }} />
    </Stack>
  );
}
