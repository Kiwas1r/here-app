import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { COLORS } from '../constants/theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

function stripLegacyMarkdown(text = '') {
  return (text || '')
    .split('\n')
    .filter((l) => !/^\s*-\s*\[[ xX]\]/.test(l))
    .join('\n')
    .trim();
}

function normalizeNoteBlocks(note) {
  if (note && Array.isArray(note.blocks) && note.blocks.length > 0) {
    return note.blocks.map((b, idx) => ({
      id: b.id || `b-${idx}`,
      type: b.type === 'todo' ? 'todo' : 'text',
      text: b.text || '',
      checked: Boolean(b.checked),
    }));
  }
  const blocks = [];
  const cleanBody = stripLegacyMarkdown(note?.body || '');
  if (cleanBody) {
    blocks.push({ id: `b-txt-${note?.id || 'new'}`, type: 'text', text: cleanBody, checked: false });
  }
  const legacyTodos = Array.isArray(note?.todos) ? note.todos : [];
  if (legacyTodos.length > 0) {
    legacyTodos.forEach((t, idx) => {
      blocks.push({
        id: t.id || `b-td-${idx}`,
        type: 'todo',
        text: t.text || '',
        checked: Boolean(t.checked),
      });
    });
  }
  if (blocks.length === 0) {
    blocks.push({ id: `b-init-${Date.now()}`, type: 'text', text: '', checked: false });
  }
  return blocks;
}

function mergeAdjacentTextBlocks(blocks) {
  const out = [];
  for (const blk of blocks) {
    const prev = out[out.length - 1];
    if (blk.type === 'text' && prev && prev.type === 'text') {
      const joined = [prev.text, blk.text].filter((s) => s !== undefined && s !== '').join('\n');
      prev.text = joined;
    } else {
      out.push({ ...blk });
    }
  }
  if (out.length === 0) {
    out.push({ id: `b-${Date.now()}`, type: 'text', text: '', checked: false });
  }
  return out;
}

function syncFieldsFromBlocks(blocks) {
  const cleanBlocks = mergeAdjacentTextBlocks(blocks).filter(
    (b, idx, arr) => b.type === 'todo' || b.text.trim().length > 0 || arr.length === 1
  );
  const body = cleanBlocks
    .filter((b) => b.type === 'text' && b.text.trim().length > 0)
    .map((b) => b.text.trim())
    .join('\n');
  const todos = cleanBlocks
    .filter((b) => b.type === 'todo' && b.text.trim().length > 0)
    .map((b) => ({ id: b.id, text: b.text.trim(), checked: Boolean(b.checked) }));
  return { blocks: cleanBlocks, body, todos };
}

function matchesNotebookQuery(note, rawQuery) {
  const tokens = (rawQuery || '').trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const blocks = normalizeNoteBlocks(note);
  const haystack = [
    note.title || '',
    ...blocks.map((b) => b.text || ''),
    ...(note.tags || []),
  ]
    .join(' ')
    .toLowerCase();

  for (const tok of tokens) {
    const l = tok.toLowerCase();
    if (l.startsWith('#') && l.length > 1) {
      const tagNeedle = l.slice(1);
      if (!(note.tags || []).some((t) => t.toLowerCase().includes(tagNeedle))) return false;
    } else if (l === 'is:pinned') {
      if (!note.pinned) return false;
    } else if (!haystack.includes(l)) {
      return false;
    }
  }
  return true;
}

const DictationWaveOverlay = React.memo(function DictationWaveOverlay({
  visible,
  onStop,
  label = 'Слушаю… отпустите, чтобы сохранить',
  previewText = '',
}) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 520, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [visible, pulse]);

  if (!visible) return null;

  const bars = [0.35, 0.75, 1.0, 0.5, 0.9, 0.45, 0.8, 0.6, 0.35];
  return (
    <View style={styles.inlineWaveWrap} pointerEvents="box-none">
      <TouchableOpacity activeOpacity={0.9} onPress={onStop} style={styles.inlineWavePill}>
        <View style={styles.inlineWaveBars}>
          {bars.map((base, idx) => {
            const minScale = Math.max(0.25, base * 0.45);
            const maxScale = Math.min(1.0, base * 1.15);
            const scaleY =
              idx % 2 === 0
                ? pulse.interpolate({ inputRange: [0, 1], outputRange: [minScale, maxScale] })
                : pulse.interpolate({ inputRange: [0, 1], outputRange: [maxScale, minScale] });
            return (
              <Animated.View
                key={idx}
                style={[styles.inlineWaveBar, { transform: [{ scaleY }] }]}
              />
            );
          })}
        </View>
        {previewText ? (
          <Text numberOfLines={3} style={styles.inlineWavePreview}>{previewText}</Text>
        ) : null}
        <Text style={styles.inlineWaveLabel}>{label}</Text>
      </TouchableOpacity>
    </View>
  );
});

const NOTEBOOK_CARD_GAP = 10;
const NOTEBOOK_GRID_WIDTH = SCREEN_WIDTH - 32;
const NOTEBOOK_HALF_WIDTH = (NOTEBOOK_GRID_WIDTH - NOTEBOOK_CARD_GAP) / 2;
const NOTEBOOK_FULL_WIDTH = NOTEBOOK_GRID_WIDTH;

function clampWidth(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Wrapper that lets a single selected note be pulled wider (1 → 2 columns) with
 * grab handles on both edges, snapping softly to the two supported widths.
 */
function ResizableNoteCard({ wide, onCommit, children }) {
  const halfWidth = NOTEBOOK_HALF_WIDTH;
  const fullWidth = NOTEBOOK_FULL_WIDTH;
  const anim = useRef(new Animated.Value(wide ? fullWidth : halfWidth)).current;
  const widthRef = useRef(wide ? fullWidth : halfWidth);
  const dragStartRef = useRef(widthRef.current);

  const springTo = (target) => {
    widthRef.current = target;
    Animated.spring(anim, {
      toValue: target,
      useNativeDriver: false,
      friction: 9,
      tension: 70,
    }).start();
  };

  useEffect(() => {
    springTo(wide ? fullWidth : halfWidth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wide]);

  const responders = useMemo(() => {
    const build = (side) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          dragStartRef.current = widthRef.current;
          Haptics.selectionAsync().catch(() => {});
        },
        onPanResponderMove: (_, gesture) => {
          const delta = side === 'right' ? gesture.dx : -gesture.dx;
          const next = clampWidth(dragStartRef.current + delta, halfWidth, fullWidth);
          widthRef.current = next;
          anim.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const delta = side === 'right' ? gesture.dx : -gesture.dx;
          const next = clampWidth(dragStartRef.current + delta, halfWidth, fullWidth);
          const nextWide = next > (halfWidth + fullWidth) / 2;
          springTo(nextWide ? fullWidth : halfWidth);
          if (nextWide !== wide) onCommit(nextWide);
        },
        onPanResponderTerminate: () => {
          springTo(wide ? fullWidth : halfWidth);
        },
      });
    return { left: build('left'), right: build('right') };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [halfWidth, fullWidth, wide, onCommit]);

  return (
    <Animated.View style={[styles.resizableCard, { width: anim }]}>
      {children}
      <View style={styles.resizeHandleLeft} {...responders.left.panHandlers}>
        <View style={styles.resizeHandle}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.resizeGrip} />
          ))}
        </View>
      </View>
      <View style={styles.resizeHandleRight} {...responders.right.panHandlers}>
        <View style={styles.resizeHandle}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.resizeGrip} />
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

