function decodeEntities(str = '') {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&laquo;/gi, '«')
    .replace(/&raquo;/gi, '»');
}

export function extractArticleTextFromHtml(html = '') {
  if (!html) return '';

  // Focus on <article> or <main> if present
  const articleMatch =
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const scope = articleMatch ? articleMatch[1] : html;

  // Strip scripts, styles, navs, headers, footers
  const cleaned = scope
    .replace(/<(script|style|noscript|nav|header|footer|aside|svg)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|h1|h2|h3|h4|li|blockquote|div)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeEntities(cleaned)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 25)
    .join('\n\n');

  return text.slice(0, 12000);
}

export async function fetchReadableArticle(rawUrl = '') {
  const cleanUrl = (rawUrl || '').trim();
  if (!cleanUrl) return { text: '', error: 'Нет ссылки' };

  const target = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const res = await fetch(target, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
      },
    });
    const html = await res.text();
    const text = extractArticleTextFromHtml(html);
    if (!text) {
      return { text: '', error: 'Не удалось извлечь текст статьи со страницы.' };
    }
    return { text, error: null };
  } catch {
    return { text: '', error: 'Страница недоступна для чтения офлайн.' };
  } finally {
    clearTimeout(timer);
  }
}
