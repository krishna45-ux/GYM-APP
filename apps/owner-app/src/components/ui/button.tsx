import * as Haptics from "expo-haptics";
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { AppIcon } from "@/components/app-icon";
import { radius, shadows, spacing, useAppPalette } from "@/theme";
import { ThemedText } from "./themed-text";

export function AppButton({
  title,
  onPress,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  sf,
  md,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  disabled?: boolean;
  sf?: Parameters<typeof AppIcon>[0]["sf"];
  md?: Parameters<typeof AppIcon>[0]["md"];
  style?: StyleProp<ViewStyle>;
}) {
  const palette = useAppPalette();

  const colors = {
    primary: { bg: palette.tint, fg: palette.onTint, border: palette.tint },
    secondary: { bg: palette.surface, fg: palette.text, border: palette.border },
    ghost: { bg: "transparent", fg: palette.tint, border: "transparent" },
    destructive: { bg: palette.redSolid, fg: "#FFFCF7", border: palette.redSolid },
  }[variant];

  const pad = {
    sm: { paddingVertical: spacing.xs + 3, paddingHorizontal: spacing.md },
    md: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
    lg: { paddingVertical: spacing.lg - 1, paddingHorizontal: spacing.xl },
  }[size];

  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={() => {
        if (process.env.EXPO_OS === "ios") {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        onPress?.();
      }}
      style={({ pressed }) => [
        {
          backgroundColor: colors.bg,
          borderColor: colors.border,
          borderWidth: variant === "secondary" ? 1 : 0,
          borderRadius: radius.md,
          borderCurve: "continuous",
          flexDirection: "row",
          gap: 7,
          alignItems: "center",
          justifyContent: "center",
          minHeight: size === "sm" ? 36 : size === "lg" ? 52 : 46,
          boxShadow: variant === "ghost" ? undefined : shadows.card,
          opacity: isDisabled ? 0.45 : pressed ? 0.88 : 1,
          transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
          ...pad,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.fg} size="small" />
      ) : (
        <>
          {sf && md ? (
            <AppIcon sf={sf} md={md} size={size === "sm" ? 15 : 17} color={colors.fg} />
          ) : null}
          <ThemedText
            variant={size === "sm" ? "subhead" : "headline"}
            style={{ color: colors.fg, fontWeight: "700", letterSpacing: 0.1 }}
          >
            {title}
          </ThemedText>
        </>
      )}
    </Pressable>
  );
}
