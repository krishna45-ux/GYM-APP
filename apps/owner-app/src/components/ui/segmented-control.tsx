import * as Haptics from "expo-haptics";
import { Pressable, View } from "react-native";
import { radius, spacing, useAppPalette } from "@/theme";
import { ThemedText } from "./themed-text";

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  const palette = useAppPalette();

  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: palette.surfaceSecondary,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: radius.md,
        borderCurve: "continuous",
        padding: 3,
        gap: 3,
      }}
    >
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            onPress={() => {
              if (opt.key !== value && process.env.EXPO_OS === "ios") {
                void Haptics.selectionAsync();
              }
              onChange(opt.key);
            }}
            style={{
              flex: 1,
              paddingVertical: spacing.sm,
              paddingHorizontal: spacing.xs,
              borderRadius: radius.sm,
              borderCurve: "continuous",
              backgroundColor: active ? palette.surface : "transparent",
              borderColor: active ? palette.border : "transparent",
              borderWidth: active ? 1 : 0,
              alignItems: "center",
              justifyContent: "center",
              boxShadow: active ? "0 1px 2px rgba(45, 32, 18, 0.08)" : undefined,
            }}
          >
            <ThemedText
              variant="caption"
              numberOfLines={1}
              style={{
                fontWeight: active ? "800" : "600",
                color: active ? palette.tint : palette.textSecondary,
              }}
            >
              {opt.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}
