import { View } from "react-native";
import { radius, spacing, useAppPalette } from "@/theme";
import { ThemedText } from "./themed-text";

export type BadgeTone = "green" | "yellow" | "red" | "neutral" | "info";

/**
 * Refined status pill with ink dot indicator for instant scannability.
 */
export function StatusBadge({
  label,
  tone = "neutral",
  dot = true,
}: {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
}) {
  const palette = useAppPalette();

  const styleMap = {
    green: {
      bg: palette.greenBg,
      border: palette.greenBorder,
      text: palette.greenText,
      dot: palette.greenSolid,
    },
    yellow: {
      bg: palette.yellowBg,
      border: palette.yellowBorder,
      text: palette.yellowText,
      dot: palette.yellowSolid,
    },
    red: {
      bg: palette.redBg,
      border: palette.redBorder,
      text: palette.redText,
      dot: palette.redSolid,
    },
    info: {
      bg: palette.infoBg,
      border: palette.border,
      text: palette.infoText,
      dot: palette.infoText,
    },
    neutral: {
      bg: palette.surfaceSecondary,
      border: palette.border,
      text: palette.textSecondary,
      dot: palette.textMuted,
    },
  }[tone];

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        backgroundColor: styleMap.bg,
        borderColor: styleMap.border,
        borderWidth: 1,
        borderRadius: radius.full,
        paddingHorizontal: spacing.sm + 1,
        paddingVertical: 2.5,
        alignSelf: "flex-start",
      }}
    >
      {dot ? (
        <View
          style={{
            width: 5.5,
            height: 5.5,
            borderRadius: 3,
            backgroundColor: styleMap.dot,
          }}
        />
      ) : null}
      <ThemedText
        variant="caption"
        style={{
          color: styleMap.text,
          fontSize: 11,
          fontWeight: "700",
          letterSpacing: 0.25,
        }}
      >
        {label}
      </ThemedText>
    </View>
  );
}
