import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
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
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { shareItemOut } from '../utils/shareHandler';
import { Audio, ResizeMode, Video } from 'expo-av';
import { COLORS, detectPlatform } from '../constants/theme';
import { fetchReadableArticle } from '../utils/articleReader';
import { extractYouTubeId, saveCoverFromUri } from '../utils/ogFetcher';
import { resolveItemKind } from './NoteBlock';
import { cancelItemReminder, formatReminderLabel, scheduleItemReminder } from '../utils/reminders';

function computeReminderTs(preset) {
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

export default function BlockDetailModal({
  visible,
  item,
  folders,
  availableTags = [],
  onClose,
  onSave,
  onDelete,
  onRefreshPreview,
}) {
  const [title, setTitle] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [url, setUrl] = useState('');
  const [quote, setQuote] = useState('');
  const [note, setNote] = useState('');
  const [image, setImage] = useState(null);
  const [imgError, setImgError] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverUrlInput, setCoverUrlInput] = useState('');
  const [folderId, setFolderId] = useState('inbox');
  const [tags, setTags] = useState([]);
  const [tagInput, setTagInput] = useState('');
  const [read, setRead] = useState(false);
  const [archived, setArchived] = useState(false);
  const [placeName, setPlaceName] = useState('');
  const [address, setAddress] = useState('');
  const [reminderAt, setReminderAt] = useState(null);
  const [reminderNotifId, setReminderNotifId] = useState(null);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [photoFullscreen, setPhotoFullscreen] = useState(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const soundRef = useRef(null);

  const [readerMode, setReaderMode] = useState(false);
  const [articleText, setArticleText] = useState('');
  const [loadingArticle, setLoadingArticle] = useState(false);
  const [articleError, setArticleError] = useState('');

  const lastTitleTapRef = useRef(0);

  useEffect(() => {
    if (item) {
      setTitle(item.title || '');
      setEditingTitle(false);
      setUrl(item.url || '');
      const mergedNote = [item.note, item.quote].filter(Boolean).join('\n\n');
      setQuote('');
      setNote(mergedNote);
      setAdvancedOpen(false);
      setImage(item.image || null);
      setImgError(false);
      setPreviewBusy(false);
      setCoverBusy(false);
      setCoverUrlInput('');
      setFolderId(item.folderId || 'inbox');
      setTags(item.tags || []);
      setTagInput('');
      setRead(Boolean(item.read));
      setArchived(Boolean(item.archived));
      setPlaceName(item.placeName || '');
      setAddress(item.address || '');
      setReminderAt(item.reminderAt || null);
      setReminderNotifId(item.reminderNotifId || null);
      setReaderMode(false);
      setArticleText(item.articleText || '');
      setArticleError('');
      setPhotoFullscreen(false);
      setVoicePlaying(false);
    }
    return () => {
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
    };
  }, [item]);

  const tagSuggestions = useMemo(() => {
    const q = tagInput.trim().replace(/^#/, '').toLowerCase();
    return availableTags
      .filter((t) => !tags.includes(t))
      .filter((t) => (!q ? true : t.includes(q)))
      .slice(0, 6);
  }, [tagInput, tags, availableTags]);

  if (!item) return null;

  const kind = resolveItemKind(item);
  const platform = detectPlatform(url);
  const ytId = extractYouTubeId(url);
  const displayCover =
    image ||
    (kind === 'photo' ? item.mediaUri : null) ||
    (ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null);

  const handleTitleDoubleTap = () => {
    const now = Date.now();
    if (now - lastTitleTapRef.current < 320) {
      setEditingTitle(true);
    }
    lastTitleTapRef.current = now;
  };

  const handleOpenReader = async () => {
    setReaderMode(true);
    setRead(true);
    if (articleText) {
      onSave({ ...item, read: true });
      return;
    }
    setLoadingArticle(true);
    setArticleError('');
    const { text, error } = await fetchReadableArticle(url);
    setLoadingArticle(false);
    if (text) {
      setArticleText(text);
      onSave({ ...item, read: true, articleText: text });
    } else {
      setArticleError(error || 'Не удалось загрузить текст.');
      onSave({ ...item, read: true });
    }
  };

  const handleShareOut = async () => {
    await shareItemOut({ ...item, title, note, url });
  };

  const handleToggleVoicePlay = async () => {
    if (!item.mediaUri) {
      Alert.alert('Аудиофайл не найден', 'Эта голосовая заметка содержит только текст.');
      return;
    }
    try {
      if (voicePlaying && soundRef.current) {
        await soundRef.current.pauseAsync();
        setVoicePlaying(false);
        return;
      }
      if (!soundRef.current) {
        const { sound } = await Audio.Sound.createAsync(
          { uri: item.mediaUri },
          { shouldPlay: true }
        );
        soundRef.current = sound;
        sound.setOnPlaybackStatusUpdate((status) => {
          if (status.didJustFinish) {
            setVoicePlaying(false);
          }
        });
      } else {
        await soundRef.current.replayAsync();
      }
      setVoicePlaying(true);
    } catch {
      Alert.alert('Ошибка воспроизведения', 'Не удалось проиграть голосовую заметку.');
    }
  };

  const handleOpenMaps = () => {
    const query = encodeURIComponent(address || placeName || title);
    const mapUrl = url.trim() || `https://maps.google.com/?q=${query}`;
    Linking.openURL(mapUrl).catch(() => {});
  };

  const handleSetReminder = async (preset) => {
    if (preset === 'clear') {
      await cancelItemReminder(reminderNotifId);
      setReminderAt(null);
      setReminderNotifId(null);
      return;
    }
    const ts = computeReminderTs(preset);
    if (!ts) return;
    const notifId = await scheduleItemReminder({ ...item, title, reminderNotifId }, ts);
    setReminderAt(ts);
    setReminderNotifId(notifId);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const handleAddTag = (customTag) => {
    const cleaned = (customTag || tagInput).trim().replace(/^#/, '').toLowerCase();
    if (cleaned && !tags.includes(cleaned)) {
      setTags([...tags, cleaned]);
    }
    setTagInput('');
  };

  const handleRemoveTag = (target) => {
    setTags(tags.filter((t) => t !== target));
  };

  const handleOpenLink = async () => {
    if (!url.trim()) return;
    const target = url.trim().startsWith('http') ? url.trim() : `https://${url.trim()}`;
    setRead(true);
    onSave({ ...item, read: true });
    try {
      await Linking.openURL(target);
    } catch {
      Alert.alert('Не удалось открыть ссылку', target);
    }
  };

  const handleRefreshPreview = async () => {
    const target = url.trim();
    if (!target || previewBusy || !onRefreshPreview) return;
    setPreviewBusy(true);
    Haptics.selectionAsync().catch(() => {});
    try {
      const result = await onRefreshPreview({ ...(item || {}), url: target });
      const nextImage = result?.image || null;
      if (nextImage) {
        setImage(nextImage);
        setImgError(false);
      } else {
        Alert.alert(
          'Обложка не нашлась',
          'Сайт не отдал картинку для этой ссылки. Попробуйте позже — иногда превью появляется со второй попытки.'
        );
      }
    } catch {
      Alert.alert('Не получилось', 'Не удалось обновить превью. Проверьте интернет и попробуйте ещё раз.');
    } finally {
      setPreviewBusy(false);
    }
  };

  const handlePickCoverFromGallery = async () => {
    if (coverBusy) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Нужен доступ к галерее', 'Разрешите доступ к фото в настройках устройства.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (res.canceled || !res.assets?.[0]) return;
      setCoverBusy(true);
      const saved = await saveCoverFromUri(res.assets[0].uri);
      setImage(saved || res.assets[0].uri);
      setImgError(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      Alert.alert('Не получилось', 'Не удалось взять фото из галереи.');
    } finally {
      setCoverBusy(false);
    }
  };

  const handleCoverFromUrl = async () => {
    const raw = coverUrlInput.trim();
    if (!raw || coverBusy) return;
    const target = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    setCoverBusy(true);
    try {
      const saved = await saveCoverFromUri(target);
      if (!saved) {
        Alert.alert('Не получилось', 'По этой ссылке картинка не загрузилась. Проверьте адрес.');
        return;
      }
      setImage(saved);
      setImgError(false);
      setCoverUrlInput('');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      Alert.alert('Не получилось', 'Не удалось загрузить картинку по ссылке.');
    } finally {
      setCoverBusy(false);
    }
  };

  const handleSave = () => {
    const pendingTag = tagInput.trim().replace(/^#/, '').toLowerCase();
    const finalTags = pendingTag && !tags.includes(pendingTag) ? [...tags, pendingTag] : tags;

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSave({
      ...item,
      title: title.trim() || placeName.trim() || url.trim() || (image ? 'Изображение' : 'Без названия'),
      url: url.trim(),
      quote: quote.trim(),
      note: note.trim(),
      image,
      folderId,
      tags: finalTags,
      read,
      archived,
      placeName: placeName.trim(),
      address: address.trim(),
      reminderAt,
      reminderNotifId,
      isRecent: false,
      articleText,
    });
    onClose();
  };

  const handleDeleteDirect = () => {
    if (reminderNotifId) cancelItemReminder(reminderNotifId);
    onDelete(item.id);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={() => (readerMode ? setReaderMode(false) : onClose())}
            style={styles.iconBtn}
          >
            <Ionicons name={readerMode ? 'arrow-back' : 'close'} size={20} color={COLORS.ink} />
          </TouchableOpacity>
          <View style={[styles.sourcePill, { backgroundColor: platform.bg }]}>
            <Ionicons name={platform.icon} size={14} color={platform.color} />
            <Text style={[styles.sourceText, { color: platform.color }]}>{platform.name}</Text>
          </View>
          <View style={styles.topRightRow}>
            <TouchableOpacity onPress={handleShareOut} style={styles.iconBtn}>
              <Ionicons name="share-outline" size={19} color={COLORS.primary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={handleDeleteDirect} style={[styles.iconBtn, styles.deleteBtn]}>
              <Ionicons name="trash-outline" size={19} color={COLORS.danger} />
            </TouchableOpacity>
          </View>
        </View>

        {readerMode ? (
          <ScrollView contentContainerStyle={styles.readerScroll}>
            <Text style={styles.readerTitle}>{title || platform.name}</Text>
            <Text style={styles.readerMeta}>{platform.name}</Text>
            {loadingArticle ? (
              <View style={styles.readerLoading}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.readerLoadingText}>Извлекаем текст статьи…</Text>
              </View>
            ) : articleError ? (
              <View style={styles.readerErrorBox}>
                <Text style={styles.readerErrorText}>{articleError}</Text>
                <TouchableOpacity onPress={handleOpenLink} style={styles.openUrlBtn}>
                  <Ionicons name="open-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.openUrlText}>Открыть в браузере</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <Text style={styles.readerBody}>{articleText}</Text>
            )}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            <View style={styles.statusRow}>
              <TouchableOpacity
                onPress={() => setRead((v) => !v)}
                style={[styles.statusChip, read && styles.statusChipActive]}
              >
                <Ionicons
                  name={read ? 'checkmark-circle' : 'ellipse-outline'}
                  size={15}
                  color={read ? COLORS.primary : COLORS.inkMuted}
                />
                <Text style={[styles.statusChipText, read && styles.statusChipTextActive]}>
                  {read ? 'Прочитано' : 'Не прочитано'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setArchived((v) => !v)}
                style={[styles.statusChip, archived && styles.statusChipActive]}
              >
                <Ionicons
                  name={archived ? 'archive' : 'archive-outline'}
                  size={15}
                  color={archived ? COLORS.primary : COLORS.inkMuted}
                />
                <Text style={[styles.statusChipText, archived && styles.statusChipTextActive]}>
                  {archived ? 'В архиве' : 'В архив'}
                </Text>
              </TouchableOpacity>

              {url.trim() ? (
                <TouchableOpacity onPress={handleOpenReader} style={styles.readerChip}>
                  <Ionicons name="book-outline" size={15} color={COLORS.primary} />
                  <Text style={styles.readerChipText}>Читать</Text>
                </TouchableOpacity>
              ) : null}
              {url.trim() ? (
                <TouchableOpacity
                  onPress={handleRefreshPreview}
                  disabled={previewBusy}
                  style={[styles.readerChip, previewBusy && styles.readerChipBusy]}
                >
                  <Ionicons
                    name={previewBusy ? 'sync-outline' : 'image-outline'}
                    size={15}
                    color={COLORS.primary}
                  />
                  <Text style={styles.readerChipText}>
                    {previewBusy ? 'Ищем…' : 'Обновить превью'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Video Player */}
            {kind === 'video' && item.mediaUri ? (
              <View style={styles.videoPlayerBox}>
                <Video
                  source={{ uri: item.mediaUri }}
                  style={styles.videoPlayer}
                  useNativeControls
                  resizeMode={ResizeMode.CONTAIN}
                />
              </View>
            ) : null}

            {/* Manual cover: shown when the site refused a preview or the cover failed to load */}
            {!displayCover || imgError ? (
              <View style={styles.coverEmpty}>
                <View style={styles.coverEmptyTop}>
                  <Ionicons name="image-outline" size={20} color={COLORS.inkMuted} />
                  <Text style={styles.coverEmptyTitle}>Обложки нет — поставьте свою</Text>
                </View>
                <TouchableOpacity
                  onPress={handlePickCoverFromGallery}
                  disabled={coverBusy}
                  style={[styles.coverAddBtn, coverBusy && styles.readerChipBusy]}
                >
                  <Ionicons name="images-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.coverAddBtnText}>
                    {coverBusy ? 'Готовим…' : 'Из галереи'}
                  </Text>
                </TouchableOpacity>
                <View style={styles.coverUrlRow}>
                  <TextInput
                    value={coverUrlInput}
                    onChangeText={setCoverUrlInput}
                    placeholder="или вставьте ссылку на картинку"
                    placeholderTextColor={COLORS.inkSoft}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.coverUrlInput}
                  />
                  <TouchableOpacity
                    onPress={handleCoverFromUrl}
                    disabled={coverBusy}
                    style={[
                      styles.coverUrlBtn,
                      (!coverUrlInput.trim() || coverBusy) && styles.readerChipBusy,
                    ]}
                  >
                    <Text style={styles.coverUrlBtnText}>Взять</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {/* Photo Cover (Tap for Fullscreen) */}
            {displayCover && !imgError ? (
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setPhotoFullscreen(true)}
                style={styles.coverBox}
              >
                <Image
                  source={{ uri: displayCover }}
                  style={styles.coverImg}
                  resizeMode="cover"
                  onError={() => setImgError(true)}
                />
                <View style={styles.zoomHintBadge}>
                  <Ionicons name="expand-outline" size={14} color="#FFFFFF" />
                </View>
                {image ? (
                  <TouchableOpacity
                    onPress={() => setImage(null)}
                    style={styles.removeCoverBtn}
                  >
                    <Ionicons name="close" size={15} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
            ) : null}

            {/* Voice Audio Player */}
            {kind === 'voice' ? (
              <View style={styles.voicePlayerCard}>
                <TouchableOpacity onPress={handleToggleVoicePlay} style={styles.voicePlayBtn}>
                  <Ionicons name={voicePlaying ? 'pause' : 'play'} size={20} color="#FFFFFF" />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={styles.voicePlayerTitle}>
                    {voicePlaying ? 'Воспроизведение…' : 'Голосовая заметка'}
                  </Text>
                  <Text style={styles.voicePlayerSub}>
                    Длительность: {item.durationSec || 0} сек.
                  </Text>
                </View>
              </View>
            ) : null}

            {/* File Card */}
            {kind === 'file' ? (
              <View style={styles.fileDetailCard}>
                <Ionicons name="document-text" size={24} color="#B45309" />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={styles.fileDetailName}>
                    {item.fileName || title || 'Документ'}
                  </Text>
                  <Text style={styles.fileDetailSub}>
                    {item.mimeType || 'Файл'}
                  </Text>
                </View>
                <TouchableOpacity onPress={handleShareOut} style={styles.openUrlBtn}>
                  <Ionicons name="open-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.openUrlText}>Открыть</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {/* Place Card */}
            {kind === 'place' ? (
              <View style={styles.placeCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.placeTitle}>{placeName || title || 'Место'}</Text>
                  {address ? <Text style={styles.placeAddr}>{address}</Text> : null}
                </View>
                <TouchableOpacity onPress={handleOpenMaps} style={styles.openUrlBtn}>
                  <Ionicons name="navigate-outline" size={16} color={COLORS.primary} />
                  <Text style={styles.openUrlText}>Карта</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <Text style={styles.label}>Название (двойной тап для правки)</Text>
            {editingTitle ? (
              <TextInput
                value={title}
                onChangeText={setTitle}
                onBlur={() => setEditingTitle(false)}
                autoFocus
                placeholder="Название записи"
                placeholderTextColor={COLORS.inkSoft}
                style={styles.titleInput}
                multiline
              />
            ) : (
              <TouchableOpacity activeOpacity={0.8} onPress={handleTitleDoubleTap} style={styles.titleReadBox}>
                <Text style={styles.titleReadText}>{title || 'Без названия'}</Text>
              </TouchableOpacity>
            )}

            <Text style={styles.label}>Описание заметки</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="Текст заметки или мысли..."
              placeholderTextColor={COLORS.inkSoft}
              multiline
              textAlignVertical="top"
              style={[styles.noteInput, { minHeight: 130 }]}
            />

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setAdvancedOpen((v) => !v)}
              style={styles.advancedToggleRow}
            >
              <View style={styles.advancedToggleLeft}>
                <Ionicons name="link-outline" size={16} color={COLORS.inkMuted} />
                <Text style={styles.advancedToggleText}>Ссылка и теги</Text>
                {(url.trim() || tags.length > 0) ? (
                  <View style={styles.advancedDot}>
                    <Text style={styles.advancedDotText}>
                      {[url.trim() ? 'ссылка' : null, tags.length > 0 ? `${tags.length}` : null].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Ionicons
                name={advancedOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={COLORS.inkMuted}
              />
            </TouchableOpacity>

            {advancedOpen ? (
              <View style={styles.advancedBody}>
                <Text style={[styles.label, { marginTop: 4 }]}>Ссылка</Text>
                <View style={styles.urlRow}>
                  <TextInput
                    value={url}
                    onChangeText={setUrl}
                    placeholder="https://..."
                    placeholderTextColor={COLORS.inkSoft}
                    autoCapitalize="none"
                    keyboardType="url"
                    style={styles.urlInput}
                  />
                  {url.trim() ? (
                    <TouchableOpacity onPress={handleOpenLink} style={styles.openUrlBtn}>
                      <Ionicons name="open-outline" size={17} color={COLORS.primary} />
                      <Text style={styles.openUrlText}>Открыть</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                <Text style={styles.label}>Теги</Text>
                <View style={styles.tagInputRow}>
                  <TextInput
                    value={tagInput}
                    onChangeText={setTagInput}
                    onSubmitEditing={() => handleAddTag()}
                    placeholder="Добавить тег..."
                    placeholderTextColor={COLORS.inkSoft}
                    autoCapitalize="none"
                    returnKeyType="done"
                    style={styles.tagField}
                  />
                  <TouchableOpacity onPress={() => handleAddTag()} style={styles.addTagBtn}>
                    <Ionicons name="add" size={20} color={COLORS.primary} />
                  </TouchableOpacity>
                </View>

                {tagSuggestions.length > 0 ? (
                  <View style={styles.suggestionsWrap}>
                    {tagSuggestions.map((t) => (
                      <TouchableOpacity
                        key={t}
                        onPress={() => handleAddTag(t)}
                        style={styles.suggestionChip}
                      >
                        <Text style={styles.suggestionText}>#{t}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}

                <View style={styles.tagsWrap}>
                  {tags.map((t) => (
                    <TouchableOpacity
                      key={t}
                      onPress={() => handleRemoveTag(t)}
                      style={styles.tagChip}
                    >
                      <Text style={styles.tagChipText}>#{t}</Text>
                      <Ionicons name="close-circle" size={15} color={COLORS.inkSoft} />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}
          </ScrollView>
        )}

        {!readerMode ? (
          <View style={styles.bottomBar}>
            <TouchableOpacity onPress={handleSave} style={styles.saveBtn}>
              <Text style={styles.saveBtnText}>Сохранить изменения</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      {/* Fullscreen Photo Viewer */}
      <Modal
        visible={photoFullscreen}
        transparent
        animationType="fade"
        onRequestClose={() => setPhotoFullscreen(false)}
      >
        <View style={styles.fullscreenBackdrop}>
          <TouchableOpacity
            onPress={() => setPhotoFullscreen(false)}
            style={styles.fullscreenCloseBtn}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          {displayCover ? (
            <Image
              source={{ uri: displayCover }}
              style={styles.fullscreenImg}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.surface,
  },
  topRightRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtn: { backgroundColor: COLORS.dangerSoft },
  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  sourceText: { fontSize: 13, fontWeight: '700' },
  scroll: { padding: 18, paddingBottom: 40 },
  readerScroll: { padding: 20, paddingBottom: 60 },
  readerTitle: { fontSize: 22, fontWeight: '900', color: COLORS.ink, lineHeight: 28 },
  readerMeta: { fontSize: 12.5, fontWeight: '700', color: COLORS.inkMuted, marginTop: 6, marginBottom: 18 },
  readerBody: { fontSize: 16, lineHeight: 26, color: COLORS.ink },
  readerLoading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 20 },
  readerLoadingText: { fontSize: 14, color: COLORS.inkMuted },
  readerErrorBox: { backgroundColor: COLORS.surface, padding: 18, borderRadius: 18, gap: 12, borderWidth: 1, borderColor: COLORS.border },
  readerErrorText: { fontSize: 14, color: COLORS.inkMuted },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
  },
  statusChipActive: { backgroundColor: COLORS.primarySoft, borderColor: '#BDD0FF' },
  statusChipText: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  statusChipTextActive: { color: COLORS.primary },
  readerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: '#BDD0FF',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
  },
  readerChipText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  readerChipBusy: { opacity: 0.6 },
  coverEmpty: {
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#D8D5CD',
    backgroundColor: '#FBFAF6',
    padding: 14,
    gap: 10,
    marginBottom: 12,
  },
  coverEmptyTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  coverEmptyTitle: { fontSize: 13, fontWeight: '700', color: COLORS.inkMuted },
  coverAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 10,
  },
  coverAddBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  coverUrlRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  coverUrlInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#E2E0D9',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12.5,
    color: COLORS.ink,
    backgroundColor: '#FFFFFF',
  },
  coverUrlBtn: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  coverUrlBtnText: { fontSize: 12.5, fontWeight: '800', color: COLORS.primary },
  videoPlayerBox: {
    marginTop: 12,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#000000',
    height: 220,
  },
  videoPlayer: {
    width: '100%',
    height: '100%',
  },
  coverBox: {
    position: 'relative',
    marginTop: 12,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  coverImg: {
    width: '100%',
    height: 180,
  },
  zoomHintBadge: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(20, 20, 19, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeCoverBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(20, 20, 19, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voicePlayerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
    backgroundColor: '#EEF2FF',
    borderRadius: 16,
    padding: 14,
  },
  voicePlayBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voicePlayerTitle: { fontSize: 14.5, fontWeight: '700', color: COLORS.ink },
  voicePlayerSub: { fontSize: 12, color: COLORS.inkMuted, marginTop: 2 },
  fileDetailCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    backgroundColor: '#FEF3C7',
    borderRadius: 16,
    padding: 12,
  },
  fileDetailName: { fontSize: 14, fontWeight: '700', color: '#92400E' },
  fileDetailSub: { fontSize: 12, color: '#B45309' },
  placeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 12,
  },
  placeTitle: { fontSize: 14.5, fontWeight: '700', color: COLORS.ink },
  placeAddr: { fontSize: 12.5, color: COLORS.inkMuted, marginTop: 2 },
  activeReminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: 8,
    alignSelf: 'flex-start',
  },
  activeReminderText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  label: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.inkMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginTop: 14,
  },
  titleReadBox: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  titleReadText: { fontSize: 16, fontWeight: '800', color: COLORS.ink, lineHeight: 22 },
  titleInput: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.ink,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  urlRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  urlInput: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 13.5,
    color: COLORS.primary,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  openUrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
  },
  openUrlText: { color: COLORS.primary, fontWeight: '700', fontSize: 13.5 },
  folderScroll: { flexDirection: 'row' },
  folderChip: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 14,
    marginRight: 8,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  folderChipActive: { backgroundColor: COLORS.primarySoft, borderColor: '#BDD0FF' },
  folderChipText: { fontSize: 13, fontWeight: '700', color: COLORS.inkMuted },
  folderChipTextActive: { color: COLORS.primary },
  noteInput: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 14,
    fontSize: 14.5,
    color: COLORS.ink,
    minHeight: 100,
    lineHeight: 22,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  tagInputRow: { flexDirection: 'row', gap: 8 },
  tagField: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: COLORS.ink,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  addTagBtn: {
    width: 44,
    borderRadius: 16,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  suggestionChip: { backgroundColor: COLORS.primarySoft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  suggestionText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  tagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  tagChipText: { fontSize: 13, fontWeight: '600', color: COLORS.ink },
  advancedToggleRow: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  advancedToggleLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  advancedToggleText: { fontSize: 13.5, fontWeight: '700', color: COLORS.inkMuted },
  advancedDot: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  advancedDotText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  advancedBody: {
    marginTop: 8,
    paddingHorizontal: 2,
  },
  bottomBar: { padding: 16, backgroundColor: COLORS.surface, borderTopWidth: 1, borderTopColor: COLORS.border },
  saveBtn: { backgroundColor: COLORS.primary, borderRadius: 18, paddingVertical: 15, alignItems: 'center' },
  saveBtnText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '700' },
  fullscreenBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullscreenCloseBtn: {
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
  fullscreenImg: {
    width: '100%',
    height: '85%',
  },
});
