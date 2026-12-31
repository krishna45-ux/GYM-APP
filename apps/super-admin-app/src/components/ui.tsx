import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import * as Haptics from "expo-haptics";
import { SymbolView, type SFSymbol } from "expo-symbols";
import { useState, type ComponentProps } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { useAdminPalette } from "@/theme/palette";

export type AdminMaterialIcon = ComponentProps<typeof MaterialIcons>["name"];

export function AdminIcon({
  sf,
  md,
  size = 18,
  color,
}: {
  sf: SFSymbol;
  md: AdminMaterialIcon;
  size?: number;
  color?: string;
}) {
  const p = useAdminPalette();
  const tint = color ?? p.text;
  if (process.env.EXPO_OS === "ios") {
    return (
      <SymbolView
        name={sf}
        size={size}
        tintColor={tint}
        style={{ width: size, height: size }}
      />
    );
  }
  return <MaterialIcons name={md} size={size} color={tint} />;
}

export function AdminText({
  variant = "body",
  muted = false,
  tabular = false,
  style,
  ...props
}: TextProps & {
  variant?: "hero" | "title" | "kpi" | "headline" | "body" | "subhead" | "caption";
  muted?: boolean;
  tabular?: boolean;
}) {
  const p = useAdminPalette();
  const sizes = {
    hero: { fontSize: 28, fontWeight: "800" as const, letterSpacing: -0.5, lineHeight: 34 },
    title: { fontSize: 22, fontWeight: "700" as const, letterSpacing: -0.3, lineHeight: 28 },
    kpi: { fontSize: 22, fontWeight: "800" as const, letterSpacing: -0.3, lineHeight: 26 },
    headline: { fontSize: 15.5, fontWeight: "600" as const, lineHeight: 21 },
    body: { fontSize: 14.5, fontWeight: "400" as const, lineHeight: 20 },
    subhead: { fontSize: 13, fontWeight: "500" as const, lineHeight: 18 },
    caption: { fontSize: 12, fontWeight: "500" as const, lineHeight: 16 },
  }[variant];

  return (
    <Text
      style={[
        sizes,
        { color: muted ? p.muted : p.text },
        tabular ? { fontVariant: ["tabular-nums"] } : undefined,
        style,
      ]}
      {...props}
    />
  );
}

