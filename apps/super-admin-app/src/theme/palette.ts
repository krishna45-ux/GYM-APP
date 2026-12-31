import { useColorScheme } from "react-native";

export interface AdminPalette {
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  heroBg: string;
  heroBorder: string;
  heroText: string;
  heroMuted: string;
  heroAccent: string;
  text: string;
  textSecondary: string;
  muted: string;
  border: string;
  accent: string;
  accentSoft: string;
  onAccent: string;
  greenBg: string;
  greenBorder: string;
  greenText: string;
  greenSolid: string;
  yellowBg: string;
  yellowBorder: string;
  yellowText: string;
  yellowSolid: string;
  redBg: string;
  redBorder: string;
  redText: string;
  redSolid: string;
  blueBg: string;
  blueBorder: string;
  blueText: string;
}

export function useAdminPalette(): AdminPalette {
  const dark = useColorScheme() === "dark";
  return {
    dark,
    bg: dark ? "#0A0F1A" : "#F3F5F9",
    surface: dark ? "#121927" : "#FFFFFF",
    surfaceAlt: dark ? "#1B2538" : "#ECEFF5",
    heroBg: dark ? "#172033" : "#0F172A",
    heroBorder: dark ? "#2A3A5A" : "#1E293B",
    heroText: "#F8FAFC",
    heroMuted: "#94A3B8",
    heroAccent: "#38BDF8",
    text: dark ? "#F1F5F9" : "#0F172A",
    textSecondary: dark ? "#CBD5E1" : "#334155",
    muted: dark ? "#8A99B0" : "#64748B",
    border: dark ? "#233047" : "#DFE4EC",
    accent: dark ? "#60A5FA" : "#1D4ED8",
    accentSoft: dark ? "#172B4D" : "#E8F0FE",
    onAccent: "#FFFFFF",
    greenBg: dark ? "#072A1B" : "#ECFDF5",
    greenBorder: dark ? "#135D3C" : "#A7F3D0",
    greenText: dark ? "#6EE7B7" : "#047857",
    greenSolid: dark ? "#10B981" : "#059669",
    yellowBg: dark ? "#331F04" : "#FFFBEB",
    yellowBorder: dark ? "#78480A" : "#FDE68A",
    yellowText: dark ? "#FCD34D" : "#B45309",
    yellowSolid: dark ? "#F59E0B" : "#D97706",
    redBg: dark ? "#350E12" : "#FEF2F2",
    redBorder: dark ? "#7F1D24" : "#FECACA",
    redText: dark ? "#FCA5A5" : "#B91C1C",
    redSolid: dark ? "#EF4444" : "#DC2626",
    blueBg: dark ? "#102344" : "#EFF6FF",
    blueBorder: dark ? "#1E40AF" : "#BFDBFE",
    blueText: dark ? "#93C5FD" : "#1D4ED8",
  };
}
