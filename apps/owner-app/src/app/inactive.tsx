import { SafeAreaView } from "react-native-safe-area-context";
import { InactiveMembersScreen } from "@/screens/more/inactive-members-screen";
import { useAppPalette } from "@/theme";

export default function InactiveRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <InactiveMembersScreen />
    </SafeAreaView>
  );
}
