import { SafeAreaView } from "react-native-safe-area-context";
import { GlobalSearchScreen } from "@/screens/search/global-search-screen";
import { useAppPalette } from "@/theme";

export default function GlobalSearchRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <GlobalSearchScreen />
    </SafeAreaView>
  );
}
