import { SafeAreaView } from "react-native-safe-area-context";
import { GymDetailScreen } from "@/screens/gym-detail-screen";
import { useAdminPalette } from "@/theme/palette";

export default function GymDetailRoute() {
  const p = useAdminPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: p.bg }}
    >
      <GymDetailScreen />
    </SafeAreaView>
  );
}
