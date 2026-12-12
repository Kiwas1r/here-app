import { Platform, Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const LAST_BACKUP_KEY = '@here_last_backup_at';
const BACKUP_DIR_URI_KEY = '@here_backup_dir_uri';
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function buildBackupPayload(folders, items) {
  return JSON.stringify(
    {
      app: 'Here!',
      version: 2,
      exportedAt: new Date().toISOString(),
      folders,
      items,
    },
    null,
    2
  );
}

export async function exportBackupJson(folders, items) {
  const payload = buildBackupPayload(folders, items);
  const dateStr = new Date().toISOString().slice(0, 10);
  const fileName = `here-backup-${dateStr}.json`;

  try {
    const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
    await FileSystem.writeAsStringAsync(fileUri, payload, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(fileUri, {
        mimeType: 'application/json',
        dialogTitle: 'Экспорт резервной копии Here!',
      });
      await AsyncStorage.setItem(LAST_BACKUP_KEY, String(Date.now()));
      return { ok: true, mode: 'file' };
    }
  } catch {
    // Fallback to text Share
  }

  await Share.share({
    title: fileName,
    message: payload,
  });
  await AsyncStorage.setItem(LAST_BACKUP_KEY, String(Date.now()));
  return { ok: true, mode: 'text' };
}

export async function pickDownloadsBackupFolder() {
  if (Platform.OS !== 'android' || !FileSystem.StorageAccessFramework) {
    return null;
  }
  const perms = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (perms.granted && perms.directoryUri) {
    await AsyncStorage.setItem(BACKUP_DIR_URI_KEY, perms.directoryUri);
    return perms.directoryUri;
  }
  return null;
}

export async function runWeeklyAutoBackup(folders, items) {
  try {
    const rawLast = await AsyncStorage.getItem(LAST_BACKUP_KEY);
    const lastTs = rawLast ? Number(rawLast) : 0;
    if (Date.now() - lastTs < ONE_WEEK_MS) return false;

    const payload = buildBackupPayload(folders, items);
    const dateStr = new Date().toISOString().slice(0, 10);
    const fileName = `here-auto-backup-${dateStr}.json`;

    const savedDirUri = await AsyncStorage.getItem(BACKUP_DIR_URI_KEY);
    if (Platform.OS === 'android' && savedDirUri && FileSystem.StorageAccessFramework) {
      const targetUri = await FileSystem.StorageAccessFramework.createFileAsync(
        savedDirUri,
        fileName,
        'application/json'
      );
      await FileSystem.writeAsStringAsync(targetUri, payload, {
        encoding: FileSystem.EncodingType.UTF8,
      });
    } else {
      const fallbackUri = `${FileSystem.documentDirectory}${fileName}`;
      await FileSystem.writeAsStringAsync(fallbackUri, payload, {
        encoding: FileSystem.EncodingType.UTF8,
      });
    }

    await AsyncStorage.setItem(LAST_BACKUP_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}
