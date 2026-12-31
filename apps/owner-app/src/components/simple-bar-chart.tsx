import { View } from "react-native";
import Svg, { G, Line, Rect, Text as SvgText } from "react-native-svg";
import { spacing, useAppPalette } from "@/theme";
import { ThemedText } from "./ui/themed-text";

export interface ChartDatum {
  label: string;
  value: number;
  displayValue: string;
  active?: boolean;
}

export function SimpleBarChart({
  title,
  data,
  barColor,
}: {
  title: string;
  data: readonly ChartDatum[];
  barColor?: string;
}) {
  const palette = useAppPalette();
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const fill = barColor ?? palette.tint;
  const height = 152;
  const topPad = 24;
  const barAreaHeight = 96;
  const barWidth = 28;
  const gap = 18;
  const totalWidth = Math.max(280, data.length * (barWidth + gap) + gap);

  return (
    <View style={{ gap: spacing.sm }}>
      <ThemedText variant="headline">{title}</ThemedText>
      <Svg width="100%" height={height} viewBox={`0 0 ${totalWidth} ${height}`}>
        {/* Ruled horizontal ledger reference lines */}
        {[0, 0.33, 0.66, 1].map((ratio) => {
          const y = topPad + barAreaHeight * (1 - ratio);
          return (
            <Line
              key={ratio}
              x1={gap / 2}
              y1={y}
              x2={totalWidth - gap / 2}
              y2={y}
              stroke={ratio === 0 ? palette.marginRule : palette.paperRule}
              strokeDasharray={ratio === 0 ? undefined : "4 3"}
              strokeWidth={ratio === 0 ? 1.5 : 1}
            />
          );
        })}

        {data.map((d, idx) => {
          const h = Math.max(4, Math.round((d.value / maxVal) * barAreaHeight));
          const x = gap + idx * (barWidth + gap);
          const y = topPad + (barAreaHeight - h);
          const isLast = d.active ?? idx === data.length - 1;
          return (
            <G key={d.label}>
              <SvgText
                x={x + barWidth / 2}
                y={y - 6}
                fontSize={10}
                fontWeight={isLast ? "700" : "500"}
                fill={isLast ? palette.text : palette.textSecondary}
                textAnchor="middle"
              >
                {d.displayValue}
              </SvgText>
              <Rect
                x={x}
                y={y}
                width={barWidth}
                height={h}
                rx={3}
                fill={fill}
                opacity={isLast ? 1 : 0.42}
              />
              <SvgText
                x={x + barWidth / 2}
                y={height - 6}
                fontSize={11}
                fontWeight={isLast ? "700" : "500"}
                fill={isLast ? palette.text : palette.textMuted}
                textAnchor="middle"
              >
                {d.label}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}
