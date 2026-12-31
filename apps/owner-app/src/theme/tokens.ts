import { Platform, type TextStyle } from "react-native";

export const serifFont = Platform.select({
  ios: "Georgia",
  android: "serif",
  default: "Georgia",
});

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const shadows = {
  card: "0 1px 2px rgba(35, 25, 14, 0.05)",
  raised: "0 8px 22px rgba(45, 22, 16, 0.18)",
  paperStack:
    "0 1px 3px rgba(35, 25, 14, 0.05), 0 4px 12px rgba(35, 25, 14, 0.04)",
} as const;

export const type = {
  largeTitle: {
    fontFamily: serifFont,
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 34,
    letterSpacing: -0.3,
  },
  title: {
    fontFamily: serifFont,
    fontSize: 21,
    fontWeight: "700",
    lineHeight: 27,
    letterSpacing: -0.2,
  },
  headline: { fontSize: 15.5, fontWeight: "600", lineHeight: 21 },
  body: { fontSize: 14.5, fontWeight: "400", lineHeight: 21 },
  subhead: { fontSize: 13, fontWeight: "500", lineHeight: 18 },
  caption: { fontSize: 12, fontWeight: "500", lineHeight: 16 },
  kpi: {
    fontSize: 23,
    fontWeight: "700",
    lineHeight: 27,
    letterSpacing: -0.3,
    fontVariant: ["tabular-nums"],
  },
} as const satisfies Record<string, TextStyle>;

export const motion = {
  fast: 130,
  base: 220,
  slow: 350,
} as const;
