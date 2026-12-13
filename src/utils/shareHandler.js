import { Platform, Share } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { detectPlatform, extractFirstUrl, suggestFolderForUrl } from '../constants/theme';

const PENDING_SHARES_PATH = `${FileSystem.documentDirectory}here_pending_shares.json`;
const PENDING_WIDGET_NOTES_PATH = `${FileSystem.documentDirectory}here_pending_notebook_notes.json`;

let drainSharesPromise = null;
let drainWidgetNotesPromise = null;

/**
 * Atomically "takes" a native queue file: renames it to *.processing, parses it, and only
 * reports that the payload can be released after the caller actually consumed it.
 * Guarantees we never delete entries before a successful JSON.parse (old bug: total silent loss).
 */
async function consumeQueueFile(queuePath) {
  const processingPath = `${queuePath}.processing`;
  let activePath = queuePath;
  try {
    const info = await FileSystem.getInfoAsync(queuePath);
    if (info.exists) {
      await FileSystem.deleteAsync(processingPath, { idempotent: true });
      await FileSystem.moveAsync({ from: queuePath, to: processingPath });
      activePath = processingPath;
    } else {
      const stale = await FileSystem.getInfoAsync(processingPath);
      if (!stale.exists) return { entries: null, release: async () => {}, restore: async () => {} };
      activePath = processingPath;
    }
  } catch {
    activePath = queuePath;
  }

  let raw = '';
  try {
    raw = await FileSystem.readAsStringAsync(activePath);
  } catch {
    return { entries: [], release: async () => {}, restore: async () => {} };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw || '[]');
  } catch {
    // Never destroy unreadable payloads: park them for diagnostics and unblock the queue.
    try {
      await FileSystem.moveAsync({ from: activePath, to: `${queuePath}.corrupt-${Date.now()}` });
    } catch {}
    return { entries: [], release: async () => {}, restore: async () => {} };
  }

  const entries = Array.isArray(parsed) ? parsed : [];
  const release = async () => {
    try {
      await FileSystem.deleteAsync(activePath, { idempotent: true });
    } catch {}
  };
  const restore = async () => {
    if (activePath === queuePath) return;
    try {
      await FileSystem.moveAsync({ from: activePath, to: queuePath });
    } catch {}
  };
  return { entries, release, restore };
}

export async function drainNativePendingShares({ folders = [], settings = {} } = {}) {
  if (Platform.OS !== 'android') return [];
  // One shared in-flight promise: concurrent callers get the same result instead of [].
  if (drainSharesPromise) return drainSharesPromise;

  drainSharesPromise = (async () => {
    const { entries, release, restore } = await consumeQueueFile(PENDING_SHARES_PATH);
    if (!entries || entries.length === 0) {
      await release();
      return [];
    }
    try {
      const seenEntryIds = new Set();
      const created = [];
      for (const entry of entries) {
        if (entry?.id) {
          if (seenEntryIds.has(entry.id)) continue;
          seenEntryIds.add(entry.id);
        }
        const built = await buildItemsFromSharePayload(
          {
            shareEntryId: entry.id || '',
            rawText: entry.text || '',
            subject: entry.subject || '',
            files: Array.isArray(entry.files) ? entry.files : [],
            createdAt: entry.createdAt || Date.now(),
          },
          { folders, settings }
        );
        created.push(...built);
      }
      await release();
      return created;
    } catch {
      await restore();
      return [];
    }
  })();

  try {
    return await drainSharesPromise;
  } finally {
    drainSharesPromise = null;
  }
}

export function normalizeMediaUri(uri) {
  if (!uri) return null;
  if (/^(https?:|file:|content:|data:)/i.test(uri)) return uri;
  return `file://${uri}`;
}

function classifyFileMeta(f, copiedUri) {
  const mime = (f?.mimeType || '').toLowerCase();
  const origName = f?.fileName || (f?.path || '').split('/').pop() || 'file';
  if (mime.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(origName)) {
    return { kind: 'video', mediaUri: copiedUri, image: null, fileName: origName, fileSize: f?.size || 0, mimeType: mime };
  }
  if (mime.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|heic)$/i.test(origName)) {
    return { kind: 'photo', mediaUri: copiedUri, image: copiedUri, fileName: origName, fileSize: f?.size || 0, mimeType: mime };
  }
  if (mime.startsWith('audio/') || /\.(m4a|mp3|wav|ogg|aac)$/i.test(origName)) {
    return { kind: 'voice', mediaUri: copiedUri, image: null, fileName: origName, fileSize: f?.size || 0, mimeType: mime };
  }
  return { kind: 'file', mediaUri: copiedUri, image: null, fileName: origName, fileSize: f?.size || 0, mimeType: mime };
}

/**
 * Unified normalizer for any incoming share (text, selected quote + url, url only, single/multiple files).
 * Selected text or quote always goes straight into `note` (описание), never a separate `quote` field.
 */
