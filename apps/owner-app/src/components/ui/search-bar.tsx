import { Pressable, TextInput, View } from "react-native";
import { AppIcon } from "@/components/app-icon";
import { radius, shadows, spacing, useAppPalette } from "@/theme";
import { ThemedText } from "./themed-text";

export function ElasticSearchBar({
  value,
  onChangeText,
  placeholder = "Search name, phone, M-0001, or udhaar...",
  resultCount,
  autoFocus = false,
  onSubmitEditing,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  resultCount?: number;
  autoFocus?: boolean;
  onSubmitEditing?: () => void;
}) {
  const palette = useAppPalette();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: palette.surface,
        borderColor: value ? palette.tint : palette.border,
        borderWidth: 1,
        borderRadius: radius.md,
        borderCurve: "continuous",
        paddingHorizontal: spacing.md,
        minHeight: 46,
        gap: spacing.sm,
        boxShadow: shadows.card,
      }}
    >
      <AppIcon
        sf="magnifyingglass"
        md="search"
        size={18}
        color={value ? palette.tint : palette.textMuted}
      />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.textMuted}
        autoFocus={autoFocus}
        returnKeyType="search"
        onSubmitEditing={onSubmitEditing}
        style={{
          flex: 1,
          color: palette.text,
          fontSize: 15,
          paddingVertical: spacing.sm,
        }}
      />
      {typeof resultCount === "number" && value.trim().length > 0 ? (
        <View
          style={{
            backgroundColor: palette.tintSoft,
            borderRadius: radius.sm,
            paddingHorizontal: spacing.sm,
            paddingVertical: 2,
          }}
        >
          <ThemedText
            variant="caption"
            style={{ color: palette.tint, fontWeight: "700" }}
            tabularNums
          >
            {resultCount}
          </ThemedText>
        </View>
      ) : null}
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText("")}
          hitSlop={10}
          accessibilityLabel="Clear search"
          style={({ pressed }) => ({
            backgroundColor: palette.surfaceSecondary,
            width: 22,
            height: 22,
            borderRadius: 11,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <AppIcon sf="xmark" md="close" size={13} color={palette.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}
