import { View, type ViewProps } from "react-native";
import { radius, shadows, spacing, useAppPalette } from "@/theme";

/**
 * Refined Paper Ledger Card:
 * - "elevated": crisp ivory sheet with hairline border & warm lift
 * - "hero": oxblood cloth ledger cover with subtle brushed-gold top foil rule
 * - "memo": warm amber reminder slip
 * - "subtle": recessed paper container
 */
export function SurfaceCard({
  style,
  padded = true,
  variant = "elevated",
  marginLine = false,
  children,
  ...props
}: ViewProps & {
  padded?: boolean;
  variant?: "elevated" | "hero" | "memo" | "subtle";
  marginLine?: boolean;
}) {
  const palette = useAppPalette();

  const config = {
    elevated: {
      bg: palette.surface,
      border: palette.border,
      borderWidth: 1,
      shadow: shadows.paperStack,
    },
    hero: {
      bg: palette.heroBg,
      border: palette.heroTrim,
      borderWidth: 1,
      shadow: shadows.raised,
    },
    memo: {
      bg: palette.memoBg,
      border: palette.memoBorder,
      borderWidth: 1,
      shadow: shadows.card,
    },
    subtle: {
      bg: palette.surfaceSecondary,
      border: palette.border,
      borderWidth: 0,
      shadow: undefined,
    },
  }[variant];

  return (
    <View
      style={[
        {
          backgroundColor: config.bg,
          borderColor: config.border,
          borderWidth: config.borderWidth,
          borderRadius: radius.lg,
          borderCurve: "continuous",
          overflow: marginLine || variant === "hero" ? "hidden" : undefined,
          padding: padded ? spacing.lg : 0,
          paddingLeft:
            marginLine && padded ? spacing.lg + 6 : padded ? spacing.lg : 0,
          boxShadow: config.shadow,
        },
        style,
      ]}
      {...props}
    >
      {marginLine ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 10,
            top: 0,
            bottom: 0,
            width: 1,
            backgroundColor: palette.marginRule,
          }}
        />
      ) : null}
      {variant === "hero" ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 2.5,
            backgroundColor: palette.goldAccent,
            opacity: 0.72,
          }}
        />
      ) : null}
      {children}
    </View>
  );
}
