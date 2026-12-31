import type { DashboardKPIs } from "@gymkhata/shared";
import * as Notifications from "expo-notifications";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function requestNotificationPermission(): Promise<boolean> {
  if (process.env.EXPO_OS === "web") return false;
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

export async function syncDailyMorningSummaryNotification(options: {
  enabled: boolean;
  hour: number;
  minute: number;
  kpis: DashboardKPIs;
}): Promise<void> {
  if (process.env.EXPO_OS === "web") return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});

  if (!options.enabled) return;
  const granted = await requestNotificationPermission();
  if (!granted) return;

  const { expiringSoonCount, yellowCount, redCount } = options.kpis;
  const parts: string[] = [];
  if (expiringSoonCount > 0) {
    parts.push(`${expiringSoonCount} expiring within 5 days`);
  }
  if (yellowCount > 0) {
    parts.push(`${yellowCount} udhaar pending`);
  }
  if (redCount > 0) {
    parts.push(`${redCount} expired`);
  }

  const body =
    parts.length > 0
      ? `Today's gym check: ${parts.join(" • ")}.`
      : "All active memberships are up to date today!";

  await Notifications.scheduleNotificationAsync({
    content: {
      title: "GymKhata Morning Summary",
      body,
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: options.hour,
      minute: options.minute,
    },
  });
}
