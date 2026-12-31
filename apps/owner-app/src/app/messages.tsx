import { SafeAreaView } from "react-native-safe-area-context";
import { MessagesScreen } from "@/screens/more/messages-screen";
import { useAppPalette } from "@/theme";

export default function MessagesRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <MessagesScreen />
    </SafeAreaView>
  );
}
