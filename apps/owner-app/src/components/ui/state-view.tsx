import { ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { spacing, useAppPalette } from "@/theme";
import { AppButton } from "./button";
import { SurfaceCard } from "./card";
import { ThemedText } from "./themed-text";

export function LoadingState({ message = "Loading..." }: { message?: string }) {
  const palette = useAppPalette();
  return (
    <SafeAreaView
      edges={["top", "bottom", "left", "right"]}
      style={{
        flex: 1,
        backgroundColor: palette.background,
        alignItems: "center",
        justifyContent: "center",
        padding: spacing.xxl,
        gap: spacing.md,
      }}
    >
      <ActivityIndicator size="large" color={palette.tint} />
      <ThemedText variant="subhead" muted>
        {message}
      </ThemedText>
    </SafeAreaView>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const palette = useAppPalette();
  return (
    <SurfaceCard
      marginLine
      style={{
        backgroundColor: palette.redBg,
        borderColor: palette.redBorder,
        gap: spacing.sm,
      }}
    >
      <ThemedText
        variant="subhead"
        style={{ color: palette.redText, fontWeight: "700" }}
        selectable
      >
        {message}
      </ThemedText>
      {onRetry ? (
        <AppButton
          title="Retry"
          size="sm"
          variant="secondary"
          onPress={onRetry}
          style={{ alignSelf: "flex-start" }}
        />
      ) : null}
    </SurfaceCard>
  );
}

export function EmptyState({
  title,
  description,
  actionTitle,
  onAction,
}: {
  title: string;
  description: string;
  actionTitle?: string;
  onAction?: () => void;
}) {
  return (
    <SurfaceCard
      marginLine
      style={{ alignItems: "center", gap: spacing.sm, padding: spacing.xl }}
    >
      <ThemedText variant="title" style={{ textAlign: "center", fontSize: 19 }}>
        {title}
      </ThemedText>
      <ThemedText variant="subhead" muted style={{ textAlign: "center" }}>
        {description}
      </ThemedText>
      {actionTitle && onAction ? (
        <AppButton
          title={actionTitle}
          size="sm"
          onPress={onAction}
          style={{ marginTop: spacing.xs }}
        />
      ) : null}
    </SurfaceCard>
  );
}
