import { SafeAreaView } from "react-native-safe-area-context";
import { ImportCsvScreen } from "@/screens/more/import-csv-screen";
import { useAppPalette } from "@/theme";

export default function ImportCsvRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <ImportCsvScreen />
    </SafeAreaView>
  );
}
