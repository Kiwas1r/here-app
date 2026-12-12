import React, { useEffect, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FOLDER_ICONS } from '../constants/theme';

export default function NewFolderModal({
  visible,
  editingFolder = null,
  onClose,
  onCreate,
  onRename,
}) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState(FOLDER_ICONS[0]);

  useEffect(() => {
    if (visible) {
      if (editingFolder) {
        setName(editingFolder.name || '');
        setIcon(editingFolder.icon || FOLDER_ICONS[0]);
      } else {
        setName('');
        setIcon(FOLDER_ICONS[0]);
      }
    }
  }, [visible, editingFolder]);

  const handleSubmit = () => {
    if (!name.trim()) return;
    if (editingFolder && onRename) {
      onRename({
        ...editingFolder,
        name: name.trim(),
        icon,
      });
    } else if (onCreate) {
      onCreate({
        id: `folder-${Date.now()}`,
        name: name.trim(),
        icon,
      });
    }
    setName('');
    onClose();
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {editingFolder ? 'Переименовать папку' : 'Новая папка'}
            </Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color={COLORS.inkMuted} />
            </TouchableOpacity>
          </View>

          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Название папки (например: Вдохновение)"
            placeholderTextColor={COLORS.inkSoft}
            autoFocus
            style={styles.input}
          />

          <Text style={styles.label}>Иконка</Text>
          <View style={styles.row}>
            {FOLDER_ICONS.map((ic) => (
              <TouchableOpacity
                key={ic}
                onPress={() => setIcon(ic)}
                style={[styles.iconBox, icon === ic && styles.iconBoxActive]}
              >
                <Ionicons
                  name={ic}
                  size={18}
                  color={icon === ic ? '#FFFFFF' : COLORS.inkMuted}
                />
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity onPress={handleSubmit} style={styles.createBtn}>
            <Text style={styles.createText}>
              {editingFolder ? 'Сохранить' : 'Создать папку'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 20, 19, 0.35)',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 28,
    padding: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.ink,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.ink,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkMuted,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 18,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  iconBoxActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  createBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
  },
  createText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
