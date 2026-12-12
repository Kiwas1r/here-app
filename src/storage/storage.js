import AsyncStorage from '@react-native-async-storage/async-storage';

const ITEMS_KEY = '@here_app_items_v2';
const FOLDERS_KEY = '@here_app_folders_v2';
const NOTEBOOK_KEY = '@here_app_notebook_v1';
const PINNED_WIDGET_NOTE_KEY = '@here_app_pinned_widget_note_v1';
const SETTINGS_KEY = '@here_app_settings_v1';

export const DEFAULT_SETTINGS = {
  askFolderOnShare: false,
  autoFetchPreviews: true,
  remindersEnabled: true,
  defaultFolderId: 'inbox',
};

export const DEFAULT_FOLDERS = [
  { id: 'inbox', name: 'Входящие', icon: 'file-tray-outline', isSystem: true },
  { id: 'design', name: 'Дизайн', icon: 'sparkles-outline' },
  { id: 'read', name: 'Чтиво', icon: 'book-outline' },
  { id: 'watch', name: 'Видео', icon: 'film-outline' },
];

export const STARTER_ITEMS = [
  {
    id: 'starter-1',
    kind: 'link',
    title: 'Bento-паттерны для мобильных карточек',
    url: 'https://refero.design/ios-apps',
    quote: '',
    note: 'Воздушные отступы, лёгкие тени и мягкие скругления.',
    tags: ['дизайн', 'ui', 'воздух'],
    folderId: 'design',
    pinned: false,
    pinnedOrder: 0,
    read: false,
    archived: false,
    isRecent: false,
    image: null,
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'starter-2',
    kind: 'link',
    title: 'Как настроить Expo Share Intent на Android',
    url: 'https://github.com/achorein/expo-share-intent',
    quote: '',
    note: 'Документация по приёму ссылок из других приложений.',
    tags: ['expo', 'android'],
    folderId: 'read',
    pinned: false,
    pinnedOrder: 0,
    read: false,
    archived: false,
    isRecent: false,
    image: null,
    createdAt: Date.now() - 86400000,
  },
  {
    id: 'starter-3',
    kind: 'link',
    title: 'Разбор пользовательских потоков заметок',
    url: 'https://pageflows.com/ios/products/bear-notes/',
    quote: '',
    note: 'Лёгкий поиск по тегам и быстрый переход по ссылкам.',
    tags: ['ux', 'заметки'],
    folderId: 'inbox',
    pinned: false,
    pinnedOrder: 0,
    read: false,
    archived: false,
    isRecent: false,
    image: null,
    createdAt: Date.now() - 86400000 * 365,
  },
];

export const DEFAULT_NOTEBOOK_NOTES = [
  {
    id: 'nb-1',
    title: 'Идеи для интерфейса',
    body: 'Сделать акценты спокойнее, убрать лишний шум и оставить воздух между карточками.',
    todos: [
      { id: 't-1', text: 'Проверить отступы в 2 колонках', checked: true },
      { id: 't-2', text: 'Добавить фильтры по тегам', checked: false },
    ],
    tags: ['дизайн', 'мысли'],
    folderId: 'design',
    pinned: false,
    pinnedOrder: 0,
    createdAt: Date.now() - 3600000 * 4,
  },
  {
    id: 'nb-2',
    title: 'Утренняя заметка',
    body: 'Быстрая мысль: сохранять интересные цитаты сразу в Недавние, а вечером разбирать по папкам.',
    todos: [],
    tags: ['процесс'],
    folderId: 'inbox',
    pinned: false,
    pinnedOrder: 0,
    createdAt: Date.now() - 3600000 * 24,
  },
];

export async function loadAppData() {
  try {
    const [rawItems, rawFolders, rawNotebook, rawSettings] = await Promise.all([
      AsyncStorage.getItem(ITEMS_KEY),
      AsyncStorage.getItem(FOLDERS_KEY),
      AsyncStorage.getItem(NOTEBOOK_KEY),
      AsyncStorage.getItem(SETTINGS_KEY),
    ]);

    const folders = rawFolders ? JSON.parse(rawFolders) : DEFAULT_FOLDERS;
    const items = rawItems ? JSON.parse(rawItems) : STARTER_ITEMS;
    const notebookNotes = rawNotebook ? JSON.parse(rawNotebook) : DEFAULT_NOTEBOOK_NOTES;
    const settings = rawSettings ? { ...DEFAULT_SETTINGS, ...JSON.parse(rawSettings) } : DEFAULT_SETTINGS;

    if (!rawFolders) await AsyncStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
    if (!rawItems) await AsyncStorage.setItem(ITEMS_KEY, JSON.stringify(items));
    if (!rawNotebook) await AsyncStorage.setItem(NOTEBOOK_KEY, JSON.stringify(notebookNotes));
    if (!rawSettings) await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

    return { folders, items, notebookNotes, settings };
  } catch (e) {
    return {
      folders: DEFAULT_FOLDERS,
      items: STARTER_ITEMS,
      notebookNotes: DEFAULT_NOTEBOOK_NOTES,
      settings: DEFAULT_SETTINGS,
    };
  }
}

export async function saveItems(items) {
  try {
    await AsyncStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch (e) {
    console.warn('Failed to save items', e);
  }
}

export async function saveFolders(folders) {
  try {
    await AsyncStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  } catch (e) {
    console.warn('Failed to save folders', e);
  }
}

export async function saveNotebookNotes(notes) {
  try {
    await AsyncStorage.setItem(NOTEBOOK_KEY, JSON.stringify(notes));
  } catch (e) {
    console.warn('Failed to save notebook notes', e);
  }
}

export async function saveSettings(settings) {
  try {
    await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('Failed to save settings', e);
  }
}

export async function loadPinnedWidgetNoteId() {
  try {
    return (await AsyncStorage.getItem(PINNED_WIDGET_NOTE_KEY)) || 'nb-1';
  } catch {
    return 'nb-1';
  }
}

export async function savePinnedWidgetNoteId(noteId) {
  try {
    await AsyncStorage.setItem(PINNED_WIDGET_NOTE_KEY, noteId || '');
  } catch (e) {
    console.warn('Failed to save pinned widget note id', e);
  }
}
