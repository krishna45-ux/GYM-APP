import { SafeAreaView } from "react-native-safe-area-context";
import { MemberProfileScreen } from "@/screens/member/member-profile-screen";
import { useAppPalette } from "@/theme";

export default function MemberProfileRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <MemberProfileScreen />
    </SafeAreaView>
  );
}
