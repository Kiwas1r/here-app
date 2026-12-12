export function parseSearchQuery(raw = '') {
  const tokens = (raw || '').trim().split(/\s+/).filter(Boolean);
  const tags = [];
  const sites = [];
  let unreadFilter = null;
  let pinnedFilter = null;
  const textTerms = [];

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (lower.startsWith('#') && lower.length > 1) {
      tags.push(lower.slice(1));
    } else if (lower.startsWith('site:') && lower.length > 5) {
      sites.push(lower.slice(5));
    } else if (lower === 'is:unread') {
      unreadFilter = true;
    } else if (lower === 'is:read') {
      unreadFilter = false;
    } else if (lower === 'is:pinned') {
      pinnedFilter = true;
    } else {
      textTerms.push(lower);
    }
  }

  return { tags, sites, unreadFilter, pinnedFilter, textTerms };
}

export function matchesSearch(item, parsed) {
  const { tags, sites, unreadFilter, pinnedFilter, textTerms } = parsed;

  if (unreadFilter === true && item.read) return false;
  if (unreadFilter === false && !item.read) return false;
  if (pinnedFilter === true && !item.pinned) return false;

  if (tags.length > 0) {
    const itemTags = (item.tags || []).map((t) => t.toLowerCase());
    if (!tags.every((t) => itemTags.some((it) => it.includes(t)))) return false;
  }

  if (sites.length > 0) {
    const url = (item.url || '').toLowerCase();
    if (!sites.every((s) => url.includes(s))) return false;
  }

  if (textTerms.length > 0) {
    const haystack = [
      item.title,
      item.quote,
      item.note,
      item.articleText,
      item.url,
      ...(item.tags || []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    if (!textTerms.every((term) => haystack.includes(term))) return false;
  }

  return true;
}

export function getOneYearAgoItems(items = []) {
  const now = Date.now();
  const oneYearMs = 365 * 24 * 60 * 60 * 1000;
  const windowMs = 10 * 24 * 60 * 60 * 1000;
  return items.filter(
    (it) =>
      !it.archived &&
      it.createdAt &&
      Math.abs(now - it.createdAt - oneYearMs) <= windowMs
  );
}
