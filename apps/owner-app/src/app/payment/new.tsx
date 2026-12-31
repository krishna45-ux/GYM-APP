import { SafeAreaView } from "react-native-safe-area-context";
import { RecordPaymentScreen } from "@/screens/payment/record-payment-screen";
import { useAppPalette } from "@/theme";

export default function RecordPaymentRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <RecordPaymentScreen />
    </SafeAreaView>
  );
}
