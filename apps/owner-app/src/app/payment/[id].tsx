import { SafeAreaView } from "react-native-safe-area-context";
import { PaymentDetailScreen } from "@/screens/payment/payment-detail-screen";
import { useAppPalette } from "@/theme";

export default function PaymentDetailRoute() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: palette.background }}
    >
      <PaymentDetailScreen />
    </SafeAreaView>
  );
}
