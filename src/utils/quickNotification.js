import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';

const QUICK_NOTIF_KEY = '@here_quick_notif_enabled';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function isQuickNotificationEnabled() {
  const val = await AsyncStorage.getItem(QUICK_NOTIF_KEY);
  return val === 'true';
}

export async function toggleQuickCaptureNotification(enable) {
  if (!enable) {
    await Notifications.dismissAllNotificationsAsync();
    await AsyncStorage.setItem(QUICK_NOTIF_KEY, 'false');
    return false;
  }

  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return false;

  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Here! — Быстрый захват',
      body: 'Нажмите, чтобы сохранить ссылку, цитату или скриншот',
      sticky: true,
      autoDismiss: false,
      data: { url: 'hereapp://add' },
    },
    trigger: null,
  });

  await AsyncStorage.setItem(QUICK_NOTIF_KEY, 'true');
  return true;
}
