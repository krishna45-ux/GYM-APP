import { SafeAreaView } from "react-native-safe-area-context";
import { PrivacyScreen } from "@/screens/more/privacy-screen";
import { useAppPalette } from "@/theme";

export default function PrivacyRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <PrivacyScreen />
    </SafeAreaView>
  );
}
