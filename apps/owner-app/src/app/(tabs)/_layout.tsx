import { NativeTabs } from "expo-router/native-tabs";
import { useAppPalette } from "@/theme";

export default function TabsLayout() {
  const palette = useAppPalette();

  return (
    <NativeTabs
      backgroundColor={palette.surface}
      indicatorColor={palette.tintSoft}
      tintColor={palette.tint}
      labelStyle={{
        default: { color: palette.textMuted },
        selected: { color: palette.tint },
      }}
    >
      <NativeTabs.Trigger name="(dashboard)">
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
        <NativeTabs.Trigger.Label>Dashboard</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(members)">
        <NativeTabs.Trigger.Icon sf="person.2.fill" md="group" />
        <NativeTabs.Trigger.Label>Members</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(fees)">
        <NativeTabs.Trigger.Icon sf="indianrupeesign.circle.fill" md="payments" />
        <NativeTabs.Trigger.Label>Fees</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(reports)">
        <NativeTabs.Trigger.Icon sf="chart.bar.fill" md="bar_chart" />
        <NativeTabs.Trigger.Label>Reports</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="(more)">
        <NativeTabs.Trigger.Icon sf="ellipsis.circle.fill" md="menu" />
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