export default function NotebookView({
  visible,
  notes = [],
  folders = [],
  pinnedWidgetNoteId = null,
  initialOpenNoteId = null,
  onClearInitialOpenNote,
  onPinToWidget,
  onClose,
  onSaveNotes,
  onOpenNewFolder,
  onRenameFolder,
  onDeleteFolders,
  onRestoreFolders,
  onFolderMenu,
}) {
  const [nbPage, setNbPage] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [folderPageSearch, setFolderPageSearch] = useState('');
  const [drawerFolderSearch, setDrawerFolderSearch] = useState('');
  const [activeFolderId, setActiveFolderId] = useState('all');
  const [activeTagFilter, setActiveTagFilter] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectedFolderIds, setSelectedFolderIds] = useState([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [batchTagModalOpen, setBatchTagModalOpen] = useState(false);
  const [batchTagInput, setBatchTagInput] = useState('');
  const [batchFolderModalOpen, setBatchFolderModalOpen] = useState(false);
  const [batchFolderSearch, setBatchFolderSearch] = useState('');
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingNote, setEditingNote] = useState(null);
  const [title, setTitle] = useState('');
  const [blocks, setBlocks] = useState([{ id: 'b-init', type: 'text', text: '', checked: false }]);
  const [folderId, setFolderId] = useState('inbox');
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState('');
  const [activeSelection, setActiveSelection] = useState({ blockId: null, start: 0, end: 0 });
  const [undoData, setUndoData] = useState(null);
  const undoTimerRef = useRef(null);
  const pagerRef = useRef(null);
  const todoSelectionRef = useRef({});
  const isNoteSelectionMode = selectedIds.length > 0;
  const isFolderSelectionMode = selectedFolderIds.length > 0;
  const isSelectionMode = nbPage === 1 ? isFolderSelectionMode : isNoteSelectionMode;
  const [nbVoiceListening, setNbVoiceListening] = useState(false);
  const [quickVoicePreview, setQuickVoicePreview] = useState('');
  const [voiceToast, setVoiceToast] = useState(null);
  const voiceToastTimerRef = useRef(null);
  const dictationRef = useRef({
    active: false,
    starting: false,
    holding: false,
    mode: 'editor',
    quickText: '',
    baseText: '',
    lastRaw: '',
    targetBlockId: null,
    subs: [],
    saveTimer: null,
  });

  const showVoiceToast = (message) => {
    if (voiceToastTimerRef.current) clearTimeout(voiceToastTimerRef.current);
    setVoiceToast(message);
    voiceToastTimerRef.current = setTimeout(() => setVoiceToast(null), 3000);
  };

  useEffect(() => () => {
    if (voiceToastTimerRef.current) clearTimeout(voiceToastTimerRef.current);
  }, []);

  const finalizeQuickVoiceNote = () => {
    const clean = (dictationRef.current.quickText || '').trim();
    dictationRef.current.quickText = '';
    setQuickVoicePreview('');
    if (!clean) return;
    const words = clean.split(/\s+/).filter(Boolean);
    const twoWords = words.length > 0 ? words.slice(0, 2).join(' ') : 'Голосовая мысль';
    const ts = Date.now();
    const newNote = {
      id: `nb-${ts}`,
      title: twoWords,
      body: clean,
      blocks: [{ id: `b-${ts}`, type: 'text', text: clean, checked: false }],
      todos: [],
      tags: activeTagFilter ? [activeTagFilter] : [],
      folderId: activeFolderId !== 'all' ? activeFolderId : 'inbox',
      pinned: false,
      pinnedOrder: 0,
      createdAt: ts,
    };
    onSaveNotes([newNote, ...notes]);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    showVoiceToast(`Текст сохранился: «${twoWords}»`);
  };

  const stopEditorDictation = (shouldSaveQuick = false) => {
    if (dictationRef.current.saveTimer) {
      clearTimeout(dictationRef.current.saveTimer);
      dictationRef.current.saveTimer = null;
    }
    const wasQuick = dictationRef.current.mode === 'quick';
    const hadSession =
      dictationRef.current.active ||
      dictationRef.current.starting ||
      (dictationRef.current.subs || []).length > 0;
    dictationRef.current.active = false;
    dictationRef.current.starting = false;
    dictationRef.current.holding = false;
    (dictationRef.current.subs || []).forEach((s) => s?.remove?.());
    dictationRef.current.subs = [];
    setNbVoiceListening(false);
    if (shouldSaveQuick && wasQuick) {
      finalizeQuickVoiceNote();
    } else {
      dictationRef.current.quickText = '';
      dictationRef.current.lastRaw = '';
      setQuickVoicePreview('');
    }
    if (!hadSession) return;
    try {
      const { ExpoSpeechRecognitionModule } = require('expo-speech-recognition');
      ExpoSpeechRecognitionModule?.stop?.();
      ExpoSpeechRecognitionModule?.abort?.();
    } catch {}
  };

  useEffect(() => {
    if (!visible) {
      setSelectedIds([]);
      setSelectedFolderIds([]);
      setEditorVisible(false);
      setDrawerOpen(false);
      setBatchTagModalOpen(false);
      setBatchFolderModalOpen(false);
      setBatchFolderSearch('');
      setDrawerFolderSearch('');
      stopEditorDictation(false);
    }
  }, [visible]);

  useEffect(() => {
    if (!editorVisible && dictationRef.current.mode === 'editor') {
      stopEditorDictation(false);
    }
  }, [editorVisible]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' && (dictationRef.current.active || dictationRef.current.starting || dictationRef.current.holding)) {
        stopEditorDictation(dictationRef.current.mode === 'quick');
      }
    });
    return () => {
      sub.remove();
      stopEditorDictation(false);
    };
  }, []);

  const startHoldDictation = async (mode = 'editor') => {
    if (dictationRef.current.active || dictationRef.current.starting) {
      stopEditorDictation(false);
    }
    dictationRef.current.holding = true;
    dictationRef.current.starting = true;
    dictationRef.current.mode = mode;
    dictationRef.current.quickText = '';
    dictationRef.current.lastRaw = '';
    setQuickVoicePreview('');

    try {
      const { ExpoSpeechRecognitionModule } = require('expo-speech-recognition');
      let perm = await ExpoSpeechRecognitionModule?.getPermissionsAsync?.();
      if (!perm?.granted) {
        perm = await ExpoSpeechRecognitionModule?.requestPermissionsAsync?.();
        if (!perm?.granted) {
          stopEditorDictation(false);
          Alert.alert('Нужен доступ к микрофону', 'Разрешите доступ к микрофону и распознаванию речи в настройках.');
          return;
        }
        // Permission dialog stole focus/touch; tell the user plainly what to do next
        if (!dictationRef.current.holding) {
          stopEditorDictation(false);
          showVoiceToast('Микрофон разрешён — удерживайте кнопку ещё раз');
          return;
        }
      }

      if (!dictationRef.current.holding) {
        stopEditorDictation(false);
        return;
      }

      if (mode === 'editor') {
        let targetId = activeSelection.blockId;
        let baseText = '';
        setBlocks((prev) => {
          const currentTarget =
            prev.find((b) => b.id === targetId && b.type === 'text') ||
            [...prev].reverse().find((b) => b.type === 'text');
          if (currentTarget) {
            targetId = currentTarget.id;
            baseText = currentTarget.text || '';
            dictationRef.current.targetBlockId = targetId;
            dictationRef.current.baseText = baseText;
            return prev;
          }
          const newBlk = { id: `b-voice-${Date.now()}`, type: 'text', text: '', checked: false };
          targetId = newBlk.id;
          dictationRef.current.targetBlockId = targetId;
          dictationRef.current.baseText = '';
          return [...prev, newBlk];
        });
      }

      (dictationRef.current.subs || []).forEach((s) => s?.remove?.());
      const subStart = ExpoSpeechRecognitionModule.addListener?.('start', () => {
        dictationRef.current.active = true;
        dictationRef.current.starting = false;
        setNbVoiceListening(true);
      });
      const subResult = ExpoSpeechRecognitionModule.addListener?.('result', (ev) => {
        if (!dictationRef.current.active && !dictationRef.current.starting) return;
        const txt = (ev?.results?.[0]?.transcript || '').trim();
        if (!txt) return;
        // Android 13+ may emit several segments per continuous session; keep the whole dictation
        // instead of letting the last segment overwrite the previous ones.
        const prevRaw = dictationRef.current.lastRaw || '';
        const nextRaw = !prevRaw
          ? txt
          : txt.toLowerCase().startsWith(prevRaw.toLowerCase())
          ? txt
          : `${prevRaw} ${txt}`.trim();
        dictationRef.current.lastRaw = nextRaw;
        if (dictationRef.current.mode === 'quick') {
          dictationRef.current.quickText = nextRaw;
          setQuickVoicePreview(nextRaw);
          return;
        }
        const { targetBlockId, baseText: base } = dictationRef.current;
        const separator = !base ? '' : /[\s\n]$/.test(base) ? '' : ' ';
        const combined = `${base}${separator}${nextRaw}`;
        setBlocks((prev) =>
          prev.map((b) => (b.id === targetBlockId ? { ...b, text: combined } : b))
        );
      });
      const subEnd = ExpoSpeechRecognitionModule.addListener?.('end', () => {
        stopEditorDictation(dictationRef.current.mode === 'quick');
      });
      const subErr = ExpoSpeechRecognitionModule.addListener?.('error', () => {
        const wasQuick = dictationRef.current.mode === 'quick';
        const hadText = Boolean((dictationRef.current.quickText || '').trim());
        stopEditorDictation(wasQuick);
        if (wasQuick && !hadText) {
          showVoiceToast('Не удалось распознать речь — попробуйте ещё раз');
        }
      });
      dictationRef.current.subs = [subStart, subResult, subEnd, subErr].filter(Boolean);

      dictationRef.current.active = true;
      dictationRef.current.starting = false;
      setNbVoiceListening(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      ExpoSpeechRecognitionModule.start({ lang: 'ru-RU', interimResults: true, continuous: true });
    } catch {
      stopEditorDictation(false);
      Alert.alert('Голосовой ввод недоступен', 'Проверьте поддержку распознавания речи на устройстве.');
    }
  };

  const releaseHoldDictation = (mode = 'editor') => {
    if (!dictationRef.current.holding && !dictationRef.current.active && !dictationRef.current.starting) return;
    dictationRef.current.holding = false;
    try {
      const { ExpoSpeechRecognitionModule } = require('expo-speech-recognition');
      ExpoSpeechRecognitionModule?.stop?.();
    } catch {}
    if (dictationRef.current.saveTimer) clearTimeout(dictationRef.current.saveTimer);
    dictationRef.current.saveTimer = setTimeout(() => {
      stopEditorDictation(mode === 'quick');
    }, 350);
  };

  useEffect(() => {
    if (visible && initialOpenNoteId) {
      const target = notes.find((n) => n.id === initialOpenNoteId);
      if (target) {
        openEditor(target);
      }
      if (onClearInitialOpenNote) onClearInitialOpenNote();
    }
  }, [visible, initialOpenNoteId]);

  const goToPage = (pageIndex) => {
    setNbPage(pageIndex);
    setSelectedIds([]);
    setSelectedFolderIds([]);
    pagerRef.current?.scrollTo({ x: pageIndex * SCREEN_WIDTH, animated: true });
  };

  const allTags = useMemo(() => {
    const set = new Set();
    notes.forEach((n) => (n.tags || []).forEach((t) => set.add(t.toLowerCase())));
    return Array.from(set).sort();
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const list = notes.filter((n) => {
      if (activeFolderId !== 'all' && n.folderId !== activeFolderId) return false;
      if (activeTagFilter && !(n.tags || []).some((t) => t.toLowerCase() === activeTagFilter)) {
        return false;
      }
      return matchesNotebookQuery(n, searchQuery);
    });
    return [...list].sort((a, b) => {
      const pd = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
      if (pd !== 0) return pd;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [notes, activeFolderId, activeTagFilter, searchQuery]);

  const filteredPageFolders = useMemo(() => {
    const q = folderPageSearch.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter((f) => (f.name || '').toLowerCase().includes(q));
  }, [folders, folderPageSearch]);

  const filteredDrawerFolders = useMemo(() => {
    const q = drawerFolderSearch.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter((f) => (f.name || '').toLowerCase().includes(q));
  }, [folders, drawerFolderSearch]);

  const getFolderById = (id) => folders.find((f) => f.id === id);

  const filteredBatchFolders = useMemo(() => {
    const q = batchFolderSearch.trim().toLowerCase();
    if (!q) return folders;
    return folders.filter((f) => (f.name || '').toLowerCase().includes(q));
  }, [folders, batchFolderSearch]);

  const selectedNotesTags = useMemo(() => {
    const set = new Set(selectedIds);
    const tSet = new Set();
    notes.forEach((n) => {
      if (set.has(n.id)) (n.tags || []).forEach((t) => tSet.add(t.toLowerCase()));
    });
    return Array.from(tSet).sort();
  }, [notes, selectedIds]);

  const triggerUndo = (payload) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoData(payload);
    undoTimerRef.current = setTimeout(() => setUndoData(null), 5000);
  };

  const handleUndo = () => {
    if (!undoData) return;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    if (undoData.type === 'folders') {
      if (onRestoreFolders && undoData.snapshot) onRestoreFolders(undoData.snapshot);
    } else if (Array.isArray(undoData.removed)) {
      onSaveNotes([...undoData.removed, ...notes]);
    }
    setUndoData(null);
  };

  const openEditor = (note = null) => {
    setDrawerOpen(false);
    setDrawerFolderSearch('');
    if (note) {
      setEditingNote(note);
      setTitle(note.title || '');
      setBlocks(normalizeNoteBlocks(note));
      setFolderId(note.folderId || 'inbox');
      setTags(note.tags || []);
    } else {
      setEditingNote(null);
      setTitle('');
      setBlocks([{ id: `b-${Date.now()}`, type: 'text', text: '', checked: false }]);
      setFolderId(activeFolderId !== 'all' ? activeFolderId : 'inbox');
      setTags(activeTagFilter ? [activeTagFilter] : []);
    }
    setTagInput('');
    setActiveSelection({ blockId: null, start: 0, end: 0 });
    todoSelectionRef.current = {};
    setEditorVisible(true);
  };

  const handleSaveEditor = () => {
    stopEditorDictation();
    const hasContent =
      title.trim().length > 0 ||
      blocks.some((b) => (b.text || '').trim().length > 0 || b.type === 'todo');
    if (!hasContent) {
      setEditorVisible(false);
      return;
    }

    const synced = syncFieldsFromBlocks(blocks);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (editingNote) {
      onSaveNotes(
        notes.map((n) =>
          n.id === editingNote.id
            ? {
                ...n,
                title: title.trim() || 'Без названия',
                blocks: synced.blocks,
                body: synced.body,
                todos: synced.todos,
                tags,
                folderId,
              }
            : n
        )
      );
    } else {
      onSaveNotes([
        {
          id: `nb-${Date.now()}`,
          title: title.trim() || 'Новая заметка',
          blocks: synced.blocks,
          body: synced.body,
          todos: synced.todos,
          tags,
          folderId,
          pinned: false,
          pinnedOrder: 0,
          createdAt: Date.now(),
        },
        ...notes,
      ]);
    }
    setEditorVisible(false);
  };

  // Convert selected sentence in-place inside its exact text block into inline checkbox(es)
  const handleMakeCheckboxFromSelection = () => {
    const { blockId, start: rawS, end: rawE } = activeSelection;
    if (!blockId) return;
    const start = Math.min(rawS, rawE);
    const end = Math.max(rawS, rawE);
    if (end <= start) return;

    const targetIndex = blocks.findIndex((b) => b.id === blockId && b.type === 'text');
    if (targetIndex === -1) return;

    const targetBlock = blocks[targetIndex];
    const selectedText = (targetBlock.text || '').slice(start, end).trim();
    if (!selectedText) return;

    const sentences = selectedText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length === 0) return;

    const before = targetBlock.text.slice(0, start).replace(/[ \t\n]+$/, '');
    const after = targetBlock.text.slice(end).replace(/^[ \t\n]+/, '');
    const now = Date.now();

    const replacement = [];
    if (before) {
      replacement.push({ id: `b-pre-${now}`, type: 'text', text: before, checked: false });
    }
    sentences.forEach((txt, idx) => {
      replacement.push({ id: `b-td-${now}-${idx}`, type: 'todo', text: txt, checked: false });
    });
    if (after) {
      replacement.push({ id: `b-post-${now}`, type: 'text', text: after, checked: false });
    } else if (targetIndex === blocks.length - 1) {
      // Keep a trailing text field so user can continue writing normal text below
      replacement.push({ id: `b-tail-${now}`, type: 'text', text: '', checked: false });
    }

    const next = [
      ...blocks.slice(0, targetIndex),
      ...replacement,
      ...blocks.slice(targetIndex + 1),
    ];
    setBlocks(mergeAdjacentTextBlocks(next));
    setActiveSelection({ blockId: null, start: 0, end: 0 });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleRevertTodoToText = (blockId) => {
    const next = blocks.map((b) =>
      b.id === blockId ? { ...b, type: 'text', checked: false } : b
    );
    setBlocks(mergeAdjacentTextBlocks(next));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleDeleteNote = (id) => {
    const removed = notes.filter((n) => n.id === id);
    onSaveNotes(notes.filter((n) => n.id !== id));
    if (removed.length > 0) triggerUndo({ type: 'notes', removed });
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleFolderSelect = (id) => {
    setSelectedFolderIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePinSelected = () => {
    const set = new Set(selectedIds);
    const allPinned = notes.filter((n) => set.has(n.id)).every((n) => n.pinned);
    onSaveNotes(notes.map((n) => (set.has(n.id) ? { ...n, pinned: !allPinned } : n)));
    setSelectedIds([]);
  };

  const handleDeleteSelected = () => {
    const set = new Set(selectedIds);
    const removed = notes.filter((n) => set.has(n.id));
    onSaveNotes(notes.filter((n) => !set.has(n.id)));
    setSelectedIds([]);
    if (removed.length > 0) triggerUndo({ type: 'notes', removed });
  };

  const handleRenameSelectedFolder = () => {
    if (selectedFolderIds.length !== 1) return;
    const target = folders.find((f) => f.id === selectedFolderIds[0]);
    setSelectedFolderIds([]);
    if (target && onRenameFolder) onRenameFolder(target);
  };

  const handleToggleSelectAllNotes = () => {
    const visibleIds = filteredNotes.map((n) => n.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : visibleIds);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleToggleSelectAllFolders = () => {
    const visibleIds = filteredPageFolders.map((f) => f.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedFolderIds.includes(id));
    setSelectedFolderIds(allSelected ? [] : visibleIds);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleMoveSelectedToFolder = (targetFolderId) => {
    const set = new Set(selectedIds);
    onSaveNotes(notes.map((n) => (set.has(n.id) ? { ...n, folderId: targetFolderId } : n)));
    setBatchFolderModalOpen(false);
    setBatchFolderSearch('');
    setSelectedIds([]);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleDeleteSelectedFolders = () => {
    if (selectedFolderIds.length === 0) return;
    if (onDeleteFolders) {
      const snapshot = onDeleteFolders(selectedFolderIds);
      if (selectedFolderIds.includes(activeFolderId)) {
        setActiveFolderId('all');
      }
      if (snapshot && snapshot.deletedFolders && snapshot.deletedFolders.length > 0) {
        triggerUndo({ type: 'folders', snapshot });
      }
    }
    setSelectedFolderIds([]);
  };

  const handleApplyBatchTag = (tagToApply) => {
    const clean = (tagToApply || batchTagInput).trim().replace(/^#/, '').toLowerCase();
    if (!clean) return;
    const set = new Set(selectedIds);
    onSaveNotes(
      notes.map((n) => {
        if (!set.has(n.id)) return n;
        const nextTags = Array.from(new Set([...(n.tags || []), clean]));
        return { ...n, tags: nextTags };
      })
    );
    setBatchTagInput('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleRemoveBatchTag = (tagToRemove) => {
    const set = new Set(selectedIds);
    onSaveNotes(
      notes.map((n) => {
        if (!set.has(n.id)) return n;
        return { ...n, tags: (n.tags || []).filter((t) => t.toLowerCase() !== tagToRemove) };
      })
    );
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  };

  const handleResizeNote = (noteId, wide) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onSaveNotes(notes.map((n) => (n.id === noteId ? { ...n, wide: Boolean(wide) } : n)));
  };

  const handleAddEditorTag = (custom) => {
    const clean = (custom || tagInput).trim().replace(/^#/, '').toLowerCase();
    if (clean && !tags.includes(clean)) setTags([...tags, clean]);
    setTagInput('');
  };

  const hasDeletableSelectedFolder = selectedFolderIds.some((id) => {
    const f = getFolderById(id);
    return f && !f.isSystem;
  });

  const activeTextBlock = blocks.find((b) => b.id === activeSelection.blockId && b.type === 'text');
  const selectedText = activeTextBlock
    ? (activeTextBlock.text || '')
        .slice(
          Math.min(activeSelection.start, activeSelection.end),
          Math.max(activeSelection.start, activeSelection.end)
        )
        .trim()
    : '';
  const hasSelection = selectedText.length > 0;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <StatusBar style="dark" translucent backgroundColor="transparent" />
        {isSelectionMode ? (
          nbPage === 1 ? (
            <View style={styles.selectionHeader}>
              <View style={styles.selectionLeft}>
                <TouchableOpacity onPress={() => setSelectedFolderIds([])} style={styles.iconBtn}>
                  <Ionicons name="close" size={19} color={COLORS.ink} />
                </TouchableOpacity>
                <Text style={styles.selectionTitle}>Выбрано: {selectedFolderIds.length}</Text>
              </View>
              <View style={styles.headerActions}>
                <TouchableOpacity onPress={handleToggleSelectAllFolders} style={styles.iconBtn}>
                  <Ionicons name="checkmark-done-outline" size={18} color={COLORS.ink} />
                </TouchableOpacity>
                {selectedFolderIds.length === 1 ? (
                  <TouchableOpacity onPress={handleRenameSelectedFolder} style={styles.actionPill}>
                    <Ionicons name="pencil-outline" size={14} color={COLORS.primary} />
                    <Text style={styles.actionPillText}>Изменить</Text>
                  </TouchableOpacity>
                ) : null}
                {hasDeletableSelectedFolder ? (
                  <TouchableOpacity onPress={handleDeleteSelectedFolders} style={styles.deleteBtn}>
                    <Ionicons name="trash-outline" size={17} color={COLORS.danger} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : (
            <View style={styles.selectionHeader}>
              <View style={styles.selectionLeft}>
                <TouchableOpacity onPress={() => setSelectedIds([])} style={styles.iconBtn}>
                  <Ionicons name="close" size={19} color={COLORS.ink} />
                </TouchableOpacity>
                <Text style={styles.selectionTitle}>Выбрано: {selectedIds.length}</Text>
              </View>
              <View style={styles.headerActions}>
                <TouchableOpacity onPress={handleToggleSelectAllNotes} style={styles.iconBtn}>
                  <Ionicons name="checkmark-done-outline" size={18} color={COLORS.ink} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setBatchFolderSearch('');
                    setBatchFolderModalOpen(true);
                  }}
                  style={styles.iconBtn}
                >
                  <Ionicons name="folder-outline" size={17} color={COLORS.ink} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setBatchTagModalOpen(true)}
                  style={styles.actionPill}
                >
                  <Ionicons name="pricetag-outline" size={14} color={COLORS.primary} />
                  <Text style={styles.actionPillText}>Теги</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handlePinSelected} style={styles.iconBtn}>
                  <Ionicons name="pin-outline" size={17} color={COLORS.primary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={handleDeleteSelected} style={styles.deleteBtn}>
                  <Ionicons name="trash-outline" size={17} color={COLORS.danger} />
                </TouchableOpacity>
              </View>
            </View>
          )
        ) : (
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
                <Ionicons name="arrow-back" size={19} color={COLORS.ink} />
              </TouchableOpacity>
              <View>
                <Text style={styles.logo}>Блокнот</Text>
                {activeTagFilter ? (
                  <Text style={styles.subtitle}>#{activeTagFilter}</Text>
                ) : null}
              </View>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={() => (nbPage === 1 ? onOpenNewFolder() : openEditor(null))}
                style={styles.addBtn}
              >
                <Ionicons name="add" size={21} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Horizontal 2-Page Pager: Page 0 (Мысли) <-> Page 1 (Папки по свайпу влево) */}
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onMomentumScrollEnd={(e) => {
            const p = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
            if (p !== nbPage) {
              setNbPage(p);
              setSelectedIds([]);
              setSelectedFolderIds([]);
            }
          }}
        >
          {/* PAGE 0: Notebook Notes */}
          <View style={{ width: SCREEN_WIDTH, flex: 1 }}>
            <View style={styles.searchWrap}>
              <Ionicons name="search-outline" size={17} color={COLORS.inkSoft} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Поиск"
                placeholderTextColor={COLORS.inkSoft}
                style={styles.searchInput}
                returnKeyType="search"
              />
              {searchQuery || activeTagFilter ? (
                <TouchableOpacity
                  onPress={() => {
                    setSearchQuery('');
                    setActiveTagFilter(null);
                  }}
                >
                  <Ionicons name="close-circle" size={17} color={COLORS.inkSoft} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.folderFilterWrap}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.folderFilterScroll}>
                <TouchableOpacity
                  onPress={() => setActiveFolderId('all')}
                  style={[styles.filterChip, activeFolderId === 'all' && styles.filterChipActive]}
                >
                  <Text style={[styles.filterChipText, activeFolderId === 'all' && styles.filterChipTextActive]}>
                    Все
                  </Text>
                </TouchableOpacity>
                {folders.map((f) => {
                  const active = activeFolderId === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      onPress={() => setActiveFolderId(f.id)}
                      onLongPress={() => onFolderMenu(f)}
                      style={[styles.filterChip, active && styles.filterChipActive]}
                    >
                      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                        {f.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.mainScroll} showsVerticalScrollIndicator={false}>
              {filteredNotes.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="document-text-outline" size={30} color={COLORS.inkSoft} />
                  <Text style={styles.emptyTitle}>Пусто</Text>
                  <Text style={styles.emptySubtitle}>
                    Нажмите +, чтобы записать мысль
                  </Text>
                </View>
              ) : (
                <View style={styles.gridWrap}>
                  {filteredNotes.map((note) => {
                    const selected = selectedIds.includes(note.id);
                    const folder = getFolderById(note.folderId);
                    const noteBlocks = normalizeNoteBlocks(note).filter(
                      (b) => b.type === 'todo' || (b.text || '').trim().length > 0
                    );

                    const card = (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => (isNoteSelectionMode ? toggleSelect(note.id) : openEditor(note))}
                        onLongPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                          toggleSelect(note.id);
                        }}
                        delayLongPress={360}
                        style={[styles.card, selected && styles.cardSelected]}
                      >
                        <View style={styles.cardTop}>
                          <Text numberOfLines={2} style={styles.cardTitle}>
                            {note.title || 'Без названия'}
                          </Text>
                          {note.pinned ? <Ionicons name="pin" size={12} color={COLORS.primary} /> : null}
                        </View>

                        <View style={styles.cardBlocksWrap}>
                          {noteBlocks.slice(0, 4).map((blk) =>
                            blk.type === 'todo' ? (
                              <TouchableOpacity
                                key={blk.id}
                                onPress={() => {
                                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                  onSaveNotes(
                                    notes.map((n) => {
                                      if (n.id !== note.id) return n;
                                      const nextBlocks = normalizeNoteBlocks(n).map((x) =>
                                        x.id === blk.id ? { ...x, checked: !x.checked } : x
                                      );
                                      const synced = syncFieldsFromBlocks(nextBlocks);
                                      return { ...n, ...synced };
                                    })
                                  );
                                }}
                                style={styles.cardTodoRow}
                              >
                                <Ionicons
                                  name={blk.checked ? 'checkbox' : 'square-outline'}
                                  size={14}
                                  color={blk.checked ? COLORS.primary : COLORS.inkMuted}
                                />
                                <Text
                                  numberOfLines={1}
                                  style={[styles.cardTodoText, blk.checked && styles.cardTodoDone]}
                                >
                                  {blk.text}
                                </Text>
                              </TouchableOpacity>
                            ) : (
                              <Text key={blk.id} numberOfLines={2} style={styles.cardBody}>
                                {blk.text}
                              </Text>
                            )
                          )}
                        </View>

                        <View style={styles.cardFooter}>
                          {note.tags && note.tags.length > 0 ? (
                            <View style={styles.tagsWrap}>
                              {note.tags.slice(0, 3).map((tg) => (
                                <Text key={tg} style={styles.tagText}>#{tg}</Text>
                              ))}
                            </View>
                          ) : null}
                          {folder ? (
                            <Text numberOfLines={1} style={styles.folderMiniText}>
                              {folder.name}
                            </Text>
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    );

                    if (selected && selectedIds.length === 1) {
                      return (
                        <ResizableNoteCard
                          key={note.id}
                          wide={Boolean(note.wide)}
                          onCommit={(nextWide) => handleResizeNote(note.id, nextWide)}
                        >
                          {card}
                        </ResizableNoteCard>
                      );
                    }

                    return (
                      <View
                        key={note.id}
                        style={[
                          styles.cardSlot,
                          { width: note.wide ? NOTEBOOK_FULL_WIDTH : NOTEBOOK_HALF_WIDTH },
                        ]}
                      >
                        {card}
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>
          </View>

          {/* PAGE 1: Notebook Folders (Swipe Left) */}
          <View style={{ width: SCREEN_WIDTH, flex: 1 }}>
            <View style={styles.searchWrap}>
              <Ionicons name="search-outline" size={17} color={COLORS.inkSoft} />
              <TextInput
                value={folderPageSearch}
                onChangeText={setFolderPageSearch}
                placeholder="Поиск папок"
                placeholderTextColor={COLORS.inkSoft}
                style={styles.searchInput}
                returnKeyType="search"
              />
              {folderPageSearch ? (
                <TouchableOpacity onPress={() => setFolderPageSearch('')}>
                  <Ionicons name="close-circle" size={17} color={COLORS.inkSoft} />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.folderSectionHeader}>
              <Text style={styles.folderSectionTitle}>Папки</Text>
              <TouchableOpacity onPress={onOpenNewFolder}>
                <Text style={styles.folderSectionAction}>+ Папка</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.mainScroll} showsVerticalScrollIndicator={false}>
              {filteredPageFolders.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="folder-open-outline" size={30} color={COLORS.inkSoft} />
                  <Text style={styles.emptyTitle}>Папки не найдены</Text>
                  <Text style={styles.emptySubtitle}>Попробуйте другой запрос или создайте новую папку</Text>
                </View>
              ) : (
                <View style={styles.gridWrap}>
                  {filteredPageFolders.map((folder) => {
                    const count = notes.filter((n) => n.folderId === folder.id).length;
                    const selected = selectedFolderIds.includes(folder.id);
                    const iconName =
                      folder.icon === 'tray-full-outline' ? 'file-tray-outline' : folder.icon || 'folder-outline';
                    return (
                      <TouchableOpacity
                        key={folder.id}
                        activeOpacity={0.85}
                        onPress={() => {
                          if (isFolderSelectionMode) {
                            toggleFolderSelect(folder.id);
                          } else {
                            setActiveFolderId(folder.id);
                            goToPage(0);
                          }
                        }}
                        onLongPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                          toggleFolderSelect(folder.id);
                        }}
                        delayLongPress={360}
                        style={[styles.folderTile, selected && styles.cardSelected]}
                      >
                        <View style={styles.folderTileTop}>
                          <View style={styles.folderIconWrap}>
                            <Ionicons name={iconName} size={18} color={COLORS.ink} />
                          </View>
                          <Text style={styles.folderTileCount}>{count}</Text>
                        </View>
                        <Text numberOfLines={1} style={styles.folderTileName}>
                          {folder.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </ScrollView>
          </View>
        </ScrollView>

        {!editorVisible && nbPage === 0 && !isSelectionMode ? (
          <>
            <DictationWaveOverlay
              visible={nbVoiceListening && !editorVisible}
              onStop={() => stopEditorDictation(true)}
              label="Слушаю… отпустите, чтобы сохранить"
              previewText={quickVoicePreview}
            />
            <TouchableOpacity
              activeOpacity={0.85}
              onPressIn={() => startHoldDictation('quick')}
              onPressOut={() => releaseHoldDictation('quick')}
              style={[styles.micFabMain, nbVoiceListening && styles.micFabEditorActive]}
            >
              <Ionicons name="mic" size={23} color="#FFFFFF" />
            </TouchableOpacity>
          </>
        ) : null}

        {/* Bottom Page Switcher */}
        <View style={styles.bottomDotsWrap} pointerEvents="box-none">
          <View style={styles.bottomDots}>
            <TouchableOpacity
              onPress={() => goToPage(0)}
              style={[styles.pagePill, nbPage === 0 && styles.pagePillActive]}
            >
              <Text style={[styles.pagePillText, nbPage === 0 && styles.pagePillTextActive]}>
                Мысли
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => goToPage(1)}
              style={[styles.pagePill, nbPage === 1 && styles.pagePillActive]}
            >
              <Text style={[styles.pagePillText, nbPage === 1 && styles.pagePillTextActive]}>
                Папки
              </Text>
            </TouchableOpacity>
          </View>
        </View>


        {undoData ? (
          <View style={styles.undoToast}>
            <Text style={styles.undoText}>
              Удалено ({undoData.type === 'folders' ? undoData.snapshot?.deletedFolders?.length || 0 : undoData.removed?.length || 0})
            </Text>
            <TouchableOpacity onPress={handleUndo}>
              <Text style={styles.undoBtnText}>Отменить</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {voiceToast ? (
          <View style={[styles.undoToast, styles.voiceToast]}>
            <Text style={styles.undoText}>{voiceToast}</Text>
          </View>
        ) : null}

        {/* Top-Right Three-Lines Dropdown (Tags, Folders & Pin to Widget) */}
        <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
          <TouchableOpacity activeOpacity={1} onPress={() => setDrawerOpen(false)} style={styles.drawerBackdrop}>
            <TouchableOpacity activeOpacity={1} style={styles.drawerPanel}>
              <View style={styles.drawerHeader}>
                <Text style={styles.drawerTitle}>Теги и папки</Text>
                <TouchableOpacity onPress={() => setDrawerOpen(false)}>
                  <Ionicons name="close" size={19} color={COLORS.inkMuted} />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
                {editorVisible && editingNote && onPinToWidget ? (
                  <TouchableOpacity
                    onPress={() => {
                      onPinToWidget(editingNote.id);
                      setDrawerOpen(false);
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                    }}
                    style={[
                      styles.drawerPinBtn,
                      pinnedWidgetNoteId === editingNote.id && styles.drawerPinBtnActive,
                    ]}
                  >
                    <Ionicons
                      name={pinnedWidgetNoteId === editingNote.id ? 'checkmark-circle' : 'albums-outline'}
                      size={16}
                      color={COLORS.primary}
                    />
                    <Text style={styles.drawerPinBtnText}>
                      {pinnedWidgetNoteId === editingNote.id ? 'Закреплено на виджете' : 'Закрепить на виджете'}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {editorVisible ? (
                  <View style={styles.drawerSection}>
                    <Text style={styles.drawerLabel}>Теги этой заметки</Text>
                    <View style={styles.drawerTagRow}>
                      <TextInput
                        value={tagInput}
                        onChangeText={setTagInput}
                        onSubmitEditing={() => handleAddEditorTag()}
                        placeholder="#тег"
                        placeholderTextColor={COLORS.inkSoft}
                        autoCapitalize="none"
                        style={styles.drawerTagInput}
                      />
                      <TouchableOpacity onPress={() => handleAddEditorTag()} style={styles.drawerAddBtn}>
                        <Ionicons name="add" size={18} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                    <View style={styles.drawerChipsWrap}>
                      {tags.map((t) => (
                        <TouchableOpacity
                          key={t}
                          onPress={() => setTags(tags.filter((x) => x !== t))}
                          style={styles.drawerTagChipActive}
                        >
                          <Text style={styles.drawerTagChipActiveText}>#{t} ×</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ) : null}

                <View style={styles.drawerSection}>
                  <Text style={styles.drawerLabel}>Фильтр по тегам</Text>
                  {allTags.length === 0 ? (
                    <Text style={styles.drawerEmpty}>Тегов пока нет</Text>
                  ) : (
                    <View style={styles.drawerChipsWrap}>
                      {allTags.map((tg) => {
                        const active = activeTagFilter === tg;
                        return (
                          <TouchableOpacity
                            key={tg}
                            onPress={() => {
                              if (editorVisible) {
                                handleAddEditorTag(tg);
                              } else {
                                setActiveTagFilter(active ? null : tg);
                                setDrawerOpen(false);
                              }
                            }}
                            style={[styles.drawerTagChip, active && styles.drawerTagChipActive]}
                          >
                            <Text style={[styles.drawerTagChipText, active && styles.drawerTagChipActiveText]}>
                              #{tg}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>

                <View style={styles.drawerSection}>
                  <View style={styles.drawerLabelRow}>
                    <Text style={styles.drawerLabel}>Папки</Text>
                    <TouchableOpacity
                      onPress={() => {
                        setDrawerOpen(false);
                        onOpenNewFolder();
                      }}
                    >
                      <Text style={styles.drawerLink}>+ Папка</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.drawerSearchRow}>
                    <Ionicons name="search-outline" size={14} color={COLORS.inkSoft} />
                    <TextInput
                      value={drawerFolderSearch}
                      onChangeText={setDrawerFolderSearch}
                      placeholder="Поиск папки..."
                      placeholderTextColor={COLORS.inkSoft}
                      style={styles.drawerSearchInput}
                    />
                    {drawerFolderSearch ? (
                      <TouchableOpacity onPress={() => setDrawerFolderSearch('')}>
                        <Ionicons name="close-circle" size={14} color={COLORS.inkSoft} />
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {filteredDrawerFolders.length === 0 ? (
                    <Text style={styles.drawerEmpty}>Папки не найдены</Text>
                  ) : (
                    filteredDrawerFolders.map((f) => (
                      <TouchableOpacity
                        key={f.id}
                        onPress={() => {
                          if (editorVisible) {
                            setFolderId(f.id);
                          } else {
                            setActiveFolderId(f.id);
                            goToPage(0);
                          }
                          setDrawerOpen(false);
                        }}
                        onLongPress={() => {
                          setDrawerOpen(false);
                          onFolderMenu(f);
                        }}
                        style={[
                          styles.drawerFolderRow,
                          (editorVisible ? folderId === f.id : activeFolderId === f.id) && styles.drawerFolderActive,
                        ]}
                      >
                        <Ionicons name="folder-outline" size={16} color={COLORS.inkMuted} />
                        <Text style={styles.drawerFolderText}>{f.name}</Text>
                      </TouchableOpacity>
                    ))
                  )}
                </View>
              </ScrollView>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* Batch Tag Modal (Add + Remove tags) */}
        <Modal visible={batchTagModalOpen} transparent animationType="fade" onRequestClose={() => setBatchTagModalOpen(false)}>
          <View style={styles.batchBackdrop}>
            <View style={styles.batchCard}>
              <Text style={styles.batchTitle}>Теги выбранных ({selectedIds.length})</Text>
              {selectedNotesTags.length > 0 ? (
                <View style={{ marginBottom: 12 }}>
                  <Text style={[styles.drawerLabel, { marginBottom: 6 }]}>Убрать тег</Text>
                  <View style={styles.drawerChipsWrap}>
                    {selectedNotesTags.map((tg) => (
                      <TouchableOpacity
                        key={tg}
                        onPress={() => handleRemoveBatchTag(tg)}
                        style={styles.drawerTagChipActive}
                      >
                        <Text style={styles.drawerTagChipActiveText}>#{tg} ×</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}
              <Text style={[styles.drawerLabel, { marginBottom: 6 }]}>Добавить тег</Text>
              <View style={styles.drawerTagRow}>
                <TextInput
                  value={batchTagInput}
                  onChangeText={setBatchTagInput}
                  onSubmitEditing={() => handleApplyBatchTag()}
                  placeholder="Например: идеи"
                  placeholderTextColor={COLORS.inkSoft}
                  autoCapitalize="none"
                  autoFocus
                  style={styles.drawerTagInput}
                />
                <TouchableOpacity onPress={() => handleApplyBatchTag()} style={styles.drawerAddBtn}>
                  <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
              {allTags.length > 0 ? (
                <View style={[styles.drawerChipsWrap, { marginTop: 10 }]}>
                  {allTags.slice(0, 8).map((tg) => (
                    <TouchableOpacity
                      key={tg}
                      onPress={() => handleApplyBatchTag(tg)}
                      style={styles.drawerTagChip}
                    >
                      <Text style={styles.drawerTagChipText}>#{tg}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              <TouchableOpacity onPress={() => setBatchTagModalOpen(false)} style={styles.batchCancel}>
                <Text style={styles.batchCancelText}>Готово</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Batch Move to Folder Modal */}
        <Modal visible={batchFolderModalOpen} transparent animationType="fade" onRequestClose={() => setBatchFolderModalOpen(false)}>
          <View style={styles.batchBackdrop}>
            <View style={styles.batchCard}>
              <Text style={styles.batchTitle}>Перенести в папку ({selectedIds.length})</Text>
              <View style={[styles.drawerSearchRow, { marginBottom: 10 }]}>
                <Ionicons name="search-outline" size={14} color={COLORS.inkSoft} />
                <TextInput
                  value={batchFolderSearch}
                  onChangeText={setBatchFolderSearch}
                  placeholder="Поиск папки..."
                  placeholderTextColor={COLORS.inkSoft}
                  style={styles.drawerSearchInput}
                />
              </View>
              <ScrollView style={{ maxHeight: 240 }}>
                {filteredBatchFolders.length === 0 ? (
                  <Text style={styles.drawerEmpty}>Папки не найдены</Text>
                ) : (
                  filteredBatchFolders.map((f) => (
                    <TouchableOpacity
                      key={f.id}
                      onPress={() => handleMoveSelectedToFolder(f.id)}
                      style={styles.drawerFolderRow}
                    >
                      <Ionicons name="folder-outline" size={16} color={COLORS.inkMuted} />
                      <Text style={styles.drawerFolderText}>{f.name}</Text>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
              <TouchableOpacity onPress={() => setBatchFolderModalOpen(false)} style={styles.batchCancel}>
                <Text style={styles.batchCancelText}>Отмена</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Clean Light Obsidian Editor: Inline text + editable checkbox blocks */}
        <Modal visible={editorVisible} animationType="slide" statusBarTranslucent onRequestClose={handleSaveEditor}>
          <KeyboardAvoidingView
            style={styles.editorWrap}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <SafeAreaView style={styles.editorWrap} edges={['top', 'bottom']}>
              <StatusBar style="dark" translucent backgroundColor="transparent" />
              <View style={styles.editorTopBar}>
                <TouchableOpacity onPress={handleSaveEditor} style={styles.iconBtn}>
                  <Ionicons name="arrow-back" size={19} color={COLORS.ink} />
                </TouchableOpacity>
                <View style={styles.headerActions}>
                  {editingNote ? (
                    <TouchableOpacity
                      onPress={() => {
                        handleDeleteNote(editingNote.id);
                        setEditorVisible(false);
                      }}
                      style={styles.deleteBtn}
                    >
                      <Ionicons name="trash-outline" size={17} color={COLORS.danger} />
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    onPress={() => {
                      setDrawerFolderSearch('');
                      setDrawerOpen(true);
                    }}
                    style={styles.iconBtn}
                  >
                    <Ionicons name="menu" size={20} color={COLORS.ink} />
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView
                style={styles.editorScroll}
                contentContainerStyle={styles.editorScrollContent}
                keyboardShouldPersistTaps="handled"
              >
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Заголовок"
                  placeholderTextColor={COLORS.inkSoft}
                  style={styles.obsidianTitle}
                  multiline
                />

                {blocks.map((blk, idx) =>
                  blk.type === 'todo' ? (
                    <View key={blk.id} style={styles.inlineTodoRow}>
                      <TouchableOpacity
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          setBlocks((prev) =>
                            prev.map((x) => (x.id === blk.id ? { ...x, checked: !x.checked } : x))
                          );
                        }}
                        style={styles.inlineTodoCheck}
                      >
                        <Ionicons
                          name={blk.checked ? 'checkbox' : 'square-outline'}
                          size={20}
                          color={blk.checked ? COLORS.primary : COLORS.inkMuted}
                        />
                      </TouchableOpacity>
                      <TextInput
                        value={blk.text}
                        onChangeText={(txt) =>
                          setBlocks((prev) =>
                            prev.map((x) => (x.id === blk.id ? { ...x, text: txt } : x))
                          )
                        }
                        onSelectionChange={(e) => {
                          todoSelectionRef.current[blk.id] = e.nativeEvent.selection;
                        }}
                        onKeyPress={({ nativeEvent }) => {
                          if (nativeEvent.key === 'Backspace') {
                            const sel = todoSelectionRef.current[blk.id] || { start: 0, end: 0 };
                            if ((sel.start === 0 && sel.end === 0) || blk.text.length === 0) {
                              handleRevertTodoToText(blk.id);
                            }
                          }
                        }}
                        placeholder="Пункт списка…"
                        placeholderTextColor={COLORS.inkSoft}
                        multiline
                        style={[styles.inlineTodoInput, blk.checked && styles.cardTodoDone]}
                      />
                    </View>
                  ) : (
                    <TextInput
                      key={blk.id}
                      value={blk.text}
                      onChangeText={(txt) =>
                        setBlocks((prev) =>
                          prev.map((x) => (x.id === blk.id ? { ...x, text: txt } : x))
                        )
                      }
                      onSelectionChange={(e) => {
                        const sel = e.nativeEvent.selection;
                        setActiveSelection({ blockId: blk.id, start: sel.start, end: sel.end });
                      }}
                      placeholder={idx === 0 ? 'Начните писать текст…' : 'Продолжить текст…'}
                      placeholderTextColor={COLORS.inkSoft}
                      multiline
                      textAlignVertical="top"
                      style={[
                        styles.obsidianBody,
                        idx === blocks.length - 1 && { minHeight: 220 },
                      ]}
                    />
                  )
                )}
              </ScrollView>

              {hasSelection ? (
                <View style={styles.selectionActionFloat}>
                  <TouchableOpacity
                    onPress={handleMakeCheckboxFromSelection}
                    style={styles.checkboxToolBtn}
                  >
                    <Ionicons name="checkbox-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.checkboxToolText}>Сделать чек-боксом</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <DictationWaveOverlay
                visible={nbVoiceListening && editorVisible}
                onStop={() => stopEditorDictation(false)}
                label="Слушаю… отпустите, чтобы закончить"
              />

              <TouchableOpacity
                activeOpacity={0.85}
                onPressIn={() => startHoldDictation('editor')}
                onPressOut={() => releaseHoldDictation('editor')}
                style={[styles.micFabEditor, nbVoiceListening && styles.micFabEditorActive]}
              >
                <Ionicons name="mic" size={22} color="#FFFFFF" />
              </TouchableOpacity>
            </SafeAreaView>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  selectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
  },
  selectionLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectionTitle: { fontSize: 13.5, fontWeight: '800', color: COLORS.ink },
  logo: { fontSize: 22, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.5 },
  subtitle: { fontSize: 11, fontWeight: '600', color: COLORS.inkMuted },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 38,
    paddingHorizontal: 11,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#BDD0FF',
  },
  actionPillText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  deleteBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: '#FECDD3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 13,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.ink },
  folderFilterWrap: { marginBottom: 12 },
  folderFilterScroll: { paddingHorizontal: 16, gap: 6 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  filterChipActive: { backgroundColor: COLORS.primarySoft, borderColor: '#BDD0FF' },
  filterChipText: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  filterChipTextActive: { color: COLORS.primary },
  mainScroll: { paddingBottom: 90 },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 16 },
  cardSlot: { marginBottom: 0 },
  resizableCard: { position: 'relative' },
  resizeHandleLeft: {
    position: 'absolute',
    left: -14,
    top: '50%',
    marginTop: -40,
    height: 80,
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  resizeHandleRight: {
    position: 'absolute',
    right: -14,
    top: '50%',
    marginTop: -40,
    height: 80,
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  resizeHandle: {
    width: 20,
    height: 58,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    shadowColor: '#1F2937',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  resizeGrip: {
    width: 3,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: COLORS.primary,
    opacity: 0.85,
  },
  card: {
    width: '100%',
    minHeight: 150,
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
    justifyContent: 'space-between',
  },
  cardSelected: { borderColor: COLORS.primary, borderWidth: 2, backgroundColor: '#F5F8FF' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6, marginBottom: 6 },
  cardTitle: { flex: 1, fontSize: 14.5, fontWeight: '800', color: COLORS.ink, lineHeight: 18 },
  cardBlocksWrap: { gap: 5, marginBottom: 8 },
  cardBody: { fontSize: 12.5, color: COLORS.inkMuted, lineHeight: 17 },
  cardTodoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTodoText: { flex: 1, fontSize: 12, color: COLORS.ink },
  cardTodoDone: { textDecorationLine: 'line-through', color: COLORS.inkSoft },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 'auto' },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, flex: 1 },
  tagText: { fontSize: 10.5, fontWeight: '600', color: COLORS.primary },
  folderMiniText: { fontSize: 10.5, fontWeight: '700', color: COLORS.inkSoft },
  folderSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  folderSectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  folderSectionAction: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  folderTile: {
    width: '48.5%',
    minHeight: 128,
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 12,
    justifyContent: 'space-between',
  },
  folderTileTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  folderIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderTileCount: { fontSize: 14, fontWeight: '800', color: COLORS.inkMuted },
  folderTileName: { fontSize: 15.5, fontWeight: '800', color: COLORS.ink },
  bottomDotsWrap: {
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  bottomDots: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    padding: 4,
    gap: 4,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  pagePill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  pagePillActive: { backgroundColor: COLORS.ink },
  pagePillText: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  pagePillTextActive: { color: '#FFFFFF' },
  emptyBox: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink, marginTop: 10 },
  emptySubtitle: { fontSize: 13, color: COLORS.inkMuted, textAlign: 'center', marginTop: 6 },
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
  voiceToast: { bottom: 112, maxWidth: '92%' },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,20,19,0.28)',
    alignItems: 'flex-end',
    justifyContent: 'flex-start',
    paddingTop: 56,
    paddingRight: 14,
  },
  drawerPanel: {
    width: 268,
    maxHeight: '80%',
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 16,
    gap: 14,
  },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  drawerTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  drawerPinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  drawerPinBtnActive: { backgroundColor: COLORS.primarySoft, borderColor: '#BDD0FF' },
  drawerPinBtnText: { fontSize: 12.5, fontWeight: '700', color: COLORS.primary },
  drawerSection: { gap: 8 },
  drawerLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  drawerLabel: { fontSize: 11, fontWeight: '700', color: COLORS.inkMuted, textTransform: 'uppercase' },
  drawerLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  drawerEmpty: { fontSize: 12, color: COLORS.inkSoft },
  drawerSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 9,
    height: 34,
  },
  drawerSearchInput: { flex: 1, fontSize: 12.5, color: COLORS.ink, padding: 0 },
  drawerTagRow: { flexDirection: 'row', gap: 6 },
  drawerTagInput: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    color: COLORS.ink,
  },
  drawerAddBtn: {
    width: 36,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerChipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  drawerTagChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  drawerTagChipText: { fontSize: 12, fontWeight: '600', color: COLORS.inkMuted },
  drawerTagChipActive: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#BDD0FF',
  },
  drawerTagChipActiveText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  drawerFolderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  drawerFolderActive: { backgroundColor: COLORS.primarySoft },
  drawerFolderText: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.ink },
  batchBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,20,19,0.35)',
    justifyContent: 'center',
    padding: 20,
  },
  batchCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
  },
  batchTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink, marginBottom: 12 },
  batchCancel: { marginTop: 14, alignItems: 'center', paddingVertical: 8 },
  batchCancelText: { fontSize: 13, fontWeight: '700', color: COLORS.inkMuted },
  editorWrap: { flex: 1, backgroundColor: COLORS.surface },
  editorTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  editorScroll: { flex: 1 },
  editorScrollContent: { paddingHorizontal: 22, paddingTop: 10, paddingBottom: 100 },
  obsidianTitle: {
    fontSize: 27,
    fontWeight: '900',
    color: COLORS.ink,
    letterSpacing: -0.6,
    marginBottom: 12,
    padding: 0,
  },
  obsidianBody: {
    fontSize: 16,
    lineHeight: 25,
    color: COLORS.ink,
    padding: 0,
    marginBottom: 4,
  },
  inlineTodoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 4,
  },
  inlineTodoCheck: { paddingTop: 3 },
  inlineTodoInput: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    color: COLORS.ink,
    padding: 0,
  },
  selectionActionFloat: {
    position: 'absolute',
    bottom: 18,
    alignSelf: 'center',
  },
  checkboxToolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 4,
  },
  checkboxToolText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  micFab: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2D5BFF',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    zIndex: 25,
  },
  micFabMain: {
    position: 'absolute',
    right: 18,
    bottom: 76,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2D5BFF',
    shadowOpacity: 0.32,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 7,
    zIndex: 25,
  },
  inlineWavePreview: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '600',
    textAlign: 'center',
    maxWidth: 260,
    lineHeight: 19,
  },
  micFabEditor: {
    position: 'absolute',
    right: 18,
    bottom: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#2D5BFF',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    zIndex: 25,
  },
  micFabEditorActive: {
    backgroundColor: COLORS.danger,
  },
  inlineWaveWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '44%',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
  },
  inlineWavePill: {
    backgroundColor: 'rgba(20, 20, 19, 0.9)',
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  inlineWaveBars: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 30,
  },
  inlineWaveBar: {
    width: 4,
    height: 26,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  inlineWaveLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.88)',
  },
});
