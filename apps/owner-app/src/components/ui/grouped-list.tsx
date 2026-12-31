import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/app-icon";
import { radius, shadows, spacing, useAppPalette } from "@/theme";
import { ThemedText } from "./themed-text";

/**
 * Clean grouped ledger section with indented hairline dividers.
 */
export function GroupedSection({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const palette = useAppPalette();

  return (
    <View style={{ gap: spacing.sm }}>
      {title ? (
        <ThemedText
          variant="caption"
          style={{
            color: palette.textMuted,
            paddingHorizontal: spacing.xs,
            fontWeight: "700",
            letterSpacing: 0.7,
            textTransform: "uppercase",
          }}
        >
          {title}
        </ThemedText>
      ) : null}
      <View
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
          borderWidth: 1,
          borderRadius: radius.lg,
          borderCurve: "continuous",
          overflow: "hidden",
          boxShadow: shadows.paperStack,
        }}
      >
        {children}
      </View>
    </View>
  );
}

export function GroupedRow({
  title,
  subtitle,
  trailing,
  sf,
  md,
  iconBg,
  iconColor,
  showDivider = true,
  destructive = false,
  onPress,
}: {
  title: string;
  subtitle?: string;
  trailing?: string;
  sf: Parameters<typeof AppIcon>[0]["sf"];
  md: Parameters<typeof AppIcon>[0]["md"];
  iconBg?: string;
  iconColor?: string;
  showDivider?: boolean;
  destructive?: boolean;
  onPress?: () => void;
}) {
  const palette = useAppPalette();

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        backgroundColor: pressed ? palette.surfaceSecondary : palette.surface,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: spacing.md + 2,
          paddingHorizontal: spacing.lg,
          gap: spacing.md,
        }}
      >
        <View
          style={{
            width: 34,
            height: 34,
            borderRadius: radius.sm + 2,
            borderCurve: "continuous",
            backgroundColor: iconBg ?? palette.tintSoft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <AppIcon
            sf={sf}
            md={md}
            size={17}
            color={iconColor ?? (destructive ? palette.redSolid : palette.tint)}
          />
        </View>

        <View style={{ flex: 1, gap: 1 }}>
          <ThemedText
            variant="headline"
            style={{
              fontSize: 15,
              color: destructive ? palette.redSolid : palette.text,
            }}
          >
            {title}
          </ThemedText>
          {subtitle ? (
            <ThemedText variant="caption" muted numberOfLines={2}>
              {subtitle}
            </ThemedText>
          ) : null}
        </View>

        {trailing ? (
          <ThemedText
            variant="subhead"
            style={{ fontWeight: "700", color: palette.tint }}
            tabularNums
          >
            {trailing}
          </ThemedText>
        ) : null}

        {onPress && !destructive ? (
          <AppIcon
            sf="chevron.right"
            md="chevron-right"
            size={16}
            color={palette.textMuted}
          />
        ) : null}
      </View>

      {showDivider ? (
        <View
          style={{
            height: StyleSheet.hairlineWidth,
            backgroundColor: palette.border,
            marginLeft: 62,
          }}
        />
      ) : null}
    </Pressable>
  );
}
