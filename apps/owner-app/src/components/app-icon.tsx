import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { SymbolView, type SFSymbol } from "expo-symbols";
import type { ComponentProps } from "react";

type MaterialIconName = ComponentProps<typeof MaterialIcons>["name"];

export function AppIcon({
  sf,
  md,
  size = 20,
  color,
}: {
  sf: SFSymbol;
  md: MaterialIconName;
  size?: number;
  color: string;
}) {
  if (process.env.EXPO_OS === "ios") {
    return (
      <SymbolView
        name={sf}
        tintColor={color}
        resizeMode="scaleAspectFit"
        style={{ width: size, height: size }}
      />
    );
  }
  return <MaterialIcons name={md} size={size} color={color} />;
}
