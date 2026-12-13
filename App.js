import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Dimensions,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import * as ExpoLinking from 'expo-linking';
import * as FileSystem from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import { Audio, ResizeMode, Video } from 'expo-av';
import { Accelerometer } from 'expo-sensors';
const requestWidgetUpdate =
  Platform.OS === 'android'
    ? require('react-native-android-widget').requestWidgetUpdate
    : async () => {};
const HereNotebookWidget =
  Platform.OS === 'android'
    ? require('./src/widgets/HereNotebookWidget').HereNotebookWidget
    : () => null;
const HerePinnedNoteWidget =
  Platform.OS === 'android'
    ? require('./src/widgets/HerePinnedNoteWidget').HerePinnedNoteWidget
    : () => null;
import { useShareIntent } from 'expo-share-intent';

import { COLORS, detectPlatform, extractFirstUrl, suggestFolderForUrl } from './src/constants/theme';
import { DEFAULT_SETTINGS, loadAppData, loadPinnedWidgetNoteId, saveFolders, saveItems, saveNotebookNotes, savePinnedWidgetNoteId, saveSettings } from './src/storage/storage';
import SettingsModal from './src/components/SettingsModal';
import { exportBackupJson, pickDownloadsBackupFolder, runWeeklyAutoBackup } from './src/utils/backup';
import { cacheCoverImage, fetchOgMetadata } from './src/utils/ogFetcher';
import { buildItemsFromSharePayload, drainNativePendingShares, drainPendingWidgetNotes, shareItemOut } from './src/utils/shareHandler';
import { isQuickNotificationEnabled, toggleQuickCaptureNotification } from './src/utils/quickNotification';
import { getOneYearAgoItems, matchesSearch, parseSearchQuery } from './src/utils/searchParser';
import NoteBlock from './src/components/NoteBlock';
import BlockDetailModal from './src/components/BlockDetailModal';
import AddShareModal from './src/components/AddShareModal';
import NewFolderModal from './src/components/NewFolderModal';
import QuickActionSheet from './src/components/QuickActionSheet';
import NotebookView from './src/components/NotebookView';
import HiddenOgExtractor from './src/components/HiddenOgExtractor';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CLIPBOARD_COOLDOWN_KEY = '@here_clipboard_dismissed_at';
const ONE_HOUR_MS = 60 * 60 * 1000;

function sortWithPinned(list) {
  return [...list].sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    if (a.pinned && b.pinned) {
      return (a.pinnedOrder || 0) - (b.pinnedOrder || 0);
    }
    return 0;
  });
}

function normalizeImageUri(uri) {
  if (!uri) return null;
  if (/^(https?:|file:|content:|data:)/i.test(uri)) return uri;
  return `file://${uri}`;
}