export function AdminCard({
  style,
  variant = "default",
  children,
  ...props
}: ViewProps & { variant?: "default" | "hero" | "subtle" }) {
  const p = useAdminPalette();
  const cfg = {
    default: {
      bg: p.surface,
      border: p.border,
      shadow: "0 1px 3px rgba(15, 23, 42, 0.05), 0 4px 12px rgba(15, 23, 42, 0.03)",
    },
    hero: {
      bg: p.heroBg,
      border: p.heroBorder,
      shadow: "0 6px 20px rgba(15, 23, 42, 0.18)",
    },
    subtle: {
      bg: p.surfaceAlt,
      border: p.border,
      shadow: undefined,
    },
  }[variant];

  return (
    <View
      style={[
        {
          backgroundColor: cfg.bg,
          borderColor: cfg.border,
          borderWidth: 1,
          borderRadius: 16,
          borderCurve: "continuous",
          padding: 16,
          boxShadow: cfg.shadow,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
}

export type AdminBadgeTone = "green" | "amber" | "red" | "blue" | "neutral";

export function AdminBadge({
  label,
  tone = "neutral",
  dot = true,
}: {
  label: string;
  tone?: AdminBadgeTone;
  dot?: boolean;
}) {
  const p = useAdminPalette();
  const colors = {
    green: { bg: p.greenBg, border: p.greenBorder, fg: p.greenText, dot: p.greenSolid },
    amber: { bg: p.yellowBg, border: p.yellowBorder, fg: p.yellowText, dot: p.yellowSolid },
    red: { bg: p.redBg, border: p.redBorder, fg: p.redText, dot: p.redSolid },
    blue: { bg: p.blueBg, border: p.blueBorder, fg: p.blueText, dot: p.accent },
    neutral: { bg: p.surfaceAlt, border: p.border, fg: p.textSecondary, dot: p.muted },
  }[tone];

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        alignSelf: "flex-start",
        backgroundColor: colors.bg,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 9,
        paddingVertical: 3,
      }}
    >
      {dot ? (
        <View
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: colors.dot,
          }}
        />
      ) : null}
      <Text
        style={{
          color: colors.fg,
          fontSize: 11,
          fontWeight: "700",
          letterSpacing: 0.3,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

export function AdminButton({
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
  variant?: "primary" | "secondary" | "ghost" | "destructive" | "success";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  disabled?: boolean;
  sf?: SFSymbol;
  md?: AdminMaterialIcon;
  style?: StyleProp<ViewStyle>;
}) {
  const p = useAdminPalette();
  const colors = {
    primary: { bg: p.accent, border: p.accent, fg: p.onAccent },
    secondary: { bg: p.surface, border: p.border, fg: p.text },
    ghost: { bg: "transparent", border: "transparent", fg: p.accent },
    destructive: { bg: p.redSolid, border: p.redSolid, fg: "#FFFFFF" },
    success: { bg: p.greenSolid, border: p.greenSolid, fg: "#FFFFFF" },
  }[variant];

  const pad = {
    sm: { minHeight: 36, paddingVertical: 7, paddingHorizontal: 12 },
    md: { minHeight: 44, paddingVertical: 11, paddingHorizontal: 16 },
    lg: { minHeight: 50, paddingVertical: 13, paddingHorizontal: 20 },
  }[size];

  const isDisabled = disabled || loading;

  return (
    <Pressable
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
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
          borderRadius: 12,
          borderCurve: "continuous",
          flexDirection: "row",
          gap: 7,
          alignItems: "center",
          justifyContent: "center",
          opacity: isDisabled ? 0.45 : pressed ? 0.85 : 1,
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
            <AdminIcon sf={sf} md={md} size={size === "sm" ? 15 : 17} color={colors.fg} />
          ) : null}
          <Text
            style={{
              color: colors.fg,
              fontWeight: "600",
              fontSize: size === "sm" ? 13 : 14.5,
            }}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function AdminInput({
  label,
  error,
  secureToggle = false,
  secureTextEntry,
  ...props
}: TextInputProps & {
  label: string;
  error?: string | null;
  secureToggle?: boolean;
}) {
  const p = useAdminPalette();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={{ gap: 5 }}>
      <AdminText
        variant="caption"
        style={{
          color: p.textSecondary,
          fontWeight: "600",
          letterSpacing: 0.2,
        }}
      >
        {label}
      </AdminText>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: p.surfaceAlt,
          borderColor: error ? p.redSolid : focused ? p.accent : p.border,
          borderWidth: focused || error ? 1.5 : 1,
          borderRadius: 12,
          borderCurve: "continuous",
          paddingHorizontal: 12,
          minHeight: 46,
        }}
      >
        <TextInput
          placeholderTextColor={p.muted}
          secureTextEntry={secureToggle ? !revealed : secureTextEntry}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{
            flex: 1,
            color: p.text,
            fontSize: 15,
            paddingVertical: 10,
          }}
          {...props}
        />
        {secureToggle ? (
          <Pressable
            onPress={() => setRevealed((v) => !v)}
            hitSlop={8}
            accessibilityLabel={revealed ? "Hide password" : "Show password"}
          >
            <AdminText
              variant="caption"
              style={{ color: p.accent, fontWeight: "700" }}
            >
              {revealed ? "Hide" : "Show"}
            </AdminText>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AdminText variant="caption" style={{ color: p.redText }}>
          {error}
        </AdminText>
      ) : null}
    </View>
  );
}

export function AdminSectionHeader({ title, right }: { title: string; right?: string }) {
  const p = useAdminPalette();
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        paddingHorizontal: 2,
      }}
    >
      <AdminText
        variant="caption"
        style={{
          color: p.muted,
          fontWeight: "700",
          letterSpacing: 0.7,
          textTransform: "uppercase",
        }}
      >
        {title}
      </AdminText>
      {right ? (
        <AdminText variant="caption" muted tabular>
          {right}
        </AdminText>
      ) : null}
    </View>
  );
}
