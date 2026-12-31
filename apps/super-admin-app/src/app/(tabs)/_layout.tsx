import { NativeTabs } from "expo-router/native-tabs";
import { AdminUpdateGate } from "@/components/admin-update-gate";
import { useAdminPalette } from "@/theme/palette";

export default function AdminTabsLayout() {
  const p = useAdminPalette();
  return (
    <AdminUpdateGate>
      <NativeTabs
        backgroundColor={p.surface}
        tintColor={p.accent}
        labelStyle={{
          default: { color: p.muted },
          selected: { color: p.accent },
        }}
      >
        <NativeTabs.Trigger name="(gyms)">
          <NativeTabs.Trigger.Icon sf="building.2.fill" md="store" />
          <NativeTabs.Trigger.Label>Gyms</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(plans)">
          <NativeTabs.Trigger.Icon sf="slider.horizontal.3" md="tune" />
          <NativeTabs.Trigger.Label>Plans</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(updates)">
          <NativeTabs.Trigger.Icon sf="arrow.down.circle.fill" md="system_update" />
          <NativeTabs.Trigger.Label>Updates</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(account)">
          <NativeTabs.Trigger.Icon sf="person.crop.circle.fill" md="admin_panel_settings" />
          <NativeTabs.Trigger.Label>Admin</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    </AdminUpdateGate>
  );
}
