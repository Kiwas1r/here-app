import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../constants/theme';

export default function QuickActionSheet({
  visible,
  item,
  folders = [],
  onClose,
  onCopyUrl,
  onShareItem,
  onToggleRead,
  onMoveToFolder,
  onStartMultiSelect,
  onMovePinned,
  onDeleteItem,
}) {
  if (!item) return null;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <TouchableOpacity activeOpacity={1} onPress={onClose} style={styles.backdrop}>
        <TouchableOpacity activeOpacity={1} style={styles.sheet}>
          <View style={styles.handle} />
          <Text numberOfLines={1} style={styles.title}>
            {item.title || item.url || 'Заметка'}
          </Text>

          <View style={styles.actionsList}>
            {item.url ? (
              <TouchableOpacity
                onPress={() => {
                  onCopyUrl(item);
                  onClose();
                }}
                style={styles.actionRow}
              >
                <Ionicons name="copy-outline" size={18} color={COLORS.ink} />
                <Text style={styles.actionText}>Копировать ссылку</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              onPress={() => {
                onShareItem(item);
                onClose();
              }}
              style={styles.actionRow}
            >
              <Ionicons name="share-outline" size={18} color={COLORS.ink} />
              <Text style={styles.actionText}>Поделиться</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                onToggleRead(item);
                onClose();
              }}
              style={styles.actionRow}
            >
              <Ionicons
                name={item.read ? 'ellipse-outline' : 'checkmark-circle-outline'}
                size={18}
                color={COLORS.ink}
              />
              <Text style={styles.actionText}>
                {item.read ? 'Отметить непрочитанным' : 'Отметить прочитанным'}
              </Text>
            </TouchableOpacity>

            {item.pinned ? (
              <View style={styles.reorderRow}>
                <TouchableOpacity
                  onPress={() => {
                    onMovePinned(item.id, -1);
                    onClose();
                  }}
                  style={styles.reorderBtn}
                >
                  <Ionicons name="arrow-up" size={15} color={COLORS.primary} />
                  <Text style={styles.reorderText}>Выше в закреплённых</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    onMovePinned(item.id, 1);
                    onClose();
                  }}
                  style={styles.reorderBtn}
                >
                  <Ionicons name="arrow-down" size={15} color={COLORS.primary} />
                  <Text style={styles.reorderText}>Ниже</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <TouchableOpacity
              onPress={() => {
                onStartMultiSelect(item.id);
                onClose();
              }}
              style={styles.actionRow}
            >
              <Ionicons name="checkbox-outline" size={18} color={COLORS.primary} />
              <Text style={[styles.actionText, { color: COLORS.primary }]}>
                Выбрать несколько
              </Text>
            </TouchableOpacity>

            {onDeleteItem ? (
              <TouchableOpacity
                onPress={() => {
                  onDeleteItem(item.id);
                  onClose();
                }}
                style={[styles.actionRow, { borderBottomWidth: 0 }]}
              >
                <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
                <Text style={[styles.actionText, { color: COLORS.danger }]}>
                  Удалить
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <Text style={styles.folderLabel}>Переместить в папку</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderScroll}>
            {folders.map((f) => {
              const active = f.id === item.folderId;
              return (
                <TouchableOpacity
                  key={f.id}
                  onPress={() => {
                    onMoveToFolder(item.id, f.id);
                    onClose();
                  }}
                  style={[styles.folderChip, active && styles.folderChipActive]}
                >
                  <Text style={[styles.folderChipText, active && styles.folderChipTextActive]}>
                    {f.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 20, 19, 0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 26,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.ink,
    marginBottom: 12,
  },
  actionsList: {
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.bg,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  reorderRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.bg,
  },
  reorderBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: COLORS.primarySoft,
    paddingVertical: 8,
    borderRadius: 12,
  },
  reorderText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  folderLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.inkMuted,
    textTransform: 'uppercase',
    marginTop: 14,
    marginBottom: 8,
  },
  folderScroll: {
    flexDirection: 'row',
  },
  folderChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 8,
  },
  folderChipActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: '#BDD0FF',
  },
  folderChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.inkMuted,
  },
  folderChipTextActive: {
    color: COLORS.primary,
  },
});
