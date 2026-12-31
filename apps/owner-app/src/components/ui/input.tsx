import { useState } from "react";
import { Pressable, TextInput, type TextInputProps, View } from "react-native";
import { radius, spacing, useAppPalette } from "@/theme";
import { ThemedText } from "./themed-text";

/**
 * Refined stationery text field with crisp focus ring and optional password toggle.
 */
export function FormField({
  label,
  error,
  helper,
  required,
  secureToggle = false,
  secureTextEntry,
  style,
  ...inputProps
}: TextInputProps & {
  label: string;
  error?: string | null;
  helper?: string;
  required?: boolean;
  secureToggle?: boolean;
}) {
  const palette = useAppPalette();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={{ gap: spacing.xs + 1 }}>
      <ThemedText
        variant="caption"
        style={{
          color: palette.textSecondary,
          fontWeight: "600",
          letterSpacing: 0.2,
        }}
      >
        {label}
        {required ? " *" : ""}
      </ThemedText>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: palette.background,
          borderColor: error
            ? palette.redSolid
            : focused
              ? palette.tint
              : palette.border,
          borderWidth: focused || error ? 1.5 : 1,
          borderRadius: radius.md,
          borderCurve: "continuous",
          paddingHorizontal: spacing.md,
          minHeight: 48,
        }}
      >
        <TextInput
          placeholderTextColor={palette.textMuted}
          secureTextEntry={secureToggle ? !revealed : secureTextEntry}
          onFocus={(e) => {
            setFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            inputProps.onBlur?.(e);
          }}
          style={[
            {
              flex: 1,
              color: palette.text,
              paddingVertical: spacing.md - 1,
              fontSize: 15,
            },
            style,
          ]}
          {...inputProps}
        />
        {secureToggle ? (
          <Pressable
            onPress={() => setRevealed((v) => !v)}
            hitSlop={8}
            accessibilityLabel={revealed ? "Hide password" : "Show password"}
          >
            <ThemedText
              variant="caption"
              style={{ color: palette.tint, fontWeight: "700" }}
            >
              {revealed ? "Hide" : "Show"}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <ThemedText variant="caption" style={{ color: palette.redSolid }} selectable>
          {error}
        </ThemedText>
      ) : helper ? (
        <ThemedText variant="caption" muted>
          {helper}
        </ThemedText>
      ) : null}
    </View>
  );
}
