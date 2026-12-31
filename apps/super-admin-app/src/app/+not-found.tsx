import { Link } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { AdminButton, AdminText } from "@/components/ui";
import { useAdminPalette } from "@/theme/palette";

export default function AdminNotFound() {
  const p = useAdminPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{
        flex: 1,
        backgroundColor: p.bg,
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        gap: 12,
      }}
    >
      <AdminText variant="title">Screen Not Found</AdminText>
      <Link href="/" asChild>
        <AdminButton title="Back to Platform" />
      </Link>
    </SafeAreaView>
  );
}
