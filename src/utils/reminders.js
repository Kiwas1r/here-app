import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function ensureReminderPermissions() {
  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync();
    if (status !== 'granted') return false;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('here-reminders', {
        name: 'Напоминания Here!',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    return true;
  } catch {
    return false;
  }
}

export async function scheduleItemReminder(item, triggerTimestamp) {
  if (!triggerTimestamp || triggerTimestamp <= Date.now()) return null;
  const ok = await ensureReminderPermissions();
  if (!ok) return null;

  try {
    if (item.reminderNotifId) {
      await Notifications.cancelScheduledNotificationAsync(item.reminderNotifId).catch(() => {});
    }
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Here! — Напоминание',
        body: item.title || item.quote || item.note || 'Вернуться к сохранённой записи',
        data: { url: `hereapp://item/${item.id}` },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(triggerTimestamp),
      },
    });
    return id;
  } catch (e) {
    console.warn('Failed to schedule reminder', e);
    return null;
  }
}

export async function cancelItemReminder(notifId) {
  if (!notifId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notifId);
  } catch {}
}

export function formatReminderLabel(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (isToday) return `Сегодня, ${hh}:${mm}`;
  const tomorrow = new Date(now.getTime() + 86400000);
  const isTomorrow =
    d.getDate() === tomorrow.getDate() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getFullYear() === tomorrow.getFullYear();
  if (isTomorrow) return `Завтра, ${hh}:${mm}`;
  const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  return `${d.getDate()} ${months[d.getMonth()]}, ${hh}:${mm}`;
}
