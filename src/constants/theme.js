export const COLORS = {
  bg: '#F4F3EE',
  surface: '#FFFFFF',
  surfaceAlt: '#ECEAE2',
  ink: '#141413',
  inkMuted: '#686762',
  inkSoft: '#9C9A93',
  border: '#E4E2D8',
  primary: '#2D5BFF',
  primarySoft: '#EAF0FF',
  danger: '#E11D48',
  dangerSoft: '#FFE4E6',
};

export const FOLDER_PALETTE = [
  { id: 'cobalt', bg: '#EAF0FF', accent: '#2D5BFF', text: '#1638B3', border: '#BDD0FF' },
  { id: 'terracotta', bg: '#FFEDE8', accent: '#E85D3F', text: '#A8351C', border: '#FBC7B9' },
  { id: 'emerald', bg: '#E6F7ED', accent: '#16A34A', text: '#0F6E32', border: '#A7E6BE' },
  { id: 'amber', bg: '#FEF3C7', accent: '#D97706', text: '#92400E', border: '#FDE08D' },
  { id: 'violet', bg: '#F3E8FF', accent: '#7C3AED', text: '#5B21B6', border: '#D9BFFF' },
  { id: 'rose', bg: '#FFE4E6', accent: '#E11D48', text: '#9F1239', border: '#FEC0C7' },
];

export const FOLDER_ICONS = [
  'folder-outline',
  'bookmark-outline',
  'flame-outline',
  'bulb-outline',
  'code-slash-outline',
  'film-outline',
  'musical-notes-outline',
  'cart-outline',
];

export function detectPlatform(rawUrl = '') {
  const url = (rawUrl || '').toLowerCase();
  if (url.includes('youtube.com') || url.includes('youtu.be')) {
    return { name: 'YouTube', color: '#FF0000', bg: '#FEE2E2', icon: 'logo-youtube', host: 'youtube.com' };
  }
  if (url.includes('t.me') || url.includes('telegram.')) {
    return { name: 'Telegram', color: '#0088CC', bg: '#E0F2FE', icon: 'paper-plane-outline', host: 't.me' };
  }
  if (url.includes('instagram.com')) {
    return { name: 'Instagram', color: '#E1306C', bg: '#FCE7F3', icon: 'logo-instagram', host: 'instagram.com' };
  }
  if (url.includes('twitter.com') || url.includes('x.com')) {
    return { name: 'X / Twitter', color: '#141413', bg: '#E5E7EB', icon: 'logo-twitter', host: 'x.com' };
  }
  if (url.includes('github.com')) {
    return { name: 'GitHub', color: '#24292F', bg: '#E5E7EB', icon: 'logo-github', host: 'github.com' };
  }
  if (!url) {
    return { name: 'Заметка', color: '#2D5BFF', bg: '#EAF0FF', icon: 'document-text-outline', host: '' };
  }
  try {
    const clean = url.startsWith('http') ? url : `https://${url}`;
    const host = new URL(clean).hostname.replace(/^www\./, '');
    return { name: host, color: '#2D5BFF', bg: '#EAF0FF', icon: 'globe-outline', host };
  } catch {
    return { name: 'Ссылка', color: '#2D5BFF', bg: '#EAF0FF', icon: 'link-outline', host: '' };
  }
}

export function getFaviconUrl(rawUrl = '') {
  const { host } = detectPlatform(rawUrl);
  if (!host) return null;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`;
}

export function getDomainPlaceholder(rawUrl = '') {
  const { bg, color, icon, name } = detectPlatform(rawUrl);
  return {
    bg: bg || '#EAF0FF',
    color: color || '#2D5BFF',
    icon: icon || 'link-outline',
    label: name,
  };
}

export function suggestFolderForUrl(rawUrl = '', folders = []) {
  const url = (rawUrl || '').toLowerCase();
  if (!url || !folders.length) return null;

  const rules = [
    {
      domains: ['youtube.com', 'youtu.be', 'vimeo.com', 'tiktok.com', 'twitch.tv', 'rutube.ru'],
      folderIds: ['watch', 'video'],
      keywords: ['видео', 'video', 'youtube'],
    },
    {
      domains: ['habr.com', 'medium.com', 'substack.com', 'vc.ru', 'teletype.in', 'dev.to', 'github.com', 'wikipedia.org'],
      folderIds: ['read', 'articles'],
      keywords: ['чтиво', 'почитать', 'стать', 'read'],
    },
    {
      domains: ['dribbble.com', 'behance.net', 'refero.design', 'pageflows.com', 'figma.com', 'mobbin.com', 'awwwards.com'],
      folderIds: ['design'],
      keywords: ['дизайн', 'design', 'ui', 'ux'],
    },
  ];

  for (const rule of rules) {
    if (rule.domains.some((d) => url.includes(d))) {
      const matched = folders.find(
        (f) =>
          rule.folderIds.includes(f.id) ||
          rule.keywords.some((kw) => (f.name || '').toLowerCase().includes(kw))
      );
      if (matched) return matched.id;
    }
  }
  return null;
}

export function extractFirstUrl(text = '') {
  const match = text.match(/https?:\/\/[^\s]+/i);
  return match ? match[0] : '';
}
