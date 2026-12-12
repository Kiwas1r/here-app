import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Audio } from 'expo-av';
import { COLORS, detectPlatform, extractFirstUrl, suggestFolderForUrl } from '../constants/theme';
import { fetchOgMetadata } from '../utils/ogFetcher';
import { scheduleItemReminder } from '../utils/reminders';

const KIND_OPTIONS = [
  { id: 'link', label: 'Ссылка', icon: 'link-outline' },
  { id: 'photo', label: 'Фото', icon: 'image-outline' },
  { id: 'video', label: 'Видео', icon: 'videocam-outline' },
  { id: 'file', label: 'Файл', icon: 'document-text-outline' },
  { id: 'voice', label: 'Голос', icon: 'mic-outline' },
  { id: 'place', label: 'Место', icon: 'location-outline' },
];

function computeReminderTimestamp(preset) {
  const now = new Date();
  if (preset === '1h') return Date.now() + 3600 * 1000;
  if (preset === 'tonight') {
    const d = new Date(now);
    d.setHours(20, 0, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (preset === 'tomorrow') {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(10, 0, 0, 0);
    return d.getTime();
  }
  return null;
}

export default function AddShareModal({
  visible,
  initialSharedText,
  initialImageUri,
  initialMediaMeta,
  folders,
  availableTags = [],
  defaultFolderId,
  remindersEnabled = true,
  onClose,
  onCreate,
}) {
  const [kind, setKind] = useState('link');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [quote, setQuote] = useState('');
  const [note, setNote] = useState('');
  const [folderId, setFolderId] = useState('inbox');
  const [folderManuallyPicked, setFolderManuallyPicked] = useState(false);
  const [tagsText, setTagsText] = useState('');
  const [ogImage, setOgImage] = useState(null);

  const [mediaUri, setMediaUri] = useState(null);
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [mimeType, setMimeType] = useState('');
  const [durationSec, setDurationSec] = useState(0);
  const [placeName, setPlaceName] = useState('');
  const [address, setAddress] = useState('');
  const [reminderPreset, setReminderPreset] = useState('none');

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const recordingRef = useRef(null);
  const recordTimerRef = useRef(null);

  useEffect(() => {
    if (visible) {
      const raw = initialSharedText || '';
      const foundUrl = extractFirstUrl(raw);
      const leftoverText = foundUrl
        ? raw.replace(foundUrl, '').trim().replace(/^[«"'\s—-]+|[»"'\s—-]+$/g, '')
        : raw.trim();
      const hasSharedQuote = Boolean(foundUrl && leftoverText);

      const metaKind = initialMediaMeta?.kind;
      const inferredKind = metaKind
        ? metaKind
        : initialImageUri
        ? 'photo'
        : foundUrl && /maps\.(google|apple)|2gis|yandex\.\w+\/maps/i.test(foundUrl)
        ? 'place'
        : foundUrl || !leftoverText
        ? 'link'
        : 'note';

      setKind(inferredKind);
      setUrl(foundUrl);
      setTitle(
        initialMediaMeta?.fileName ||
          (hasSharedQuote ? '' : leftoverText && !foundUrl ? leftoverText.split('\n')[0].slice(0, 54) : initialImageUri ? 'Скриншот' : '')
      );
      setQuote('');
      setNote(leftoverText || '');
      setTagsText('');
      setOgImage(initialImageUri || null);
      setMediaUri(initialMediaMeta?.mediaUri || initialImageUri || null);
      setFileName(initialMediaMeta?.fileName || '');
      setFileSize(initialMediaMeta?.fileSize || 0);
      setMimeType(initialMediaMeta?.mimeType || '');
      setDurationSec(initialMediaMeta?.durationSec || 0);
      setPlaceName(inferredKind === 'place' ? leftoverText || 'Сохранённое место' : '');
      setAddress('');
      setReminderPreset('none');
      setFolderManuallyPicked(false);
      setIsRecording(false);
      setRecordSeconds(0);

      const smartFolder = suggestFolderForUrl(foundUrl, folders);
      const initialFolder =
        smartFolder || (defaultFolderId && defaultFolderId !== 'all' ? defaultFolderId : 'inbox');
      setFolderId(initialFolder);
    }
    return () => {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
    };
  }, [visible, initialSharedText, initialImageUri, initialMediaMeta, defaultFolderId, folders]);

  useEffect(() => {
    if (!visible || !url.trim()) return;
    if (!folderManuallyPicked) {
      const smart = suggestFolderForUrl(url, folders);
      if (smart) setFolderId(smart);
    }

    let cancelled = false;
    fetchOgMetadata(url).then((meta) => {
      if (cancelled) return;
      if (meta.image) setOgImage((prev) => prev || meta.image);
      if (meta.title) setTitle((prev) => (prev.trim() ? prev : meta.title));
      if (meta.description) setNote((prev) => (prev.trim() ? prev : meta.description));
    });
    return () => {
      cancelled = true;
    };
  }, [url, visible]);

  const platform = detectPlatform(url);

  const tagSuggestions = useMemo(() => {
    const tokens = tagsText.split(/[\s,]+/);
    const currentToken = (tokens[tokens.length - 1] || '').replace(/^#/, '').toLowerCase();
    const alreadyTyped = new Set(tokens.slice(0, -1).map((t) => t.replace(/^#/, '').toLowerCase()));
    return availableTags
      .filter((tag) => !alreadyTyped.has(tag))
      .filter((tag) => (!currentToken ? true : tag.includes(currentToken)))
      .slice(0, 6);
  }, [tagsText, availableTags]);

  const handleInsertTagSuggestion = (tag) => {
    const parts = tagsText.split(/[\s,]+/).filter(Boolean);
    const hasTrailingSpace = /[\s,]$/.test(tagsText);
    if (!hasTrailingSpace && parts.length > 0) {
      parts[parts.length - 1] = `#${tag}`;
    } else {
      parts.push(`#${tag}`);
    }
    setTagsText(`${parts.join(' ')} `);
  };

  const handlePickImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Нужен доступ к галерее', 'Разрешите доступ к фото в настройках устройства.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      setOgImage(asset.uri);
      setMediaUri(asset.uri);
      if (!title.trim()) setTitle(asset.fileName || 'Фото из галереи');
    }
  };

  const handlePickVideo = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Нужен доступ к галерее', 'Разрешите доступ к медиатеке в настройках.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['videos'],
      quality: 0.8,
    });
    if (!res.canceled && res.assets?.[0]) {
      const asset = res.assets[0];
      setMediaUri(asset.uri);
      setDurationSec(asset.duration ? Math.round(asset.duration / 1000) : 0);
      if (!title.trim()) setTitle(asset.fileName || 'Видео из галереи');
    }
  };

  const handlePickDocument = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!res.canceled && res.assets?.[0]) {
        const asset = res.assets[0];
        setMediaUri(asset.uri);
        setFileName(asset.name || 'Документ');
        setFileSize(asset.size || 0);
        setMimeType(asset.mimeType || 'application/octet-stream');
        if (!title.trim()) setTitle(asset.name || 'Документ');
      }
    } catch {
      Alert.alert('Ошибка', 'Не удалось выбрать файл.');
    }
  };

  const handleToggleVoiceRecord = async () => {
    if (isRecording) {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      setIsRecording(false);
      try {
        await recordingRef.current?.stopAndUnloadAsync();
        const uri = recordingRef.current?.getURI();
        recordingRef.current = null;
        if (uri) {
          setMediaUri(uri);
          setDurationSec(Math.max(1, recordSeconds));
          if (!title.trim()) setTitle(`Голосовая заметка (${recordSeconds} с)`);
        }
      } catch {}
      return;
    }

    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Нужен доступ к микрофону', 'Разрешите запись аудио в настройках.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setRecordSeconds(0);
      setIsRecording(true);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      Alert.alert('Микрофон недоступен', 'Не удалось начать запись.');
    }
  };

  const handleSave = async (silentRecent = false) => {
    const hasContent =
      url.trim() ||
      title.trim() ||
      note.trim() ||
      quote.trim() ||
      ogImage ||
      mediaUri ||
      fileName ||
      placeName.trim() ||
      address.trim();

    if (!hasContent) return;

    const parsedTags = tagsText
      .split(/[\s,]+/)
      .map((t) => t.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);

    const effectiveKind =
      kind === 'link' && !url.trim() && !ogImage ? 'note' : kind;

    const reminderAt = remindersEnabled ? computeReminderTimestamp(reminderPreset) : null;
    const itemId = `item-${Date.now()}`;

    const newItem = {
      id: itemId,
      kind: effectiveKind,
      title:
        title.trim() ||
        placeName.trim() ||
        fileName ||
        (url.trim() ? platform.name : ogImage ? 'Изображение' : 'Новая заметка'),
      url: url.trim(),
      quote: quote.trim(),
      note: note.trim(),
      tags: Array.from(new Set(parsedTags)),
      folderId: silentRecent ? 'inbox' : folderId,
      image: ogImage,
      mediaUri,
      fileName,
      fileSize,
      mimeType,
      durationSec,
      placeName: placeName.trim(),
      address: address.trim(),
      reminderAt,
      reminderNotifId: null,
      read: false,
      archived: false,
      pinned: false,
      isRecent: silentRecent,
      createdAt: Date.now(),
    };

    if (reminderAt) {
      newItem.reminderNotifId = await scheduleItemReminder(newItem, reminderAt);
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onCreate(newItem);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View>
              <Text style={styles.heading}>
                {initialSharedText || initialImageUri ? 'Сохранить в Here!' : 'Новая запись'}
              </Text>
              {url ? (
                <View style={[styles.badge, { backgroundColor: platform.bg }]}>
                  <Ionicons name={platform.icon} size={12} color={platform.color} />
                  <Text style={[styles.badgeText, { color: platform.color }]}>{platform.name}</Text>
                </View>
              ) : null}
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={COLORS.inkMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.kindStrip}>
            {KIND_OPTIONS.map((opt) => {
              const active = kind === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => setKind(opt.id)}
                  style={[styles.kindChip, active && styles.kindChipActive]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={14}
                    color={active ? '#FFFFFF' : COLORS.inkMuted}
                  />
                  <Text style={[styles.kindChipText, active && styles.kindChipTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {kind === 'photo' ? (
              <TouchableOpacity onPress={handlePickImage} style={styles.mediaPickerBtn}>
                <Ionicons name="images-outline" size={20} color={COLORS.primary} />
                <Text style={styles.mediaPickerText}>
                  {ogImage ? 'Выбрать другое фото' : 'Выбрать фото из галереи'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {kind === 'video' ? (
              <TouchableOpacity onPress={handlePickVideo} style={styles.mediaPickerBtn}>
                <Ionicons name="videocam-outline" size={20} color="#7C3AED" />
                <Text style={[styles.mediaPickerText, { color: '#7C3AED' }]}>
                  {mediaUri ? `Видео выбрано (${durationSec} с)` : 'Выбрать видео из галереи'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {kind === 'file' ? (
              <TouchableOpacity onPress={handlePickDocument} style={styles.mediaPickerBtn}>
                <Ionicons name="document-attach-outline" size={20} color="#B45309" />
                <Text style={[styles.mediaPickerText, { color: '#B45309' }]}>
                  {fileName ? `Файл: ${fileName}` : 'Выбрать PDF или документ'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {kind === 'voice' ? (
              <View style={styles.voiceBox}>
                <TouchableOpacity
                  onPress={handleToggleVoiceRecord}
                  style={[styles.voiceRecBtn, isRecording && styles.voiceRecBtnActive]}
                >
                  <Ionicons name={isRecording ? 'stop' : 'mic'} size={20} color="#FFFFFF" />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={styles.voiceTitle}>
                    {isRecording
                      ? `Идёт запись: ${recordSeconds} с`
                      : mediaUri
                      ? `Записано (${durationSec} с)`
                      : 'Нажмите, чтобы записать голос'}
                  </Text>
                  <Text style={styles.voiceSub}>
                    Сохранится аудиозапись и заметка с расшифровкой
                  </Text>
                </View>
              </View>
            ) : null}

            {kind === 'place' ? (
              <>
                <Text style={styles.label}>Название места</Text>
                <TextInput
                  value={placeName}
                  onChangeText={setPlaceName}
                  placeholder="Кофейня, выставка, точка на карте..."
                  placeholderTextColor={COLORS.inkSoft}
                  style={styles.input}
                />
                <Text style={styles.label}>Адрес или координаты</Text>
                <TextInput
                  value={address}
                  onChangeText={setAddress}
                  placeholder="Улица, дом или ссылка на карты"
                  placeholderTextColor={COLORS.inkSoft}
                  style={styles.input}
                />
              </>
            ) : null}

            {ogImage ? (
              <View style={styles.previewWrap}>
                <Image source={{ uri: ogImage }} style={styles.previewImg} resizeMode="cover" />
                <TouchableOpacity
                  onPress={() => setOgImage(null)}
                  style={styles.removeImgBtn}
                >
                  <Ionicons name="close" size={14} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ) : null}

            {(kind === 'link' || kind === 'place') ? (
              <>
                <Text style={styles.label}>Ссылка</Text>
                <TextInput
                  value={url}
                  onChangeText={setUrl}
                  placeholder="https://..."
                  placeholderTextColor={COLORS.inkSoft}
                  autoCapitalize="none"
                  keyboardType="url"
                  style={styles.input}
                />
              </>
            ) : null}

            <Text style={styles.label}>Название</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="О чём эта запись?"
              placeholderTextColor={COLORS.inkSoft}
              style={styles.input}
            />

            <Text style={styles.label}>Папка</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderRow}>
              {folders.map((f) => {
                const selected = f.id === folderId;
                return (
                  <TouchableOpacity
                    key={f.id}
                    onPress={() => {
                      setFolderId(f.id);
                      setFolderManuallyPicked(true);
                    }}
                    style={[styles.folderChip, selected && styles.folderChipActive]}
                  >
                    <Text style={[styles.folderChipText, selected && styles.folderChipTextActive]}>
                      {f.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {remindersEnabled ? (
              <>
                <Text style={styles.label}>Напомнить</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.folderRow}>
                  {[
                    { id: 'none', label: 'Без напоминания' },
                    { id: '1h', label: 'Через 1 час' },
                    { id: 'tonight', label: 'Сегодня 20:00' },
                    { id: 'tomorrow', label: 'Завтра 10:00' },
                  ].map((r) => {
                    const active = reminderPreset === r.id;
                    return (
                      <TouchableOpacity
                        key={r.id}
                        onPress={() => setReminderPreset(r.id)}
                        style={[styles.folderChip, active && styles.folderChipActive]}
                      >
                        <Text style={[styles.folderChipText, active && styles.folderChipTextActive]}>
                          {r.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            ) : null}

            {kind === 'link' ? (
              <>
                <Text style={styles.label}>Цитата / выделенный фрагмент</Text>
                <TextInput
                  value={quote}
                  onChangeText={setQuote}
                  placeholder="Выделенный текст со страницы…"
                  placeholderTextColor={COLORS.inkSoft}
                  multiline
                  style={[styles.input, styles.quoteArea]}
                />
              </>
            ) : null}

            <Text style={styles.label}>
              {kind === 'voice' ? 'Расшифровка / комментарий' : 'Описание / заметка'}
            </Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Лёгкая мысль или описание..."
              placeholderTextColor={COLORS.inkSoft}
              multiline
              style={[styles.input, styles.noteArea]}
            />

            <Text style={styles.label}>Теги (через пробел или запятую)</Text>
            <TextInput
              value={tagsText}
              onChangeText={setTagsText}
              placeholder="#дизайн #почитать #видео"
              placeholderTextColor={COLORS.inkSoft}
              autoCapitalize="none"
              style={styles.input}
            />

            {tagSuggestions.length > 0 ? (
              <View style={styles.suggestionsWrap}>
                {tagSuggestions.map((tag) => (
                  <TouchableOpacity
                    key={tag}
                    onPress={() => handleInsertTagSuggestion(tag)}
                    style={styles.suggestionChip}
                  >
                    <Text style={styles.suggestionText}>#{tag}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.actionsBottom}>
            <TouchableOpacity onPress={() => handleSave(true)} style={styles.recentBtn}>
              <Text style={styles.recentBtnText}>В Недавние</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => handleSave(false)} style={styles.submitBtn}>
              <Text style={styles.submitText}>Сохранить</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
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
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingBottom: 24,
    paddingTop: 10,
    maxHeight: '92%',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.border,
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  heading: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.ink,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginTop: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kindStrip: {
    flexDirection: 'row',
    marginBottom: 8,
    maxHeight: 38,
  },
  kindChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 7,
  },
  kindChipActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  kindChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.inkMuted,
  },
  kindChipTextActive: {
    color: '#FFFFFF',
  },
  mediaPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
    borderRadius: 16,
    paddingVertical: 14,
    marginTop: 6,
  },
  mediaPickerText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
  },
  voiceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#EEF2FF',
    borderRadius: 16,
    padding: 12,
    marginTop: 6,
  },
  voiceRecBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceRecBtnActive: {
    backgroundColor: COLORS.danger,
  },
  voiceTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
  },
  voiceSub: {
    fontSize: 12,
    color: COLORS.inkMuted,
    marginTop: 2,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkMuted,
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
    color: COLORS.ink,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  previewWrap: {
    position: 'relative',
    marginTop: 10,
    marginBottom: 4,
  },
  previewImg: {
    width: '100%',
    height: 140,
    borderRadius: 16,
    backgroundColor: COLORS.bg,
  },
  removeImgBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(20, 20, 19, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quoteArea: {
    minHeight: 56,
    textAlignVertical: 'top',
    fontStyle: 'italic',
  },
  noteArea: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  folderRow: {
    flexDirection: 'row',
  },
  folderChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    marginRight: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  folderChipActive: {
    backgroundColor: COLORS.primarySoft,
    borderColor: '#BDD0FF',
  },
  folderChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkMuted,
  },
  folderChipTextActive: {
    color: COLORS.primary,
  },
  suggestionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  suggestionChip: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  suggestionText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  actionsBottom: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  recentBtn: {
    paddingHorizontal: 16,
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  recentBtnText: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  submitBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
  },
});
