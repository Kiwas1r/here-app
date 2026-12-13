import * as FileSystem from 'expo-file-system';

const HTML_LIMIT = 300000;
const COVERS_DIR = `${FileSystem.documentDirectory}covers/`;

// Whitelisted preview bots: many sites (VK in particular) only expose og:image to known crawlers.
const SOCIAL_BOT_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

export function extractYouTubeId(rawUrl = '') {
  const match = (rawUrl || '').match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

function decodeHtmlEntities(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html, attrName, attrVal) {
  const re1 = new RegExp(
    `<meta[^>]+${attrName}=["']${attrVal}["'][^>]+content=["']([^"']+)["']`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+${attrName}=["']${attrVal}["']`,
    'i'
  );
  const m = html.match(re1) || html.match(re2);
  return m ? decodeHtmlEntities(m[1]) : null;
}

function isSocialPreviewUrl(url = '') {
  return /(instagram\.com|instagr\.am|tiktok\.com|twitter\.com|x\.com|threads\.net|ozon\.ru|ozon\.by|wildberries\.ru|market\.yandex\.ru|avito\.ru|vk\.com|vk\.ru)/i.test(url);
}

/** Sites that only expose previews to crawler user agents. */
function needsCrawlerUa(url = '') {
  return isSocialPreviewUrl(url);
}

function isAntibotTitle(t = '') {
  return /^(antibot|access denied|just a moment|доступ ограничен|attention required|cloudflare|login)/i.test((t || '').trim());
}

function isBadPreviewImage(url = '') {
  const u = (url || '').toLowerCase();
  return !u || u.includes('rsrc.php') || u.includes('favicon') || u.endsWith('.svg') || u.includes('1x1');
}

/** Resolves relative (`/img.png`) and protocol-relative (`//cdn/img.png`) URLs against the page URL. */
function absolutizeImage(src = '', baseUrl = '') {
  const clean = (src || '')
    .replace(/\\u0026/g, '&')
    .replace(/\\\//g, '/')
    .trim();
  if (!clean) return null;
  try {
    return new URL(clean, baseUrl || undefined).toString();
  } catch {
    return clean;
  }
}

async function fetchInstagramEmbedMetadata(targetUrl) {
  const m = targetUrl.match(/instagram\.com\/(p|reel|tv)\/([A-Za-z0-9_-]+)/i);
  if (!m) return null;
  try {
    const embedUrl = `https://www.instagram.com/${m[1]}/${m[2]}/embed/captioned/`;
    const res = await fetchWithTimeout(
      embedUrl,
      {
        headers: {
          'User-Agent': SOCIAL_BOT_UA,
          Accept: 'text/html,application/xhtml+xml',
        },
      },
      4500
    );
    const html = await res.text();
    const imgMatch =
      html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/i) ||
      html.match(/<img[^>]+src="(https:\/\/[^"]*cdninstagram[^"]+)"/i) ||
      html.match(/"display_url"\s*:\s*"(https:[^"]+)"/i);
    let image = imgMatch ? absolutizeImage(imgMatch[1], 'https://www.instagram.com') : null;
    if (isBadPreviewImage(image)) image = null;
    const capMatch = html.match(/class="Caption"[^>]*>([\s\S]*?)<\/div>/i);
    const description = capMatch
      ? decodeHtmlEntities(capMatch[1].replace(/<[^>]+>/g, ' ')).slice(0, 220)
      : null;
    return image ? { image, title: null, description } : null;
  } catch {
    return null;
  }
}

function extractJsonLdImage(html = '') {
  const m = html.match(/"image"\s*:\s*(?:\[\s*)?"(https?:\/\/[^"\\]+)"/i);
  return m ? decodeHtmlEntities(m[1]) : null;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchMicrolinkFallback(targetUrl) {
  try {
    const apiUrl = `https://api.microlink.io/?url=${encodeURIComponent(targetUrl)}`;
    // Microlink regularly needs 8-10 s; the old 4.5 s cutoff guaranteed timeouts.
    const res = await fetchWithTimeout(apiUrl, {}, 12000);
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.status !== 'success' || !json?.data) return null;
    return {
      image: json.data.image?.url || json.data.logo?.url || null,
      title: json.data.title || null,
      description: json.data.description || null,
    };
  } catch {
    return null;
  }
}

async function fetchPreviewOnce(target, userAgent) {
  const res = await fetchWithTimeout(
    target,
    {
      headers: {
        'User-Agent': userAgent,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
      },
    },
    6000
  );
  const html = (await res.text()).slice(0, HTML_LIMIT);
  const pageUrl = res.url || target;

  const rawImage =
    extractMetaContent(html, 'property', 'og:image:secure_url') ||
    extractMetaContent(html, 'property', 'og:image') ||
    extractMetaContent(html, 'property', 'og:image:url') ||
    extractMetaContent(html, 'name', 'twitter:image') ||
    extractMetaContent(html, 'name', 'twitter:image:src') ||
    extractJsonLdImage(html);

  const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle =
    extractMetaContent(html, 'property', 'og:title') ||
    extractMetaContent(html, 'name', 'twitter:title') ||
    (titleTagMatch ? decodeHtmlEntities(titleTagMatch[1]) : null);

  return {
    image: isBadPreviewImage(rawImage) ? null : absolutizeImage(rawImage, pageUrl),
    title: isAntibotTitle(rawTitle) ? null : rawTitle,
    description:
      extractMetaContent(html, 'property', 'og:description') ||
      extractMetaContent(html, 'name', 'description') ||
      extractMetaContent(html, 'name', 'twitter:description') ||
      null,
  };
}

export async function fetchOgMetadata(rawUrl = '') {
  const cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl) return { image: null, title: null, description: null };

  const ytId = extractYouTubeId(cleanUrl);
  const fallbackYtImage = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;

  const target = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;

  let image = null;
  let title = null;
  let description = null;

  // Try crawler UA first for whitelisted sites (VK returns og:image only to it), then a browser UA.
  const userAgents = needsCrawlerUa(target) ? [SOCIAL_BOT_UA, DESKTOP_UA] : [DESKTOP_UA, SOCIAL_BOT_UA];
  for (const ua of userAgents) {
    try {
      const meta = await fetchPreviewOnce(target, ua);
      image = image || meta.image;
      title = title || meta.title;
      description = description || meta.description;
      if (image) break;
    } catch {
      // try next user agent
    }
  }

  image = image || fallbackYtImage;
  if (isBadPreviewImage(image)) {
    image = null;
  }

  if (!image && /instagram\.com/i.test(target)) {
    const igMeta = await fetchInstagramEmbedMetadata(target);
    if (igMeta) {
      image = igMeta.image || image;
      description = description || igMeta.description;
    }
  }

  // Fallback to Microlink when direct fetch missed the preview image (login walls, antibot pages).
  if (!image) {
    const fallback = await fetchMicrolinkFallback(target);
    if (fallback && !isBadPreviewImage(fallback.image)) {
      image = absolutizeImage(fallback.image, target) || image;
      title = title || (isAntibotTitle(fallback.title) ? null : fallback.title);
      description = description || fallback.description;
    }
  }

  return { image: image || fallbackYtImage, title, description };
}