export async function buildItemsFromSharePayload(
  { shareEntryId = '', rawText = '', rawWebUrl = '', subject = '', files = [], createdAt },
  { folders = [], settings = {} } = {}
) {
  const cleanWebUrl = (rawWebUrl || '').trim();
  const cleanText = (rawText || '').trim();
  const cleanSubject = (subject || '').trim();
  const foundUrl = cleanWebUrl || extractFirstUrl(cleanText);
  const leftoverText = foundUrl
    ? cleanText
        .replace(foundUrl, '')
        .trim()
        .replace(/^[«"'\s—-]+|[»"'\s—-]+$/g, '')
    : cleanText;

  const baseTs = createdAt || Date.now();
  const platform = detectPlatform(foundUrl);
  const smartFolder = suggestFolderForUrl(foundUrl, folders) || settings.defaultFolderId || 'inbox';

  const normalizedFiles = [];
  for (let idx = 0; idx < (files || []).length; idx += 1) {
    const f = files[idx];
    if (!f?.path) continue;
    const origName = f.fileName || f.path.split('/').pop() || 'file';
    const mime = f.mimeType || '';
    const ext = origName.includes('.')
      ? origName.split('.').pop()
      : mime.includes('video')
      ? 'mp4'
      : mime.includes('image')
      ? 'jpg'
      : mime.includes('audio')
      ? 'm4a'
      : 'bin';

    let copiedUri = normalizeMediaUri(f.path);
    if (copiedUri && !copiedUri.startsWith(FileSystem.documentDirectory)) {
      try {
        const dest = `${FileSystem.documentDirectory}here-share-${baseTs}-${idx}.${ext}`;
        await FileSystem.copyAsync({ from: copiedUri, to: dest });
        copiedUri = dest;
      } catch {
        // Keep original URI if already readable or copy failed
      }
    }
    normalizedFiles.push(classifyFileMeta(f, copiedUri));
  }

  if (normalizedFiles.length > 0) {
    return normalizedFiles.map((meta, idx) => ({
      id: `item-${baseTs}-${idx}-${Math.floor(Math.random() * 1000)}`,
      shareEntryId: shareEntryId ? `${shareEntryId}-${idx}` : '',
      kind: meta.kind,
      title: cleanSubject || meta.fileName || (meta.kind === 'photo' ? 'Изображение' : 'Файл'),
      url: foundUrl,
      quote: '',
      note: idx === 0 ? leftoverText : '',
      tags: [],
      folderId: smartFolder,
      image: meta.image,
      mediaUri: meta.mediaUri,
      fileName: meta.fileName,
      fileSize: meta.fileSize,
      mimeType: meta.mimeType,
      read: false,
      archived: false,
      pinned: false,
      pinnedOrder: 0,
      isRecent: true,
      createdAt: baseTs + idx,
    }));
  }

  if (!foundUrl && !leftoverText && !cleanSubject) {
    return [];
  }

  const isPlace = Boolean(foundUrl && /maps\.(google|apple)|2gis|yandex\.\w+\/maps/i.test(foundUrl));
  const inferredKind = isPlace ? 'place' : foundUrl ? 'link' : 'note';

  let computedTitle = cleanSubject;
  let computedNote = leftoverText;

  if (foundUrl) {
    if (!computedTitle) computedTitle = platform.name;
  } else {
    // Pure text / selected text -> goes into `note` (описание), with a concise auto-title
    if (!computedTitle) {
      const firstLine = leftoverText.split('\n')[0].trim();
      computedTitle = firstLine.length > 54 ? `${firstLine.slice(0, 54)}…` : firstLine || 'Заметка';
    }
    if (computedTitle === leftoverText) {
      computedNote = leftoverText;
    }
  }

  return [
    {
      id: `item-${baseTs}-${Math.floor(Math.random() * 1000)}`,
      shareEntryId: shareEntryId || '',
      kind: inferredKind,
      title: computedTitle,
      url: foundUrl,
      quote: '',
      note: computedNote,
      tags: [],
      folderId: smartFolder,
      image: null,
      mediaUri: null,
      fileName: '',
      fileSize: 0,
      mimeType: '',
      read: false,
      archived: false,
      pinned: false,
      pinnedOrder: 0,
      isRecent: true,
      createdAt: baseTs,
    },
  ];
}

export async function shareItemOut(item) {
  if (!item) return;
  try {
    if (item.mediaUri && (await Sharing.isAvailableAsync())) {
      await Sharing.shareAsync(item.mediaUri, {
        dialogTitle: item.title || 'Поделиться из Here!',
      });
      return;
    }
    const parts = [item.title, item.note || item.quote, item.url].filter(Boolean);
    await Share.share({
      title: item.title || 'Here!',
      message: parts.join('\n\n'),
      url: item.url || undefined,
    });
  } catch {}
}

export async function drainPendingWidgetNotes() {
  if (Platform.OS !== 'android') return [];
  if (drainWidgetNotesPromise) return drainWidgetNotesPromise;

  drainWidgetNotesPromise = (async () => {
    const { entries, release, restore } = await consumeQueueFile(PENDING_WIDGET_NOTES_PATH);
    if (!entries || entries.length === 0) {
      await release();
      return [];
    }
    try {
      const notes = entries
        .filter((entry) => (entry?.body || '').trim().length > 0)
        .map((entry, idx) => {
          const cleanBody = (entry.body || '').trim();
          const words = cleanBody.split(/\s+/).filter(Boolean);
          const twoWords = entry.title || (words.length > 0 ? words.slice(0, 2).join(' ') : 'Голосовая мысль');
          const ts = entry.createdAt || Date.now() + idx;
          return {
            id: entry.id || `nb-voice-${ts}-${idx}`,
            title: twoWords,
            body: cleanBody,
            blocks: [{ id: `b-${ts}-${idx}`, type: 'text', text: cleanBody, checked: false }],
            todos: [],
            tags: [],
            folderId: 'inbox',
            pinned: false,
            pinnedOrder: 0,
            createdAt: ts,
          };
        });
      await release();
      return notes;
    } catch {
      await restore();
      return [];
    }
  })();

  try {
    return await drainWidgetNotesPromise;
  } finally {
    drainWidgetNotesPromise = null;
  }
}
