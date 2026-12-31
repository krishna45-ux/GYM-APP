import { SafeAreaView } from "react-native-safe-area-context";
import { NewMemberScreen } from "@/screens/member/new-member-screen";
import { useAppPalette } from "@/theme";

export default function NewMemberRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <NewMemberScreen />
    </SafeAreaView>
  );
}
