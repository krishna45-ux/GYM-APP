import { SafeAreaView } from "react-native-safe-area-context";
import { SettingsScreen } from "@/screens/more/settings-screen";
import { useAppPalette } from "@/theme";

export default function SettingsRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <SettingsScreen />
    </SafeAreaView>
  );
}
