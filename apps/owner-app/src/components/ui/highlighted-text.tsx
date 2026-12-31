import type { HighlightSpan } from "@gymkhata/shared";
import { Text, type TextProps } from "react-native";
import { type as typeRamp, useAppPalette } from "@/theme";

export function HighlightedText({
  text,
  highlights,
  variant = "body",
  muted = false,
  tabularNums = false,
  style,
  ...props
}: TextProps & {
  text: string;
  highlights?: readonly HighlightSpan[];
  variant?: keyof typeof typeRamp;
  muted?: boolean;
  tabularNums?: boolean;
}) {
  const palette = useAppPalette();
  const baseColor = muted ? palette.textSecondary : palette.text;

  if (!highlights || highlights.length === 0) {
    return (
      <Text
        style={[
          typeRamp[variant],
          { color: baseColor },
          tabularNums ? { fontVariant: ["tabular-nums"] } : undefined,
          style,
        ]}
        {...props}
      >
        {text}
      </Text>
    );
  }

  const parts: Array<{ str: string; hit: boolean }> = [];
  let cursor = 0;
  for (const span of highlights) {
    if (span.start > cursor) {
      parts.push({ str: text.slice(cursor, span.start), hit: false });
    }
    if (span.end > span.start) {
      parts.push({ str: text.slice(span.start, span.end), hit: true });
    }
    cursor = Math.max(cursor, span.end);
  }
  if (cursor < text.length) {
    parts.push({ str: text.slice(cursor), hit: false });
  }

  return (
    <Text
      style={[
        typeRamp[variant],
        { color: baseColor },
        tabularNums ? { fontVariant: ["tabular-nums"] } : undefined,
        style,
      ]}
      {...props}
    >
      {parts.map((p, idx) =>
        p.hit ? (
          <Text
            key={idx}
            style={{
              backgroundColor: palette.highlightBg,
              color: palette.highlightText,
              fontWeight: "700",
            }}
          >
            {p.str}
          </Text>
        ) : (
          <Text key={idx}>{p.str}</Text>
        )
      )}
    </Text>
  );
}
