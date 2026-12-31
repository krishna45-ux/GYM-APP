import { createContext, use, useMemo } from "react";
import { useColorScheme } from "react-native";

export type ThemePreference = "system" | "light" | "dark";

export interface AppPalette {
  scheme: "light" | "dark";
  background: string;
  surface: string;
  surfaceSecondary: string;
  paperRule: string;
  marginRule: string;
  heroBg: string;
  heroTrim: string;
  heroText: string;
  heroMuted: string;
  goldAccent: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  separator: string;
  tint: string;
  tintSoft: string;
  onTint: string;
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
  infoBg: string;
  infoText: string;
  highlightBg: string;
  highlightText: string;
  memoBg: string;
  memoBorder: string;
}

/**
 * Refined Paper Ledger / Bahi-Khata Pro (Light)
 * Clean warm ivory cotton paper, crisp subtle rules, oxblood leather hero cover,
 * brushed antique gold foil accent, and high-contrast ink status tokens.
 */
const LIGHT_PALETTE: AppPalette = {
  scheme: "light",
  background: "#F5F1E8",
  surface: "#FFFCF7",
  surfaceSecondary: "#ECE5D7",
  paperRule: "rgba(92, 118, 152, 0.14)",
  marginRule: "rgba(155, 42, 48, 0.20)",
  heroBg: "#5A181D",
  heroTrim: "rgba(217, 179, 92, 0.36)",
  heroText: "#FDF9F1",
  heroMuted: "#E3C8C2",
  goldAccent: "#D9B35C",
  text: "#1F1A15",
  textSecondary: "#52493E",
  textMuted: "#74695B",
  border: "#E0D7C6",
  separator: "rgba(92, 118, 152, 0.14)",
  tint: "#841D24",
  tintSoft: "#F5E2E3",
  onTint: "#FFFCF7",
  greenBg: "#E6F4EA",
  greenBorder: "#B4DEC0",
  greenText: "#145A31",
  greenSolid: "#1B7A43",
  yellowBg: "#FEF3D1",
  yellowBorder: "#EDD080",
  yellowText: "#854906",
  yellowSolid: "#C47508",
  redBg: "#FCE8E8",
  redBorder: "#EBB4B4",
  redText: "#8B1B1E",
  redSolid: "#B8262A",
  infoBg: "#EAF1FA",
  infoText: "#1E467F",
  highlightBg: "#FCE08B",
  highlightText: "#1F1A15",
  memoBg: "#FCF2CE",
  memoBorder: "#E6D08A",
};

/**
 * Evening Desk Ledger (Dark)
 * Deep espresso-charcoal sheets with muted brushed gold & crimson binding accents.
 */
const DARK_PALETTE: AppPalette = {
  scheme: "dark",
  background: "#14110E",
  surface: "#1E1A16",
  surfaceSecondary: "#28221D",
  paperRule: "rgba(238, 224, 198, 0.08)",
  marginRule: "rgba(218, 92, 92, 0.24)",
  heroBg: "#421418",
  heroTrim: "rgba(217, 179, 92, 0.34)",
  heroText: "#FAF4E8",
  heroMuted: "#D9B9B2",
  goldAccent: "#DFBA65",
  text: "#F3EDE2",
  textSecondary: "#CCC0AF",
  textMuted: "#9A8E7D",
  border: "#342C24",
  separator: "rgba(238, 224, 198, 0.09)",
  tint: "#DE6A64",
  tintSoft: "#381B1B",
  onTint: "#19110F",
  greenBg: "#102819",
  greenBorder: "#235A38",
  greenText: "#6EE7A0",
  greenSolid: "#2FA160",
  yellowBg: "#2F1F06",
  yellowBorder: "#715115",
  yellowText: "#FCD34D",
  yellowSolid: "#DF9A1F",
  redBg: "#331213",
  redBorder: "#742628",
  redText: "#FCA5A5",
  redSolid: "#D94E4E",
  infoBg: "#142138",
  infoText: "#93C5FD",
  highlightBg: "#6E5210",
  highlightText: "#FEF3C7",
  memoBg: "#2B220F",
  memoBorder: "#644F1D",
};

export interface ThemePreferenceContextValue {
  preference: ThemePreference;
  setPreference: (next: ThemePreference) => void;
}

export const ThemePreferenceContext =
  createContext<ThemePreferenceContextValue>({
    preference: "light",
    setPreference: () => {},
  });

export function useThemePreference() {
  return use(ThemePreferenceContext);
}

export function useAppPalette(): AppPalette {
  const systemScheme = useColorScheme();
  const { preference } = useThemePreference();

  return useMemo(() => {
    const resolved =
      preference === "system"
        ? systemScheme === "dark"
          ? "dark"
          : "light"
        : preference;
    return resolved === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  }, [preference, systemScheme]);
}
