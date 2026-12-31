import { Text, type TextProps } from "react-native";
import { type as typeRamp, useAppPalette } from "@/theme";

export function ThemedText({
  variant = "body",
  muted = false,
  tabularNums = false,
  style,
  ...props
}: TextProps & {
  variant?: keyof typeof typeRamp;
  muted?: boolean;
  tabularNums?: boolean;
}) {
  const palette = useAppPalette();
  const baseColor = muted ? palette.textSecondary : palette.text;

  return (
    <Text
      style={[
        typeRamp[variant],
        { color: baseColor },
        tabularNums ? { fontVariant: ["tabular-nums"] } : undefined,
        style,
      ]}
      {...props}
    />
  );
}
