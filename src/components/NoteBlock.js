import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ResizeMode, Video } from 'expo-av';
import {
  COLORS,
  FOLDER_PALETTE,
  detectPlatform,
  getDomainPlaceholder,
  getFaviconUrl,
} from '../constants/theme';
import { extractYouTubeId } from '../utils/ogFetcher';
import { formatReminderLabel } from '../utils/reminders';

function formatShortTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (isToday) return `${hh}:${mm}`;
  const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  return `${d.getDate()} ${months[d.getMonth()]}, ${hh}:${mm}`;
}

function formatDuration(sec) {
  const total = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(total / 60);
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1048576) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / 1048576).toFixed(1)} МБ`;
}

export function resolveItemKind(item) {
  if (item.kind) return item.kind;
  if (item.url) return 'link';
  if (item.image) return 'photo';
  return 'note';
}

const KIND_BADGE = {
  photo: { name: 'Фото', icon: 'image-outline', color: '#0F766E', bg: '#E6F7F5' },
  video: { name: 'Видео', icon: 'videocam-outline', color: '#7C3AED', bg: '#F2ECFF' },
  file: { name: 'Файл', icon: 'document-text-outline', color: '#B45309', bg: '#FEF3C7' },
  voice: { name: 'Голос', icon: 'mic-outline', color: '#2D5BFF', bg: '#E8EEFF' },
  place: { name: 'Место', icon: 'location-outline', color: '#DC2626', bg: '#FEE2E2' },
};

export default function NoteBlock({
  item,
  folder,
  onPress,
  onLongPress,
  onOpenUrl,
  onFilterDomain,
  onPreviewPhoto,
  onPlayVideo,
  onToggleVoice,
  isPlayingVoice = false,
  selected = false,
  selectionMode = false,
  showTime = false,
}) {
  const [imgError, setImgError] = useState(false);
  const [faviconError, setFaviconError] = useState(false);

  const kind = resolveItemKind(item);
  const ytId = extractYouTubeId(item.url);
  const coverUri =
    item.image ||
    (kind === 'photo' ? item.mediaUri : null) ||
    (ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null);

  useEffect(() => {
    setImgError(false);
  }, [coverUri]);

  useEffect(() => {
    setFaviconError(false);
  }, [item.url]);

  const platform = detectPlatform(item.url);
  const faviconUrl = getFaviconUrl(item.url);
  const placeholder = getDomainPlaceholder(item.url);
  const folderPalette = folder
    ? FOLDER_PALETTE.find((p) => p.id === folder.colorId) || FOLDER_PALETTE[0]
    : null;

  const hasCover = Boolean(coverUri && !imgError);
  const kindBadge = KIND_BADGE[kind] || null;
  const isSpecialMedia = kind === 'video' || kind === 'file' || kind === 'voice' || kind === 'place';
  const bentoSize = hasCover || kind === 'video' ? 'lg' : !item.url && !isSpecialMedia ? 'sm' : 'md';

  const widthStyle = bentoSize === 'lg' ? styles.fullCard : styles.twoColCard;

  const handleQuickOpen = () => {
    if (!item.url || !onOpenUrl) return;
    onOpenUrl(item);
  };

  const handleDomainTap = () => {
    if (selectionMode) {
      onPress();
      return;
    }
    if (platform.host && onFilterDomain) {
      onFilterDomain(platform.host);
    } else {
      onPress();
    }
  };

  const badgeBg = kindBadge && !item.url ? kindBadge.bg : platform.bg;
  const badgeColor = kindBadge && !item.url ? kindBadge.color : platform.color;
  const badgeIcon = kindBadge && !item.url ? kindBadge.icon : hasCover && !item.url ? 'image-outline' : platform.icon;
  const badgeLabel = kindBadge && !item.url ? kindBadge.name : hasCover && !item.url ? 'Фото' : platform.name;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={380}
      style={[
        styles.card,
        widthStyle,
        bentoSize === 'sm' && styles.smallCard,
        selected && styles.selectedCard,
      ]}
    >
      <View style={styles.headerRow}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleDomainTap}
          style={[styles.sourcePill, { backgroundColor: badgeBg }]}
        >
          {!kindBadge && faviconUrl && !faviconError ? (
            <Image
              source={{ uri: faviconUrl }}
              style={styles.favicon}
              onError={() => setFaviconError(true)}
            />
          ) : (
            <Ionicons name={badgeIcon} size={11} color={badgeColor} />
          )}
          <Text numberOfLines={1} style={[styles.sourceText, { color: badgeColor }]}>
            {badgeLabel}
          </Text>
        </TouchableOpacity>

        <View style={styles.rightHeaderIcons}>
          {item.isRecent && showTime ? <View style={styles.recentDot} /> : null}
          {item.reminderAt ? (
            <View style={styles.reminderIconBadge}>
              <Ionicons name="alarm-outline" size={11} color={COLORS.primary} />
            </View>
          ) : null}
          {item.pinned ? (
            <View style={styles.pinBadge}>
              <Ionicons name="pin" size={10} color={COLORS.primary} />
            </View>
          ) : null}

          {selectionMode ? (
            <Ionicons
              name={selected ? 'checkmark-circle' : 'ellipse-outline'}
              size={19}
              color={selected ? COLORS.primary : COLORS.inkSoft}
            />
          ) : item.url ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleQuickOpen}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={styles.arrowBtn}
            >
              <Ionicons name="arrow-up-outline" size={14} color={COLORS.inkSoft} style={styles.arrow} />
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {kind === 'video' ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => (selectionMode ? onPress() : onPlayVideo ? onPlayVideo(item) : onPress())}
          style={styles.coverWrap}
        >
          {hasCover ? (
            <Image
              source={{ uri: coverUri }}
              style={styles.coverImage}
              resizeMode="cover"
              onError={() => setImgError(true)}
            />
          ) : item.mediaUri ? (
            <Video
              source={{ uri: item.mediaUri }}
              style={styles.coverImage}
              resizeMode={ResizeMode.COVER}
              shouldPlay={false}
              isMuted
              useNativeControls={false}
            />
          ) : (
            <View style={styles.videoPlaceholder}>
              <Ionicons name="film-outline" size={28} color="#7C3AED" />
            </View>
          )}
          <View style={styles.videoPlayBadge}>
            <Ionicons name="play" size={14} color="#FFFFFF" />
            {item.durationSec ? (
              <Text style={styles.videoDurationText}>{formatDuration(item.durationSec)}</Text>
            ) : null}
          </View>
        </TouchableOpacity>
      ) : hasCover ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => (selectionMode ? onPress() : onPreviewPhoto ? onPreviewPhoto(coverUri, item) : onPress())}
          style={styles.coverWrap}
        >
          <Image
            source={{ uri: coverUri }}
            style={styles.coverImage}
            resizeMode="cover"
            onError={() => setImgError(true)}
          />
        </TouchableOpacity>
      ) : kind === 'voice' ? (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => (selectionMode ? onPress() : onToggleVoice ? onToggleVoice(item) : onPress())}
          style={styles.voicePreview}
        >
          <View style={styles.voicePlayCircle}>
            <Ionicons name={isPlayingVoice ? 'pause' : 'play'} size={12} color="#FFFFFF" />
          </View>
          <View style={styles.voiceBars}>
            {[10, 16, 8, 18, 12, 15, 9, 14, 10].map((h, i) => (
              <View key={i} style={[styles.voiceBar, { height: h }]} />
            ))}
          </View>
          <Text style={styles.voiceDurText}>
            {isPlayingVoice ? 'Пауза' : formatDuration(item.durationSec || 12)}
          </Text>
        </TouchableOpacity>
      ) : kind === 'file' ? (
        <View style={styles.filePreview}>
          <Ionicons name="document-attach-outline" size={16} color="#B45309" />
          <Text numberOfLines={1} style={styles.filePreviewText}>
            {item.fileName || 'Документ'}
            {item.fileSize ? ` · ${formatBytes(item.fileSize)}` : ''}
          </Text>
        </View>
      ) : kind === 'place' ? (
        <View style={styles.placePreview}>
          <Ionicons name="map-outline" size={15} color="#DC2626" />
          <Text numberOfLines={1} style={styles.placePreviewText}>
            {item.address || item.placeName || 'Локация на карте'}
          </Text>
        </View>
      ) : bentoSize === 'md' ? (
        <View style={[styles.coverPlaceholder, { backgroundColor: placeholder.bg }]}>
          <Ionicons name={placeholder.icon} size={16} color={placeholder.color} style={{ opacity: 0.75 }} />
        </View>
      ) : null}

      <Text numberOfLines={2} style={styles.title}>
        {item.title || item.placeName || item.fileName || item.url || (hasCover ? 'Изображение' : 'Без названия')}
      </Text>

      {item.quote ? (
        <View style={styles.quoteBox}>
          <Text numberOfLines={2} style={styles.quoteText}>
            «{item.quote}»
          </Text>
        </View>
      ) : null}

      {item.note || item.transcript ? (
        <Text numberOfLines={2} style={styles.note}>
          {item.note || item.transcript}
        </Text>
      ) : null}

      <View style={styles.footer}>
        {item.reminderAt ? (
          <View style={styles.reminderPill}>
            <Ionicons name="alarm-outline" size={10} color={COLORS.primary} />
            <Text numberOfLines={1} style={styles.reminderPillText}>
              {formatReminderLabel(item.reminderAt)}
            </Text>
          </View>
        ) : null}

        {item.tags && item.tags.length > 0 ? (
          <View style={styles.tagsWrap}>
            {item.tags.slice(0, 3).map((tag) => (
              <View key={tag} style={styles.tagPill}>
                <Text style={styles.tagText}>#{tag}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.footerMetaRow}>
          <View style={styles.footerMetaLeft}>
            {folder && folderPalette ? (
              <View style={[styles.folderDotRow, { backgroundColor: folderPalette.bg }]}>
                <View style={[styles.folderDot, { backgroundColor: folderPalette.accent }]} />
                <Text numberOfLines={1} style={[styles.folderLabel, { color: folderPalette.text }]}>
                  {folder.name}
                </Text>
              </View>
            ) : null}
            {item.read ? (
              <View style={styles.readPill}>
                <Ionicons name="checkmark" size={9} color="#0F766E" />
                <Text style={styles.readPillText}>прочитан</Text>
              </View>
            ) : null}
          </View>
          {showTime && item.createdAt ? (
            <Text style={styles.timeText}>{formatShortTime(item.createdAt)}</Text>
          ) : null}
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 22,
    padding: 13,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
    justifyContent: 'space-between',
  },
  smallCard: {
    minHeight: 136,
  },
  selectedCard: {
    borderColor: COLORS.primary,
    borderWidth: 2,
    backgroundColor: '#F5F8FF',
  },
  twoColCard: {
    width: '48.5%',
    minHeight: 184,
  },
  fullCard: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 4,
  },
  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3.5,
    borderRadius: 9,
    maxWidth: '72%',
    gap: 4,
  },
  favicon: {
    width: 11,
    height: 11,
    borderRadius: 3,
  },
  sourceText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  rightHeaderIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  recentDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: COLORS.primary,
  },
  reminderIconBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrow: {
    transform: [{ rotate: '45deg' }],
  },
  coverWrap: {
    width: '100%',
    height: 136,
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 8,
    backgroundColor: COLORS.bg,
    position: 'relative',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  videoPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#F2ECFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(20, 20, 19, 0.78)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
  },
  videoDurationText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  voicePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#EEF2FF',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
    marginBottom: 8,
  },
  voicePlayCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceBars: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
  },
  voiceBar: {
    width: 2.5,
    borderRadius: 2,
    backgroundColor: COLORS.primary,
    opacity: 0.75,
  },
  voiceDurText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  filePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 8,
    marginBottom: 8,
  },
  filePreviewText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#92400E',
  },
  placePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 8,
    marginBottom: 8,
  },
  placePreviewText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#991B1B',
  },
  coverPlaceholder: {
    width: '100%',
    height: 36,
    borderRadius: 10,
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 14.5,
    fontWeight: '700',
    color: COLORS.ink,
    lineHeight: 19,
    letterSpacing: -0.2,
    marginBottom: 5,
  },
  quoteBox: {
    borderLeftWidth: 2,
    borderLeftColor: COLORS.primary,
    paddingLeft: 8,
    marginBottom: 6,
  },
  quoteText: {
    fontSize: 12,
    fontStyle: 'italic',
    color: COLORS.ink,
    lineHeight: 16,
  },
  note: {
    fontSize: 12.5,
    color: COLORS.inkMuted,
    lineHeight: 17,
    marginBottom: 8,
  },
  footer: {
    gap: 6,
    marginTop: 'auto',
  },
  reminderPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 7,
  },
  reminderPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.primary,
  },
  tagsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  tagPill: {
    backgroundColor: COLORS.bg,
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 7,
  },
  tagText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.inkMuted,
  },
  footerMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  footerMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  readPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#E6F7F5',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#B9E7E2',
  },
  readPillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0F766E',
  },
  folderDotRow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 5,
  },
  folderDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  folderLabel: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  timeText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: COLORS.inkSoft,
  },
});
