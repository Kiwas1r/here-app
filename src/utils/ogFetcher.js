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
  return /(instagram\.com|instagr\.am|tiktok\.com|twitter\.com|x\.com|threads\.net|ozon\.ru|ozon\.by|wildberries\.ru|market\.yandex\.ru|avito\.ru)/i.test(url);
}

function isAntibotTitle(t = '') {
  return /^(antibot|access denied|just a moment|доступ ограничен|attention required|cloudflare)/i.test((t || '').trim());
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
    const res = await fetchWithTimeout(apiUrl, {}, 4500);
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

export async function fetchOgMetadata(rawUrl = '') {
  const cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl) return { image: null, title: null, description: null };

  const ytId = extractYouTubeId(cleanUrl);
  const fallbackYtImage = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;

  const target = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
  const social = isSocialPreviewUrl(target);

  let image = null;
  let title = null;
  let description = null;

  try {
    const res = await fetchWithTimeout(
      target,
      {
        headers: {
          'User-Agent': social
            ? 'TelegramBot (like TwitterBot)'
            : 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
      },
      4500
    );
    const html = (await res.text()).slice(0, 100000);

    image =
      extractMetaContent(html, 'property', 'og:image:secure_url') ||
      extractMetaContent(html, 'property', 'og:image') ||
      extractMetaContent(html, 'name', 'twitter:image') ||
      extractMetaContent(html, 'name', 'twitter:image:src') ||
      extractJsonLdImage(html) ||
      fallbackYtImage;

    if (image && image.startsWith('/')) {
      const origin = new URL(target).origin;
      image = `${origin}${image}`;
    }

    const titleTagMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const rawTitle =
      extractMetaContent(html, 'property', 'og:title') ||
      extractMetaContent(html, 'name', 'twitter:title') ||
      (titleTagMatch ? decodeHtmlEntities(titleTagMatch[1]) : null);
    title = isAntibotTitle(rawTitle) ? null : rawTitle;

    description =
      extractMetaContent(html, 'property', 'og:description') ||
      extractMetaContent(html, 'name', 'description') ||
      extractMetaContent(html, 'name', 'twitter:description') ||
      null;
  } catch {
    image = fallbackYtImage;
  }

  // Fallback to Microlink when direct fetch missed the preview image (e.g., Instagram/TikTok/X login wall)
  if (!image) {
    const fallback = await fetchMicrolinkFallback(target);
    if (fallback) {
      image = fallback.image || image;
      title = title || fallback.title;
      description = description || fallback.description;
    }
  }

  return { image: image || fallbackYtImage, title, description };
}
