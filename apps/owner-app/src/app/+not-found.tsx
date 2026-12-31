import { Link } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppButton } from "@/components/ui/button";
import { ThemedText } from "@/components/ui/themed-text";
import { spacing, useAppPalette } from "@/theme";

export default function NotFoundScreen() {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{
        flex: 1,
        backgroundColor: palette.background,
        alignItems: "center",
        justifyContent: "center",
        padding: spacing.xl,
        gap: spacing.md,
      }}
    >
      <ThemedText variant="title">Screen Not Found</ThemedText>
      <Link href="/" asChild>
        <AppButton title="Go to Dashboard" />
      </Link>
    </SafeAreaView>
  );
}
