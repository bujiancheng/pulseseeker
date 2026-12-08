import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { SentinelAlert } from './types';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('sentinel-alerts', {
      name: 'PulseSeeker Sentinel Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 250],
      lightColor: '#14F195',
    });
  }
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

export async function triggerSentinelPulse(alert: SentinelAlert): Promise<void> {
  await Haptics.notificationAsync(
    alert.severity === 'critical'
      ? Haptics.NotificationFeedbackType.Error
      : Haptics.NotificationFeedbackType.Warning
  );

  const granted = await ensureNotificationPermissions();
  if (!granted) return;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: `PulseSeeker ${alert.severity === 'critical' ? 'CRITICAL' : 'ALERT'}: ${alert.symbol}`,
      body: `${alert.headline} — ${alert.detail}`,
      data: { poolAddress: alert.poolAddress, symbol: alert.symbol },
    },
    trigger: null,
  });
}
