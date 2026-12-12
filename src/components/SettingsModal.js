import React from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';

export default function SettingsModal({
  visible,
  settings,
  folders,
  quickNotifOn,
  onToggleQuickNotif,
  onUpdateSettings,
  onExportBackup,
  onPickBackupFolder,
  onClose,
}) {
  const toggle = (key) => {
    onUpdateSettings({ ...settings, [key]: !settings[key] });
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Text style={styles.heading}>Настройки</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={20} color={COLORS.ink} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionLabel}>Шаринг «Поделиться → Here!»</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowTitle}>Спрашивать папку и заголовок</Text>
                <Text style={styles.rowSub}>
                  Если выключено, записи тихо падают в «Недавние» без лишних окон
                </Text>
              </View>
              <Switch
                value={Boolean(settings.askFolderOnShare)}
                onValueChange={() => toggle('askFolderOnShare')}
                trackColor={{ false: '#D6D4CC', true: COLORS.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.divider} />

            <View style={styles.row}>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowTitle}>Автоподгрузка превью</Text>
                <Text style={styles.rowSub}>
                  Загружать обложку и описание для Instagram, Telegram и сайтов
                </Text>
              </View>
              <Switch
                value={settings.autoFetchPreviews !== false}
                onValueChange={() => toggle('autoFetchPreviews')}
                trackColor={{ false: '#D6D4CC', true: COLORS.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.divider} />

            <Text style={styles.subLabel}>Папка по умолчанию</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderRow}>
              {folders.map((f) => {
                const active = (settings.defaultFolderId || 'inbox') === f.id;
                return (
                  <TouchableOpacity
                    key={f.id}
                    onPress={() => onUpdateSettings({ ...settings, defaultFolderId: f.id })}
                    style={[styles.folderPill, active && styles.folderPillActive]}
                  >
                    <Text style={[styles.folderPillText, active && styles.folderPillTextActive]}>
                      {f.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <Text style={styles.sectionLabel}>Уведомления и напоминания</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowTitle}>Напоминания по карточкам</Text>
                <Text style={styles.rowSub}>Локальные push-уведомления в выбранное время</Text>
              </View>
              <Switch
                value={settings.remindersEnabled !== false}
                onValueChange={() => toggle('remindersEnabled')}
                trackColor={{ false: '#D6D4CC', true: COLORS.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            {Platform.OS === 'android' ? (
              <>
                <View style={styles.divider} />
                <View style={styles.row}>
                  <View style={styles.rowTextWrap}>
                    <Text style={styles.rowTitle}>Постоянное уведомление захвата</Text>
                    <Text style={styles.rowSub}>Быстрая кнопка «+» в шторке уведомлений Android</Text>
                  </View>
                  <Switch
                    value={Boolean(quickNotifOn)}
                    onValueChange={onToggleQuickNotif}
                    trackColor={{ false: '#D6D4CC', true: COLORS.primary }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              </>
            ) : null}
          </View>

          <Text style={styles.sectionLabel}>Резервная копия</Text>
          <View style={styles.card}>
            <TouchableOpacity onPress={onExportBackup} style={styles.actionRow}>
              <Ionicons name="share-outline" size={19} color={COLORS.primary} />
              <Text style={styles.actionText}>Экспортировать все записи (JSON)</Text>
              <Ionicons name="chevron-forward" size={16} color={COLORS.inkSoft} />
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity onPress={onPickBackupFolder} style={styles.actionRow}>
              <Ionicons name="folder-open-outline" size={19} color={COLORS.ink} />
              <Text style={styles.actionText}>Папка еженедельного авто-бэкапа</Text>
              <Ionicons name="chevron-forward" size={16} color={COLORS.inkSoft} />
            </TouchableOpacity>
          </View>

          <View style={styles.tipBox}>
            <Ionicons name="phone-portrait-outline" size={16} color={COLORS.inkMuted} />
            <Text style={styles.tipText}>
              Подсказка: встряхните телефон в любой момент, чтобы открыть скрытый Блокнот.
            </Text>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  heading: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.ink,
    letterSpacing: -0.4,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    padding: 18,
    paddingBottom: 40,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginTop: 8,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 14,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowTextWrap: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
  },
  rowSub: {
    fontSize: 12.5,
    color: COLORS.inkMuted,
    marginTop: 2,
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 12,
  },
  subLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
    marginBottom: 8,
  },
  folderRow: {
    flexDirection: 'row',
  },
  folderPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 8,
  },
  folderPillActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  folderPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkMuted,
  },
  folderPillTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  actionText: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: COLORS.ink,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 12,
  },
  tipText: {
    flex: 1,
    fontSize: 12.5,
    color: COLORS.inkMuted,
    lineHeight: 17,
  },
});
