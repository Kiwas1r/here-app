import React from 'react';
import { StyleSheet, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { THEMES } from '../constants/theme';

export default function FolderCard({ folder, count, active, themeMode = 'sky', onPress, onLongPress }) {
  const t = THEMES[themeMode] || THEMES.sky;
  const iconName =
    folder.icon === 'tray-full-outline' ? 'file-tray-outline' : folder.icon || 'folder-outline';

  return (
    <TouchableOpacity
      activeOpacity={0.82}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[
        styles.capsule,
        active
          ? {
              backgroundColor: themeMode === 'storm' ? '#334155' : '#FFFFFF',
              borderColor: themeMode === 'storm' ? 'rgba(148,163,184,0.4)' : '#FFFFFF',
            }
          : {
              backgroundColor: t.glass,
              borderColor: t.glassBorder,
            },
      ]}
    >
      <Ionicons
        name={iconName}
        size={15}
        color={themeMode === 'storm' ? '#93C5FD' : active ? '#0284C7' : '#60A5FA'}
      />
      <Text numberOfLines={1} style={[styles.name, { color: t.inkTitle }]}>
        {folder.name}
      </Text>
      <Text style={[styles.count, { color: t.inkMuted }]}>{count}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 18,
    marginRight: 9,
    borderWidth: 1,
    gap: 7,
  },
  name: {
    fontSize: 13,
    fontWeight: '700',
    maxWidth: 110,
  },
  count: {
    fontSize: 12,
    fontWeight: '700',
  },
});
