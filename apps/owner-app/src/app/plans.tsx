import { SafeAreaView } from "react-native-safe-area-context";
import { PlansScreen } from "@/screens/more/plans-screen";
import { useAppPalette } from "@/theme";

export default function PlansRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <PlansScreen />
    </SafeAreaView>
  );
}