function HereAppScreen() {
  const [items, setItems] = useState([]);
  const [folders, setFolders] = useState([]);
  const [notebookNotes, setNotebookNotes] = useState([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [activeFolderViewId, setActiveFolderViewId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [remindersOnly, setRemindersOnly] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [recentOnlyUntriaged, setRecentOnlyUntriaged] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectedFolderIds, setSelectedFolderIds] = useState([]);
  const folderTapRef = useRef({ id: null, time: 0, timer: null });

  const [clipboardUrl, setClipboardUrl] = useState(null);
  const [quickNotifOn, setQuickNotifOn] = useState(false);
  const [yearAgoDismissed, setYearAgoDismissed] = useState(false);
  const [notebookVisible, setNotebookVisible] = useState(false);
  const [quickThoughtVisible, setQuickThoughtVisible] = useState(false);
  const [quickThoughtTitle, setQuickThoughtTitle] = useState('');
  const [quickThoughtBody, setQuickThoughtBody] = useState('');
  const [pinnedWidgetNoteId, setPinnedWidgetNoteId] = useState('nb-1');
  const [initialNbNoteId, setInitialNbNoteId] = useState(null);
  const [widgetPickerVisible, setWidgetPickerVisible] = useState(false);
  const [widgetPickerSearch, setWidgetPickerSearch] = useState('');
  const [voiceModalVisible, setVoiceModalVisible] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);

  const [activeItem, setActiveItem] = useState(null);
  const [inlinePhotoUri, setInlinePhotoUri] = useState(null);
  const [inlineVideoItem, setInlineVideoItem] = useState(null);
  const [playingVoiceId, setPlayingVoiceId] = useState(null);
  const voiceSoundRef = useRef(null);
  const [quickActionItem, setQuickActionItem] = useState(null);
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [folderModalVisible, setFolderModalVisible] = useState(false);
  const [editingFolder, setEditingFolder] = useState(null);
  const [incomingSharedText, setIncomingSharedText] = useState('');
  const [incomingImageUri, setIncomingImageUri] = useState(null);
  const [incomingMediaMeta, setIncomingMediaMeta] = useState(null);

  const [silentToastItem, setSilentToastItem] = useState(null);
  const silentToastTimerRef = useRef(null);
  const [undoData, setUndoData] = useState(null);
  const undoTimerRef = useRef(null);
  const pagerRef = useRef(null);
  const lastShakeRef = useRef(0);
  const [isDataLoaded, setIsDataLoaded] = useState(false);
  const [ogWebViewQueue, setOgWebViewQueue] = useState([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const foldersRef = useRef(folders);
  foldersRef.current = folders;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const notebookRef = useRef(notebookNotes);
  notebookRef.current = notebookNotes;

  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntent();
  const isSelectionMode = selectedIds.length > 0;

  const updateItems = useCallback((next) => {
    itemsRef.current = next;
    setItems(next);
    saveItems(next);
  }, []);

  const updateFolders = useCallback((next) => {
    setFolders(next);
    saveFolders(next);
  }, []);

  const updateSettings = useCallback((next) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const updateNotebookNotes = useCallback((next) => {
    notebookRef.current = next;
    setNotebookNotes(next);
    saveNotebookNotes(next);
    if (Platform.OS !== 'android') return;
    try {
      requestWidgetUpdate({
        widgetName: 'HereNotebookWidget',
        renderWidget: () => <HereNotebookWidget notes={next} />,
      }).catch(() => {});
      const pinned = next.find((n) => n.id === pinnedWidgetNoteId) || next[0] || null;
      requestWidgetUpdate({
        widgetName: 'HerePinnedNoteWidget',
        renderWidget: () => <HerePinnedNoteWidget note={pinned} />,
      }).catch(() => {});
    } catch {}
  }, []);

  const checkClipboardForUrl = useCallback(async (currentItems) => {
    try {
      const rawLast = await AsyncStorage.getItem(CLIPBOARD_COOLDOWN_KEY);
      if (rawLast && Date.now() - Number(rawLast) < ONE_HOUR_MS) return;

      const text = await Clipboard.getStringAsync();
      const found = extractFirstUrl(text || '');
      if (!found) return;

      const alreadySaved = (currentItems || []).some(
        (it) => (it.url || '').trim().toLowerCase() === found.trim().toLowerCase()
      );
      if (!alreadySaved) {
        setClipboardUrl(found);
      }
    } catch {
      // Ignore clipboard permission errors
    }
  }, []);

  const enrichNewItemsWithOg = useCallback((newItems, currentSettings) => {
    if (currentSettings?.autoFetchPreviews === false) return;
    newItems.forEach((created) => {
      if (!created.url) return;
      fetchOgMetadata(created.url).then(async (meta) => {
        // Signed CDN links expire: keep the bytes locally so the cover survives.
        const localCover = meta.image ? await cacheCoverImage(meta.image) : null;
        if (meta.title || meta.description || meta.image) {
          const updatedList = itemsRef.current.map((it) => {
            if (it.id !== created.id) return it;
            return {
              ...it,
              title: meta.title || it.title,
              note: it.note || meta.description || '',
              image: it.image || localCover || meta.image || null,
              imageRemote: it.imageRemote || meta.image || null,
            };
          });
          updateItems(updatedList);
        }
        if (!meta.image) {
          setOgWebViewQueue((prev) =>
            prev.some((q) => q.itemId === created.id)
              ? prev
              : [...prev, { itemId: created.id, url: created.url }]
          );
        }
      });
    });
  }, [updateItems]);

  const refreshItemPreview = useCallback(async (item) => {
    if (!item?.url) return null;
    const meta = await fetchOgMetadata(item.url);
    const localCover = meta.image ? await cacheCoverImage(meta.image) : null;
    const nextImage = localCover || meta.image || null;
    const updatedList = itemsRef.current.map((it) => {
      if (it.id !== item.id) return it;
      return {
        ...it,
        title:
          meta.title && (!it.title || it.title === it.domain || it.title === 'Без названия')
            ? meta.title
            : it.title,
        note: it.note || meta.description || '',
        image: nextImage || it.image || null,
        imageRemote: meta.image || it.imageRemote || null,
      };
    });
    updateItems(updatedList);
    if (!meta.image) {
      setOgWebViewQueue((prev) => [
        ...prev.filter((q) => q.itemId !== item.id),
        { itemId: item.id, url: item.url, force: true },
      ]);
    }
    return { image: nextImage, title: meta.title || null };
  }, [updateItems]);

  const syncNativeShares = useCallback(async (baseItems, curFolders, curSettings) => {
    const pending = await drainNativePendingShares({ folders: curFolders, settings: curSettings });
    if (pending.length === 0) return baseItems;
    const currentList = itemsRef.current && itemsRef.current.length >= (baseItems || []).length ? itemsRef.current : (baseItems || []);
    const existingIds = new Set(currentList.map((x) => x.id));
    const existingShareIds = new Set(currentList.map((x) => x.shareEntryId).filter(Boolean));
    const isNearDuplicate = (a, b) => {
      if (Math.abs((a.createdAt || 0) - (b.createdAt || 0)) >= 15000) return false;
      const ua = (a.url || '').trim().toLowerCase();
      const ub = (b.url || '').trim().toLowerCase();
      if (ua && ub && ua === ub) return true;
      return (
        (a.kind || '') === (b.kind || '') &&
        (a.fileName || '') === (b.fileName || '') &&
        (a.fileSize || 0) === (b.fileSize || 0) &&
        ua === ub &&
        (a.note || '') === (b.note || '')
      );
    };

    const fresh = [];
    for (const p of pending) {
      if (existingIds.has(p.id)) continue;
      if (p.shareEntryId && existingShareIds.has(p.shareEntryId)) continue;
      if (currentList.some((x) => isNearDuplicate(x, p))) continue;
      if (fresh.some((x) => isNearDuplicate(x, p))) continue;
      fresh.push(p);
    }
    if (fresh.length === 0) return currentList;
    const merged = [...fresh, ...currentList];
    updateItems(merged);
    enrichNewItemsWithOg(fresh, curSettings);
    return merged;
  }, [updateItems, enrichNewItemsWithOg]);

  const syncWidgetVoiceNotes = useCallback(async (baseNotes) => {
    const pendingNotes = await drainPendingWidgetNotes();
    if (pendingNotes.length === 0) return baseNotes;
    const existingIds = new Set((baseNotes || []).map((n) => n.id));
    const fresh = pendingNotes.filter((n) => !existingIds.has(n.id));
    if (fresh.length === 0) return baseNotes;
    const merged = [...fresh, ...(baseNotes || [])];
    updateNotebookNotes(merged);
    return merged;
  }, [updateNotebookNotes]);

  useEffect(() => {
    loadAppData().then(async ({ folders: f, items: i, notebookNotes: nb, settings: st }) => {
      const effectiveSettings = st || DEFAULT_SETTINGS;
      setFolders(f);
      setItems(i);
      setNotebookNotes(nb || []);
      setSettings(effectiveSettings);
      loadPinnedWidgetNoteId().then(setPinnedWidgetNoteId);
      const latestItems = await syncNativeShares(i, f, effectiveSettings);
      await syncWidgetVoiceNotes(nb || []);
      setIsDataLoaded(true);
      if (effectiveSettings.autoFetchPreviews !== false) {
        const missingPreviews = (latestItems || [])
          .filter((it) => it.url && !it.image && !it.archived)
          .slice(0, 5)
          .map((it) => ({ itemId: it.id, url: it.url }));
        if (missingPreviews.length > 0) {
          setOgWebViewQueue((prev) => [...prev, ...missingPreviews]);
        }
      }
      runWeeklyAutoBackup(f, latestItems);
      checkClipboardForUrl(latestItems);
    });
    isQuickNotificationEnabled().then(setQuickNotifOn);
  }, [checkClipboardForUrl, syncNativeShares, syncWidgetVoiceNotes]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (isDataLoaded) {
          syncNativeShares(itemsRef.current, foldersRef.current, settingsRef.current);
          syncWidgetVoiceNotes(notebookRef.current);
        }
        checkClipboardForUrl(itemsRef.current);
      }
    });
    return () => sub.remove();
  }, [checkClipboardForUrl, isDataLoaded, syncNativeShares, syncWidgetVoiceNotes]);

  // Shake phone to toggle checklist notebook mode
  useEffect(() => {
    Accelerometer.setUpdateInterval(120);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      const now = Date.now();
      if (magnitude > 1.85 && now - lastShakeRef.current > 1200) {
        lastShakeRef.current = now;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setNotebookVisible((prev) => !prev);
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const handleDeepLink = (url) => {
      if (!url) return;
      if (url.includes('hereapp://notebook/voice')) {
        setNotebookVisible(true);
      } else if (url.includes('hereapp://notebook/pick-widget')) {
        setWidgetPickerSearch('');
        setWidgetPickerVisible(true);
      } else if (url.includes('hereapp://notebook/quick')) {
        setQuickThoughtTitle('');
        setQuickThoughtBody('');
        setQuickThoughtVisible(true);
      } else if (url.includes('hereapp://notebook/note/')) {
        const nid = url.split('hereapp://notebook/note/')[1];
        setInitialNbNoteId(nid || null);
        setNotebookVisible(true);
      } else if (url.includes('hereapp://add')) {
        setIncomingSharedText('');
        setIncomingImageUri(null);
        setAddModalVisible(true);
      } else if (url.includes('hereapp://item/')) {
        const targetId = url.split('hereapp://item/')[1];
        const found = itemsRef.current.find((it) => it.id === targetId);
        if (found) setActiveItem(found);
      }
    };

    ExpoLinking.getInitialURL().then(handleDeepLink);
    const sub = ExpoLinking.addEventListener('url', ({ url }) => handleDeepLink(url));
    return () => sub.remove();
  }, []);

  const showSilentToast = (savedItem) => {
    if (silentToastTimerRef.current) clearTimeout(silentToastTimerRef.current);
    setSilentToastItem(savedItem);
    silentToastTimerRef.current = setTimeout(() => {
      setSilentToastItem(null);
    }, 3500);
  };

  // Unified Share Capture.
  // Android primary path is SilentShareActivity (silent, no app launch). This effect still
  // handles the intent if the system delivered it to MainActivity anyway (fallback), and it is
  // the only path on iOS.
  useEffect(() => {
    if (!isDataLoaded || !hasShareIntent || !shareIntent) return;

    const processSilentShare = async () => {
      try {
        const curSettings = settingsRef.current || DEFAULT_SETTINGS;
        const curFolders = foldersRef.current || [];
        const createdItems = await buildItemsFromSharePayload(
          {
            rawWebUrl: shareIntent.webUrl || '',
            rawText: shareIntent.text || '',
            files: shareIntent.files || [],
          },
          { folders: curFolders, settings: curSettings }
        );

        if (createdItems.length > 0) {
          if (curSettings.askFolderOnShare) {
            const first = createdItems[0];
            setIncomingSharedText(shareIntent.text || shareIntent.webUrl || '');
            setIncomingImageUri(first.image || null);
            setIncomingMediaMeta(
              first.mediaUri
                ? {
                    kind: first.kind,
                    mediaUri: first.mediaUri,
                    fileName: first.fileName,
                    fileSize: first.fileSize,
                    mimeType: first.mimeType,
                  }
                : null
            );
            setAddModalVisible(true);
            return;
          }

          const nextList = [...createdItems, ...itemsRef.current];
          updateItems(nextList);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          showSilentToast(createdItems[0]);
          enrichNewItemsWithOg(createdItems, curSettings);
        }
      } catch {
        // Ignore malformed share payloads safely
      } finally {
        resetShareIntent();
      }
    };

    processSilentShare();
  }, [isDataLoaded, hasShareIntent, shareIntent, resetShareIntent, updateItems, enrichNewItemsWithOg]);

  const availableTags = useMemo(() => {
    const set = new Set();
    items.forEach((it) => (it.tags || []).forEach((t) => set.add(t.toLowerCase())));
    return Array.from(set).sort();
  }, [items]);

  const yearAgoItems = useMemo(() => getOneYearAgoItems(items), [items]);

  const filteredItems = useMemo(() => {
    const parsed = parseSearchQuery(searchQuery);
    const base = items.filter((item) => {
      if (item.archived) return false;
      if (unreadOnly && item.read) return false;
      if (remindersOnly && !item.reminderAt) return false;
      return matchesSearch(item, parsed);
    });
    return sortWithPinned(base);
  }, [items, searchQuery, unreadOnly, remindersOnly]);

  const recentItems = useMemo(() => {
    return items
      .filter((item) => !item.archived && (!recentOnlyUntriaged || item.isRecent))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [items, recentOnlyUntriaged]);

  const untriagedCount = useMemo(
    () => items.filter((it) => !it.archived && it.isRecent).length,
    [items]
  );

  const archivedItems = useMemo(
    () => sortWithPinned(items.filter((i) => i.archived)),
    [items]
  );

  const goToPage = (page) => {
    setCurrentPage(page);
    pagerRef.current?.scrollTo({ x: page * SCREEN_WIDTH, animated: true });
  };

  const triggerUndoDelete = (deletedItems) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoData(deletedItems);
    undoTimerRef.current = setTimeout(() => {
      setUndoData(null);
    }, 5000);
  };

  const handleUndo = () => {
    if (!undoData) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    updateItems([...undoData, ...items]);
    setUndoData(null);
  };

  const dismissClipboardBanner = async () => {
    setClipboardUrl(null);
    await AsyncStorage.setItem(CLIPBOARD_COOLDOWN_KEY, String(Date.now()));
  };

  const handleSaveFromClipboard = async () => {
    if (!clipboardUrl) return;
    const urlToOpen = clipboardUrl;
    await dismissClipboardBanner();
    setIncomingSharedText(urlToOpen);
    setIncomingImageUri(null);
    setAddModalVisible(true);
  };

  const handleToggleInlineVoice = async (item) => {
    try {
      if (playingVoiceId === item.id && voiceSoundRef.current) {
        await voiceSoundRef.current.pauseAsync();
        setPlayingVoiceId(null);
        return;
      }
      if (voiceSoundRef.current) {
        await voiceSoundRef.current.unloadAsync().catch(() => {});
        voiceSoundRef.current = null;
      }
      if (!item.mediaUri) {
        setPlayingVoiceId(item.id);
        setTimeout(() => setPlayingVoiceId((cur) => (cur === item.id ? null : cur)), 2000);
        return;
      }
      const { sound } = await Audio.Sound.createAsync(
        { uri: item.mediaUri },
        { shouldPlay: true }
      );
      voiceSoundRef.current = sound;
      setPlayingVoiceId(item.id);
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.didJustFinish) {
          setPlayingVoiceId(null);
        }
      });
    } catch {
      setPlayingVoiceId(null);
    }
  };

  const handleOpenItemUrl = (item) => {
    if (!item?.url) return;
    const targetUrl = /^https?:\/\//i.test(item.url) ? item.url : `https://${item.url}`;
    if (!item.read) {
      updateItems(items.map((it) => (it.id === item.id ? { ...it, read: true } : it)));
    }
    Linking.openURL(targetUrl).catch(() => {});
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const exitSelectionMode = () => setSelectedIds([]);

  const handlePinSelected = () => {
    const selectedSet = new Set(selectedIds);
    const allSelectedPinned = items
      .filter((it) => selectedSet.has(it.id))
      .every((it) => Boolean(it.pinned));

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    let orderCounter = Date.now();
    updateItems(
      items.map((it) =>
        selectedSet.has(it.id)
          ? { ...it, pinned: !allSelectedPinned, pinnedOrder: !allSelectedPinned ? orderCounter++ : 0 }
          : it
      )
    );
    exitSelectionMode();
  };

  const handleMovePinned = (id, dir) => {
    const pinnedList = sortWithPinned(items.filter((i) => i.pinned && !i.archived));
    const idx = pinnedList.findIndex((i) => i.id === id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= pinnedList.length) return;

    const reordered = [...pinnedList];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    const orderMap = new Map(reordered.map((it, i) => [it.id, i + 1]));

    updateItems(
      items.map((it) => (orderMap.has(it.id) ? { ...it, pinnedOrder: orderMap.get(it.id) } : it))
    );
  };

  const handleArchiveSelected = () => {
    const selectedSet = new Set(selectedIds);
    const allArchived = items
      .filter((it) => selectedSet.has(it.id))
      .every((it) => Boolean(it.archived));
    updateItems(
      items.map((it) => (selectedSet.has(it.id) ? { ...it, archived: !allArchived } : it))
    );
    exitSelectionMode();
  };

  const handleDeleteSelected = () => {
    const selectedSet = new Set(selectedIds);
    const removed = items.filter((it) => selectedSet.has(it.id));
    updateItems(items.filter((it) => !selectedSet.has(it.id)));
    exitSelectionMode();
    if (removed.length > 0) triggerUndoDelete(removed);
  };

  const handleCreateItem = (newItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    updateItems([newItem, ...items]);
    setIncomingSharedText('');
    setIncomingImageUri(null);
  };

  const handleSaveItem = (updated) => {
    updateItems(items.map((it) => (it.id === updated.id ? updated : it)));
  };

  const handleDeleteItem = (id) => {
    const removed = items.filter((it) => it.id === id);
    updateItems(items.filter((it) => it.id !== id));
    if (removed.length > 0) triggerUndoDelete(removed);
  };

  const handleCreateFolder = (folder) => {
    updateFolders([...folders, folder]);
  };

  const handleRenameFolder = (updatedFolder) => {
    updateFolders(folders.map((f) => (f.id === updatedFolder.id ? updatedFolder : f)));
  };

  const confirmDeleteFolder = (folder) => {
    if (folder.isSystem) return;
    Alert.alert(
      `Удалить папку «${folder.name}»?`,
      'Записи из неё перенесутся во «Входящие».',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => {
            const migrated = items.map((it) =>
              it.folderId === folder.id ? { ...it, folderId: 'inbox' } : it
            );
            const migratedNb = notebookNotes.map((n) =>
              n.folderId === folder.id ? { ...n, folderId: 'inbox' } : n
            );
            updateItems(migrated);
            updateNotebookNotes(migratedNb);
            updateFolders(folders.filter((f) => f.id !== folder.id));
            if (activeFolderViewId === folder.id) setActiveFolderViewId(null);
          },
        },
      ]
    );
  };

  const toggleFolderSelect = (fid) => {
    const fObj = folders.find((f) => f.id === fid);
    if (!fObj || fObj.isSystem) {
      Alert.alert('Системная папка', 'Папку «Входящие» нельзя удалить.');
      return;
    }
    setSelectedFolderIds((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
    );
  };

  const handleFolderTilePress = (folder) => {
    if (selectedFolderIds.length > 0) {
      toggleFolderSelect(folder.id);
      return;
    }
    const now = Date.now();
    if (folderTapRef.current.id === folder.id && now - folderTapRef.current.time < 280) {
      if (folderTapRef.current.timer) clearTimeout(folderTapRef.current.timer);
      folderTapRef.current = { id: null, time: 0, timer: null };
      setEditingFolder(folder);
      setFolderModalVisible(true);
      return;
    }
    if (folderTapRef.current.timer) clearTimeout(folderTapRef.current.timer);
    const timer = setTimeout(() => {
      setActiveFolderViewId(folder.id);
      folderTapRef.current = { id: null, time: 0, timer: null };
    }, 240);
    folderTapRef.current = { id: folder.id, time: now, timer };
  };

  const handleFolderTileLongPress = (folder) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    toggleFolderSelect(folder.id);
  };

  const handleDeleteSelectedFolders = () => {
    if (selectedFolderIds.length === 0) return;
    const toRemove = new Set(selectedFolderIds);
    updateItems(items.map((it) => (toRemove.has(it.folderId) ? { ...it, folderId: 'inbox' } : it)));
    updateNotebookNotes(notebookNotes.map((n) => (toRemove.has(n.folderId) ? { ...n, folderId: 'inbox' } : n)));
    updateFolders(folders.filter((f) => f.isSystem || !toRemove.has(f.id)));
    setSelectedFolderIds([]);
  };

  const handleFolderMenu = (folder) => {
    const options = [
      {
        text: 'Переименовать',
        onPress: () => {
          setEditingFolder(folder);
          setFolderModalVisible(true);
        },
      },
    ];
    if (!folder.isSystem) {
      options.push({
        text: 'Удалить',
        style: 'destructive',
        onPress: () => confirmDeleteFolder(folder),
      });
    }
    options.push({ text: 'Отмена', style: 'cancel' });
    Alert.alert(folder.name, 'Действия с папкой', options);
  };

  const handleToolsMenu = () => {
    Alert.alert('Резервная копия и захват', 'Экспорт заметок и быстрый захват', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Экспорт JSON (Share)',
        onPress: () => exportBackupJson(folders, items),
      },
      {
        text: 'Папка авто-бэкапа (раз в неделю)',
        onPress: async () => {
          const uri = await pickDownloadsBackupFolder();
          if (uri) Alert.alert('Готово', 'Еженедельный авто-бэкап включён.');
        },
      },
      {
        text: quickNotifOn ? 'Выкл. уведомление захвата' : 'Вкл. уведомление захвата',
        onPress: async () => {
          const next = await toggleQuickCaptureNotification(!quickNotifOn);
          setQuickNotifOn(next);
        },
      },
    ]);
  };



  const getFolderById = (id) => folders.find((f) => f.id === id);
  const isViewingArchive = activeFolderViewId === 'archive';
  const activeFolder = activeFolderViewId && !isViewingArchive ? getFolderById(activeFolderViewId) : null;
  const folderItems = isViewingArchive
    ? archivedItems
    : activeFolderViewId
    ? sortWithPinned(items.filter((i) => !i.archived && i.folderId === activeFolderViewId))
    : [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="dark" />

      {/* Header or Multi-Select Action Bar */}
      {isSelectionMode ? (
        <View style={styles.selectionHeader}>
          <View style={styles.selectionLeft}>
            <TouchableOpacity onPress={exitSelectionMode} style={styles.circleBtn}>
              <Ionicons name="close" size={20} color={COLORS.ink} />
            </TouchableOpacity>
            <Text style={styles.selectionTitle}>Выбрано: {selectedIds.length}</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity onPress={handlePinSelected} style={styles.pinActionBtn}>
              <Ionicons name="pin-outline" size={16} color={COLORS.primary} />
              <Text style={styles.pinActionText}>Закрепить</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleArchiveSelected} style={styles.circleBtn}>
              <Ionicons name="archive-outline" size={18} color={COLORS.ink} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleDeleteSelected} style={styles.deleteActionBtn}>
              <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
              <Text style={styles.deleteActionText}>Удалить</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <Text style={styles.logo}>Here!</Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => setSettingsVisible(true)}
              style={styles.circleBtn}
            >
              <Ionicons name="settings-outline" size={20} color={COLORS.ink} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setIncomingSharedText('');
                setIncomingImageUri(null);
                setIncomingMediaMeta(null);
                setAddModalVisible(true);
              }}
              style={styles.addBtn}
            >
              <Ionicons name="add" size={22} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* Clipboard URL prompt */}
      {clipboardUrl && !isSelectionMode ? (
        <View style={styles.clipboardBanner}>
          <View style={styles.clipboardTextWrap}>
            <Text style={styles.clipboardLabel}>Сохранить ссылку из буфера?</Text>
            <Text numberOfLines={1} style={styles.clipboardUrl}>
              {clipboardUrl}
            </Text>
          </View>
          <TouchableOpacity onPress={handleSaveFromClipboard} style={styles.clipboardSaveBtn}>
            <Text style={styles.clipboardSaveText}>Сохранить</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={dismissClipboardBanner} style={styles.clipboardCloseBtn}>
            <Ionicons name="close" size={16} color={COLORS.inkMuted} />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Horizontal Swipe Pager (0: Заметки, 1: Недавние, 2: Папки) */}
      <ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => {
          const page = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
          setCurrentPage(page);
        }}
        style={styles.pager}
      >
        {/* PAGE 1: Notes */}
        <View style={{ width: SCREEN_WIDTH, flex: 1 }}>
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={18} color={COLORS.inkSoft} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Поиск"
              placeholderTextColor={COLORS.inkSoft}
              style={styles.searchInput}
              returnKeyType="search"
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color={COLORS.inkSoft} />
              </TouchableOpacity>
            ) : null}
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.mainScroll}
            showsVerticalScrollIndicator={false}
          >
            {yearAgoItems.length > 0 && !yearAgoDismissed && !searchQuery ? (
              <View style={styles.yearAgoCard}>
                <View style={styles.yearAgoTop}>
                  <Text style={styles.yearAgoTag}>Год назад в этот день</Text>
                  <TouchableOpacity onPress={() => setYearAgoDismissed(true)}>
                    <Ionicons name="close" size={15} color={COLORS.inkMuted} />
                  </TouchableOpacity>
                </View>
                <TouchableOpacity onPress={() => setActiveItem(yearAgoItems[0])}>
                  <Text numberOfLines={1} style={styles.yearAgoTitle}>
                    {yearAgoItems[0].title}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Сохранённые блоки</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <TouchableOpacity
                  onPress={() => setRemindersOnly((v) => !v)}
                  style={[styles.filterPill, remindersOnly && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, remindersOnly && styles.filterPillTextActive]}>
                    Напоминания
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setUnreadOnly((v) => !v)}
                  style={[styles.filterPill, unreadOnly && styles.filterPillActive]}
                >
                  <Text style={[styles.filterPillText, unreadOnly && styles.filterPillTextActive]}>
                    Непрочитанные
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {filteredItems.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons name="sparkles-outline" size={32} color={COLORS.inkSoft} />
                <Text style={styles.emptyTitle}>Пока пусто</Text>
                <Text style={styles.emptySubtitle}>
                  {unreadOnly || searchQuery
                    ? 'Попробуйте сбросить фильтр или изменить запрос'
                    : 'Поделитесь ссылкой, цитатой или скриншотом из другого приложения'}
                </Text>
              </View>
            ) : (
              <View style={styles.gridWrap}>
                {filteredItems.map((item) => (
                  <NoteBlock
                    key={item.id}
                    item={item}
                    folder={getFolderById(item.folderId)}
                    selected={selectedIds.includes(item.id)}
                    selectionMode={isSelectionMode}
                    onOpenUrl={handleOpenItemUrl}
                    onPreviewPhoto={(uri) => setInlinePhotoUri(uri)}
                    onPlayVideo={(it) => setInlineVideoItem(it)}
                    onToggleVoice={handleToggleInlineVoice}
                    isPlayingVoice={playingVoiceId === item.id}
                    onFilterDomain={(host) => setSearchQuery(`site:${host}`)}
                    onPress={() =>
                      isSelectionMode ? toggleSelect(item.id) : setActiveItem(item)
                    }
                    onLongPress={() =>
                      isSelectionMode ? toggleSelect(item.id) : setQuickActionItem(item)
                    }
                  />
                ))}
              </View>
            )}
          </ScrollView>
        </View>

        {/* PAGE 2: Recent (Sorted chronologically) */}
        <ScrollView
          style={{ width: SCREEN_WIDTH }}
          contentContainerStyle={styles.mainScroll}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Недавние</Text>
              <Text style={styles.recentSub}>По времени • нажмите, чтобы подписать</Text>
            </View>
            <TouchableOpacity
              onPress={() => setRecentOnlyUntriaged((v) => !v)}
              style={[styles.filterPill, recentOnlyUntriaged && styles.filterPillActive]}
            >
              <Text style={[styles.filterPillText, recentOnlyUntriaged && styles.filterPillTextActive]}>
                Неразобранные
              </Text>
            </TouchableOpacity>
          </View>

          {recentItems.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="time-outline" size={32} color={COLORS.inkSoft} />
              <Text style={styles.emptyTitle}>Пока пусто</Text>
              <Text style={styles.emptySubtitle}>
                Сюда тихо падают ссылки, цитаты и картинки, которыми вы поделились из других приложений
              </Text>
            </View>
          ) : (
            <View style={styles.gridWrap}>
              {recentItems.map((item) => (
                <NoteBlock
                  key={item.id}
                  item={item}
                  folder={getFolderById(item.folderId)}
                  showTime
                  selected={selectedIds.includes(item.id)}
                  selectionMode={isSelectionMode}
                  onOpenUrl={handleOpenItemUrl}
                  onPreviewPhoto={(uri) => setInlinePhotoUri(uri)}
                  onPlayVideo={(it) => setInlineVideoItem(it)}
                  onToggleVoice={handleToggleInlineVoice}
                  isPlayingVoice={playingVoiceId === item.id}
                  onFilterDomain={(host) => {
                    goToPage(0);
                    setSearchQuery(`site:${host}`);
                  }}
                  onPress={() =>
                    isSelectionMode ? toggleSelect(item.id) : setActiveItem(item)
                  }
                  onLongPress={() =>
                    isSelectionMode ? toggleSelect(item.id) : setQuickActionItem(item)
                  }
                />
              ))}
            </View>
          )}
        </ScrollView>

        {/* PAGE 3: Folders */}
        <ScrollView
          style={{ width: SCREEN_WIDTH }}
          contentContainerStyle={styles.mainScroll}
          showsVerticalScrollIndicator={false}
        >
          {activeFolderViewId ? (
            <View>
              <View style={styles.folderTopBar}>
                <TouchableOpacity onPress={() => setActiveFolderViewId(null)} style={styles.backBtn}>
                  <Ionicons name="arrow-back" size={16} color={COLORS.ink} />
                  <Text style={styles.backText}>Папки</Text>
                </TouchableOpacity>
                <Text style={styles.sectionTitle}>
                  {isViewingArchive ? 'Архив' : activeFolder?.name}
                </Text>
                <Text style={styles.resultCount}>{folderItems.length}</Text>
              </View>

              {folderItems.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyTitle}>
                    {isViewingArchive ? 'Архив пуст' : 'В этой папке пока пусто'}
                  </Text>
                </View>
              ) : (
                <View style={styles.gridWrap}>
                  {folderItems.map((item) => (
                    <NoteBlock
                      key={item.id}
                      item={item}
                      folder={isViewingArchive ? getFolderById(item.folderId) : activeFolder}
                      selected={selectedIds.includes(item.id)}
                      selectionMode={isSelectionMode}
                      onOpenUrl={handleOpenItemUrl}
                      onFilterDomain={(host) => {
                        goToPage(0);
                        setSearchQuery(`site:${host}`);
                      }}
                      onPress={() =>
                        isSelectionMode ? toggleSelect(item.id) : setActiveItem(item)
                      }
                      onLongPress={() =>
                        isSelectionMode ? toggleSelect(item.id) : setQuickActionItem(item)
                      }
                    />
                  ))}
                </View>
              )}
            </View>
          ) : (
            <View>
              <View style={styles.sectionHeader}>
                {selectedFolderIds.length > 0 ? (
                  <>
                    <View style={styles.folderHeaderActions}>
                      <TouchableOpacity onPress={() => setSelectedFolderIds([])} style={styles.backupBtn}>
                        <Text style={styles.backupBtnText}>Отмена</Text>
                      </TouchableOpacity>
                      <Text style={styles.sectionTitle}>Выбрано: {selectedFolderIds.length}</Text>
                    </View>
                    <TouchableOpacity onPress={handleDeleteSelectedFolders} style={[styles.backupBtn, { backgroundColor: '#FFE4E6', borderColor: '#FECDD3' }]}>
                      <Ionicons name="trash-outline" size={14} color={COLORS.danger} />
                      <Text style={[styles.backupBtnText, { color: COLORS.danger }]}>Удалить ({selectedFolderIds.length})</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <Text style={styles.sectionTitle}>Папки</Text>
                    <View style={styles.folderHeaderActions}>
                      <TouchableOpacity onPress={handleToolsMenu} style={styles.backupBtn}>
                        <Ionicons name="download-outline" size={15} color={COLORS.inkMuted} />
                        <Text style={styles.backupBtnText}>Бэкап</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setEditingFolder(null);
                          setFolderModalVisible(true);
                        }}
                      >
                        <Text style={styles.sectionAction}>+ Папка</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )}
              </View>

              <View style={styles.gridWrap}>
                {folders.map((folder) => {
                  const count = items.filter((i) => !i.archived && i.folderId === folder.id).length;
                  const isSel = selectedFolderIds.includes(folder.id);
                  return (
                    <TouchableOpacity
                      key={folder.id}
                      activeOpacity={0.85}
                      onPress={() => handleFolderTilePress(folder)}
                      onLongPress={() => handleFolderTileLongPress(folder)}
                      style={[styles.folderTile, isSel && styles.folderTileSelected]}
                    >
                      {isSel ? (
                        <View style={styles.folderSelBadge}>
                          <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                        </View>
                      ) : null}
                      <View style={styles.folderNameRow}>
                        <Text numberOfLines={1} style={styles.folderTileName}>
                          {folder.name}
                        </Text>
                        <View style={styles.folderCountBadge}>
                          <Text style={styles.folderTileCount}>{count}</Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => {
                    if (selectedFolderIds.length === 0) setActiveFolderViewId('archive');
                  }}
                  style={styles.folderTile}
                >
                  <View style={styles.folderNameRow}>
                    <Text numberOfLines={1} style={styles.folderTileName}>
                      Архив
                    </Text>
                    <View style={styles.folderCountBadge}>
                      <Text style={styles.folderTileCount}>{archivedItems.length}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>
      </ScrollView>

      {/* Silent Save Toast */}
      {silentToastItem && !undoData ? (
        <View style={styles.undoToast}>
          <Text style={styles.undoText}>Сохранено в Недавние</Text>
          <TouchableOpacity
            onPress={() => {
              const target = itemsRef.current.find((x) => x.id === silentToastItem.id) || silentToastItem;
              setSilentToastItem(null);
              setActiveItem(target);
            }}
          >
            <Text style={styles.undoBtnText}>Открыть</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Undo Toast */}
      {undoData ? (
        <View style={styles.undoToast}>
          <Text style={styles.undoText}>Удалено ({undoData.length})</Text>
          <TouchableOpacity onPress={handleUndo}>
            <Text style={styles.undoBtnText}>Отменить</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Bottom Page Switcher */}
      <View style={styles.bottomDotsWrap} pointerEvents="box-none">
        <View style={styles.bottomDots}>
          <TouchableOpacity
            onPress={() => goToPage(0)}
            style={[styles.pagePill, currentPage === 0 && styles.pagePillActive]}
          >
            <Text style={[styles.pagePillText, currentPage === 0 && styles.pagePillTextActive]}>
              Заметки
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => goToPage(1)}
            style={[styles.pagePill, currentPage === 1 && styles.pagePillActive]}
          >
            <Text style={[styles.pagePillText, currentPage === 1 && styles.pagePillTextActive]}>
              Недавние{untriagedCount > 0 ? ` (${untriagedCount})` : ''}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => goToPage(2)}
            style={[styles.pagePill, currentPage === 2 && styles.pagePillActive]}
          >
            <Text style={[styles.pagePillText, currentPage === 2 && styles.pagePillTextActive]}>
              Папки
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <QuickActionSheet
        visible={!!quickActionItem}
        item={quickActionItem}
        folders={folders}
        onClose={() => setQuickActionItem(null)}
        onCopyUrl={(it) => Clipboard.setStringAsync(it.url || '')}
        onShareItem={(it) => shareItemOut(it)}
        onToggleRead={(it) =>
          updateItems(items.map((x) => (x.id === it.id ? { ...x, read: !x.read } : x)))
        }
        onMoveToFolder={(id, folderId) =>
          updateItems(items.map((x) => (x.id === id ? { ...x, folderId, isRecent: false } : x)))
        }
        onStartMultiSelect={(id) => toggleSelect(id)}
        onMovePinned={handleMovePinned}
        onDeleteItem={handleDeleteItem}
      />

      <BlockDetailModal
        visible={!!activeItem}
        item={activeItem}
        folders={folders}
        availableTags={availableTags}
        onClose={() => setActiveItem(null)}
        onSave={handleSaveItem}
        onDelete={handleDeleteItem}
        onRefreshPreview={refreshItemPreview}
      />

      <AddShareModal
        visible={addModalVisible}
        initialSharedText={incomingSharedText}
        initialImageUri={incomingImageUri}
        initialMediaMeta={incomingMediaMeta}
        folders={folders}
        availableTags={availableTags}
        defaultFolderId={activeFolderViewId && activeFolderViewId !== 'archive' ? activeFolderViewId : settings.defaultFolderId || 'inbox'}
        remindersEnabled={settings.remindersEnabled !== false}
        onClose={() => {
          setAddModalVisible(false);
          setIncomingSharedText('');
          setIncomingImageUri(null);
          setIncomingMediaMeta(null);
        }}
        onCreate={handleCreateItem}
      />

      {/* Inline Fullscreen Photo Viewer (Direct from feed) */}
      <Modal
        visible={!!inlinePhotoUri}
        transparent
        animationType="fade"
        onRequestClose={() => setInlinePhotoUri(null)}
      >
        <View style={styles.inlineMediaBackdrop}>
          <TouchableOpacity
            onPress={() => setInlinePhotoUri(null)}
            style={styles.inlineMediaCloseBtn}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          {inlinePhotoUri ? (
            <Image source={{ uri: inlinePhotoUri }} style={styles.inlineMediaImg} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>

      {/* Inline Fullscreen Video Player (Direct from feed) */}
      <Modal
        visible={!!inlineVideoItem}
        transparent
        animationType="fade"
        onRequestClose={() => setInlineVideoItem(null)}
      >
        <View style={styles.inlineMediaBackdrop}>
          <TouchableOpacity
            onPress={() => setInlineVideoItem(null)}
            style={styles.inlineMediaCloseBtn}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          {inlineVideoItem?.mediaUri ? (
            <Video
              source={{ uri: inlineVideoItem.mediaUri }}
              style={styles.inlineMediaVideo}
              useNativeControls
              shouldPlay
              resizeMode={ResizeMode.CONTAIN}
            />
          ) : (
            <View style={{ alignItems: 'center', padding: 24 }}>
              <Ionicons name="videocam-outline" size={42} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700', marginTop: 10 }}>
                {inlineVideoItem?.title || 'Видео'}
              </Text>
            </View>
          )}
        </View>
      </Modal>

      <SettingsModal
        visible={settingsVisible}
        settings={settings}
        folders={folders}
        quickNotifOn={quickNotifOn}
        onToggleQuickNotif={async () => {
          const next = await toggleQuickCaptureNotification(!quickNotifOn);
          setQuickNotifOn(next);
        }}
        onUpdateSettings={updateSettings}
        onExportBackup={() => exportBackupJson(folders, items)}
        onPickBackupFolder={async () => {
          const uri = await pickDownloadsBackupFolder();
          if (uri) Alert.alert('Готово', 'Еженедельный авто-бэкап включён.');
        }}
        onClose={() => setSettingsVisible(false)}
      />

      <NewFolderModal
        visible={folderModalVisible}
        editingFolder={editingFolder}
        onClose={() => {
          setFolderModalVisible(false);
          setEditingFolder(null);
        }}
        onCreate={handleCreateFolder}
        onRename={handleRenameFolder}
      />

      {/* Quick Thought Capture Overlay (from Android Home Screen Widget) */}
      <Modal
        visible={quickThoughtVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setQuickThoughtVisible(false)}
      >
        <View style={styles.quickModalBackdrop}>
          <View style={styles.quickModalCard}>
            <View style={styles.quickModalHeader}>
              <Text style={styles.quickModalTitle}>Быстрая мысль</Text>
              <TouchableOpacity onPress={() => setQuickThoughtVisible(false)}>
                <Ionicons name="close" size={20} color={COLORS.inkMuted} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={quickThoughtTitle}
              onChangeText={setQuickThoughtTitle}
              placeholder="Заголовок (необязательно)"
              placeholderTextColor={COLORS.inkSoft}
              style={styles.quickModalInput}
            />
            <TextInput
              value={quickThoughtBody}
              onChangeText={setQuickThoughtBody}
              placeholder="Запишите мысль..."
              placeholderTextColor={COLORS.inkSoft}
              multiline
              autoFocus
              textAlignVertical="top"
              style={styles.quickModalTextarea}
            />
            <TouchableOpacity
              onPress={() => {
                if (!quickThoughtTitle.trim() && !quickThoughtBody.trim()) {
                  setQuickThoughtVisible(false);
                  return;
                }
                const nextNote = {
                  id: `nb-${Date.now()}`,
                  title: quickThoughtTitle.trim() || 'Быстрая мысль',
                  body: quickThoughtBody.trim(),
                  todos: [],
                  tags: [],
                  folderId: 'inbox',
                  pinned: false,
                  pinnedOrder: 0,
                  createdAt: Date.now(),
                };
                updateNotebookNotes([nextNote, ...notebookNotes]);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                setQuickThoughtVisible(false);
              }}
              style={styles.quickModalSaveBtn}
            >
              <Text style={styles.quickModalSaveText}>Сохранить в Блокнот</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Widget Note Picker Modal (Navigation to pin any note to widget) */}
      <Modal
        visible={widgetPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setWidgetPickerVisible(false)}
      >
        <View style={styles.quickModalBackdrop}>
          <View style={[styles.quickModalCard, { maxHeight: '75%' }]}>
            <View style={styles.quickModalHeader}>
              <Text style={styles.quickModalTitle}>Закрепить блокнот на виджете</Text>
              <TouchableOpacity onPress={() => setWidgetPickerVisible(false)}>
                <Ionicons name="close" size={20} color={COLORS.inkMuted} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={widgetPickerSearch}
              onChangeText={setWidgetPickerSearch}
              placeholder="Поиск блокнота..."
              placeholderTextColor={COLORS.inkSoft}
              style={styles.quickModalInput}
            />
            <ScrollView style={{ maxHeight: 280 }}>
              {notebookNotes
                .filter((n) => {
                  const q = widgetPickerSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (n.title || '').toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q);
                })
                .map((n) => {
                  const isPinned = n.id === pinnedWidgetNoteId;
                  return (
                    <TouchableOpacity
                      key={n.id}
                      onPress={() => {
                        setPinnedWidgetNoteId(n.id);
                        savePinnedWidgetNoteId(n.id);
                        try {
                          requestWidgetUpdate({
                            widgetName: 'HerePinnedNoteWidget',
                            renderWidget: () => <HerePinnedNoteWidget note={n} />,
                          }).catch(() => {});
                        } catch {}
                        setWidgetPickerVisible(false);
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                      }}
                      style={[
                        styles.pickerNoteRow,
                        isPinned && styles.pickerNoteRowActive,
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={styles.pickerNoteTitle}>
                          {n.title || 'Без названия'}
                        </Text>
                        {n.body ? (
                          <Text numberOfLines={1} style={styles.pickerNoteSub}>
                            {n.body}
                          </Text>
                        ) : null}
                      </View>
                      {isPinned ? <Ionicons name="checkmark-circle" size={18} color={COLORS.primary} /> : null}
                    </TouchableOpacity>
                  );
                })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Voice Dictation Modal (from HereVoiceWidget) */}
      <Modal
        visible={voiceModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setVoiceListening(false);
          setVoiceModalVisible(false);
        }}
      >
        <View style={styles.quickModalBackdrop}>
          <View style={styles.quickModalCard}>
            <View style={styles.quickModalHeader}>
              <Text style={styles.quickModalTitle}>Диктофон • Блокнот</Text>
              <TouchableOpacity
                onPress={() => {
                  setVoiceListening(false);
                  setVoiceModalVisible(false);
                }}
              >
                <Ionicons name="close" size={20} color={COLORS.inkMuted} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={async () => {
                if (voiceListening) {
                  setVoiceListening(false);
                  try {
                    const mod = require('expo-speech-recognition');
                    mod?.ExpoSpeechRecognitionModule?.stop();
                  } catch {}
                  return;
                }
                setVoiceListening(true);
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                try {
                  const mod = require('expo-speech-recognition');
                  const rec = mod?.ExpoSpeechRecognitionModule;
                  if (rec) {
                    const perm = await rec.requestPermissionsAsync();
                    if (perm?.granted) {
                      rec.addListener?.('result', (ev) => {
                        const txt = ev?.results?.[0]?.transcript;
                        if (txt) setVoiceText(txt);
                      });
                      rec.start({ lang: 'ru-RU', interimResults: true });
                    }
                  }
                } catch {}
              }}
              style={[styles.voiceMicBtn, voiceListening && styles.voiceMicBtnActive]}
            >
              <Ionicons name={voiceListening ? 'stop' : 'mic'} size={24} color="#FFFFFF" />
              <Text style={styles.voiceMicBtnText}>
                {voiceListening ? 'Слушаю… нажмите, чтобы остановить' : 'Нажмите и диктуйте мысль'}
              </Text>
            </TouchableOpacity>
            <TextInput
              value={voiceText}
              onChangeText={setVoiceText}
              placeholder="Распознанный текст появится здесь (или введите вручную)..."
              placeholderTextColor={COLORS.inkSoft}
              multiline
              textAlignVertical="top"
              style={styles.quickModalTextarea}
            />
            <TouchableOpacity
              onPress={() => {
                setVoiceListening(false);
                if (!voiceText.trim()) {
                  setVoiceModalVisible(false);
                  return;
                }
                const txt = voiceText.trim();
                const nextNote = {
                  id: `nb-${Date.now()}`,
                  title: txt.split(/\n|[.!?]/)[0].slice(0, 42) || 'Голосовая заметка',
                  body: txt,
                  blocks: [{ id: `b-${Date.now()}`, type: 'text', text: txt }],
                  todos: [],
                  tags: ['голос'],
                  folderId: 'inbox',
                  pinned: false,
                  pinnedOrder: 0,
                  createdAt: Date.now(),
                };
                updateNotebookNotes([nextNote, ...notebookNotes]);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                setVoiceModalVisible(false);
              }}
              style={styles.quickModalSaveBtn}
            >
              <Text style={styles.quickModalSaveText}>Сохранить в Блокнот</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <NotebookView
        visible={notebookVisible}
        notes={notebookNotes}
        folders={folders}
        pinnedWidgetNoteId={pinnedWidgetNoteId}
        initialOpenNoteId={initialNbNoteId}
        onClearInitialOpenNote={() => setInitialNbNoteId(null)}
        onPinToWidget={(noteId) => {
          setPinnedWidgetNoteId(noteId);
          savePinnedWidgetNoteId(noteId);
          const target = notebookNotes.find((n) => n.id === noteId) || null;
          try {
            requestWidgetUpdate({
              widgetName: 'HerePinnedNoteWidget',
              renderWidget: () => <HerePinnedNoteWidget note={target} />,
            }).catch(() => {});
          } catch {}
        }}
        onClose={() => {
          setInitialNbNoteId(null);
          setNotebookVisible(false);
        }}
        onSaveNotes={updateNotebookNotes}
        onOpenNewFolder={() => {
          setEditingFolder(null);
          setFolderModalVisible(true);
        }}
        onRenameFolder={(folder) => {
          setEditingFolder(folder);
          setFolderModalVisible(true);
        }}
        onDeleteFolders={(idsToDelete) => {
          const deletedFolders = folders.filter((f) => idsToDelete.includes(f.id) && !f.isSystem);
          const delSet = new Set(deletedFolders.map((f) => f.id));
          if (delSet.size === 0) return null;
          const prevItemFolders = {};
          items.forEach((it) => {
            if (delSet.has(it.folderId)) prevItemFolders[it.id] = it.folderId;
          });
          const prevNoteFolders = {};
          notebookNotes.forEach((n) => {
            if (delSet.has(n.folderId)) prevNoteFolders[n.id] = n.folderId;
          });
          updateItems(items.map((it) => (delSet.has(it.folderId) ? { ...it, folderId: 'inbox' } : it)));
          updateNotebookNotes(
            notebookNotes.map((n) => (delSet.has(n.folderId) ? { ...n, folderId: 'inbox' } : n))
          );
          updateFolders(folders.filter((f) => !delSet.has(f.id)));
          if (activeFolderViewId && delSet.has(activeFolderViewId)) setActiveFolderViewId(null);
          return { deletedFolders, prevItemFolders, prevNoteFolders };
        }}
        onRestoreFolders={({ deletedFolders, prevItemFolders, prevNoteFolders }) => {
          if (!deletedFolders || deletedFolders.length === 0) return;
          const existingIds = new Set(folders.map((f) => f.id));
          const toAdd = deletedFolders.filter((f) => !existingIds.has(f.id));
          updateFolders([...folders, ...toAdd]);
          updateItems(
            items.map((it) => (prevItemFolders[it.id] ? { ...it, folderId: prevItemFolders[it.id] } : it))
          );
          updateNotebookNotes(
            notebookNotes.map((n) => (prevNoteFolders[n.id] ? { ...n, folderId: prevNoteFolders[n.id] } : n))
          );
        }}
        onFolderMenu={handleFolderMenu}
      />
      <HiddenOgExtractor
        queue={ogWebViewQueue}
        onExtracted={async ({ itemId, image, title, description }) => {
          setOgWebViewQueue((prev) => prev.filter((q) => q.itemId !== itemId));
          if (!image && !title && !description) return;
          const localCover = image ? await cacheCoverImage(image) : null;
          const updated = itemsRef.current.map((it) => {
            if (it.id !== itemId) return it;
            return {
              ...it,
              image: it.image || localCover || image || null,
              imageRemote: it.imageRemote || image || null,
              title: title && (!it.title || it.title === it.domain || it.title === 'Без названия') ? title : it.title,
              note: it.note || description || '',
            };
          });
          updateItems(updated);
        }}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <HereAppScreen />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
  },
  selectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 8,
  },
  selectionLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  selectionTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.ink },
  pinActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    height: 40,
    borderRadius: 14,
  },
  pinActionText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  deleteActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 40,
    borderRadius: 14,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  deleteActionText: { fontSize: 12, fontWeight: '700', color: COLORS.danger },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { fontSize: 30, fontWeight: '900', color: COLORS.ink, letterSpacing: -1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clipboardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: '#BDD0FF',
    marginHorizontal: 18,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    gap: 8,
  },
  clipboardTextWrap: { flex: 1 },
  clipboardLabel: { fontSize: 12, fontWeight: '800', color: COLORS.ink },
  clipboardUrl: { fontSize: 11, color: COLORS.inkMuted, marginTop: 1 },
  clipboardSaveBtn: { backgroundColor: COLORS.primary, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 11 },
  clipboardSaveText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  clipboardCloseBtn: { padding: 4 },
  yearAgoCard: {
    marginHorizontal: 18,
    marginBottom: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  yearAgoTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 },
  yearAgoTag: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
  yearAgoTitle: { fontSize: 13.5, fontWeight: '700', color: COLORS.ink },
  pager: { flex: 1 },
  mainScroll: { paddingBottom: 88 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    marginHorizontal: 18,
    marginBottom: 14,
    paddingHorizontal: 14,
    height: 46,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.ink },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink, letterSpacing: -0.3 },
  recentSub: { fontSize: 11.5, color: COLORS.inkMuted, marginTop: 1 },
  sectionAction: { fontSize: 14, fontWeight: '700', color: COLORS.primary },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterPillActive: { backgroundColor: COLORS.primarySoft, borderColor: '#BDD0FF' },
  filterPillText: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  filterPillTextActive: { color: COLORS.primary },
  folderHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  backupBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  resultCount: { fontSize: 13, fontWeight: '700', color: COLORS.inkSoft },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 18 },
  emptyBox: {
    marginHorizontal: 18,
    marginTop: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: COLORS.ink, marginTop: 10 },
  emptySubtitle: { fontSize: 14, color: COLORS.inkMuted, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  folderTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, marginBottom: 14 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  backText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  folderTile: {
    width: '48.5%',
    minHeight: 124,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingTop: 22,
    marginBottom: 12,
    justifyContent: 'flex-end',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    position: 'relative',
  },
  folderTileSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  folderSelBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  folderCountBadge: {
    backgroundColor: COLORS.bg,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  folderTileCount: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  folderTileName: { fontSize: 15, fontWeight: '800', color: COLORS.ink, flexShrink: 1 },
  undoToast: {
    position: 'absolute',
    bottom: 66,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: COLORS.ink,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
  },
  undoText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  undoBtnText: { color: '#93C5FD', fontSize: 13, fontWeight: '800' },
  bottomDotsWrap: { position: 'absolute', bottom: 14, left: 0, right: 0, alignItems: 'center' },
  bottomDots: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 999,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  pagePill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  pagePillActive: { backgroundColor: COLORS.ink },
  pagePillText: { fontSize: 11.5, fontWeight: '700', color: COLORS.inkMuted },
  pagePillTextActive: { color: '#FFFFFF' },
  quickModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,20,19,0.38)',
    justifyContent: 'center',
    padding: 20,
  },
  quickModalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  quickModalTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  quickModalInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
    marginBottom: 8,
  },
  quickModalTextarea: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.ink,
    minHeight: 96,
    marginBottom: 12,
  },
  quickModalSaveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  quickModalSaveText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF' },
  pickerNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.bg,
    marginBottom: 6,
  },
  pickerNoteRowActive: { backgroundColor: COLORS.primarySoft, borderWidth: 1, borderColor: '#BDD0FF' },
  pickerNoteTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.ink },
  pickerNoteSub: { fontSize: 11.5, color: COLORS.inkMuted, marginTop: 2 },
  voiceMicBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: COLORS.primary,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  voiceMicBtnActive: { backgroundColor: COLORS.danger },
  voiceMicBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  inlineMediaBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  inlineMediaCloseBtn: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineMediaImg: {
    width: '100%',
    height: '85%',
  },
  inlineMediaVideo: {
    width: '100%',
    height: 300,
  },
});