/**
 * Persists a user-picked cover (gallery file, content:// or data URI) next to the downloaded
 * covers, because picker cache files can be purged by the system at any time.
 */
export async function saveCoverFromUri(uri = '') {
  if (!uri || !/^(file|content|data|https?):/i.test(uri)) return null;
  if (/^https?:/i.test(uri)) return cacheCoverImage(uri);
  try {
    const dirInfo = await FileSystem.getInfoAsync(COVERS_DIR);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(COVERS_DIR, { intermediates: true });
    }
    const extMatch = (uri.split('?')[0].match(/\.(jpe?g|png|webp|gif)$/i) || [])[1];
    const ext = (extMatch || 'jpg').toLowerCase();
    const dest = `${COVERS_DIR}own-${simpleHash(`${uri}-${Date.now()}`)}.${ext}`;
    await FileSystem.copyAsync({ from: uri, to: dest });
    const saved = await FileSystem.getInfoAsync(dest);
    if (!saved.exists || (saved.size || 0) < 512) {
      await FileSystem.deleteAsync(dest, { idempotent: true });
      return null;
    }
    return dest;
  } catch {
    return null;
  }
}

function simpleHash(str = '') {
  let h = 5381;
  for (let i = 0; i < str.length; i += 1) {
    h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h).toString(36);
}

/**
 * Downloads a remote cover into documentDirectory/covers and returns the local file URI.
 * Signed CDN links (Instagram) expire, so keeping the bytes on disk is what actually fixes "нет обложки".
 */
export async function cacheCoverImage(url = '') {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const dirInfo = await FileSystem.getInfoAsync(COVERS_DIR);
    if (!dirInfo.exists) {
      await FileSystem.makeDirectoryAsync(COVERS_DIR, { intermediates: true });
    }
    const extMatch = (url.split('?')[0].match(/\.(jpe?g|png|webp|gif)$/i) || [])[1];
    const ext = (extMatch || 'jpg').toLowerCase();
    const dest = `${COVERS_DIR}${simpleHash(url)}.${ext}`;
    const existing = await FileSystem.getInfoAsync(dest);
    if (existing.exists && (existing.size || 0) > 512) return dest;
    await FileSystem.downloadAsync(url, dest);
    const saved = await FileSystem.getInfoAsync(dest);
    if (!saved.exists || (saved.size || 0) < 512) {
      await FileSystem.deleteAsync(dest, { idempotent: true });
      return null;
    }
    return dest;
  } catch {
    return null;
  }
}
