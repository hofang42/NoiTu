import { key } from './text.js';

const HEADERS = { 'User-Agent': 'NoiTuBot/1.0 (Discord word game)' };

const SECTION = {
  'vi.wiktionary.org': { vi: /\{\{-vie-\}\}|\{\{langname\|vi\}\}|^==\s*Tiếng Việt\s*==/im },
  'en.wiktionary.org': { vi: /^==\s*Vietnamese\s*==\s*$/m, en: /^==\s*English\s*==\s*$/m },
};

async function request(fetchFn, url) {
  return fetchFn(url, { headers: HEADERS, signal: AbortSignal.timeout(5000) });
}

const wiktionary = (host) => async (lang, word, fetchFn) => {
  // Hỏi cả hai kiểu bỏ dấu vì trang có thể đặt tên theo kiểu nào cũng được.
  const titles = [...new Set([word, key(word)])].join('|');
  const params = new URLSearchParams({
    action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
    redirects: '1', format: 'json', formatversion: '2', titles,
  });
  const res = await request(fetchFn, `https://${host}/w/api.php?${params}`);
  if (!res.ok) throw new Error(`${host}: HTTP ${res.status}`);
  const pages = (await res.json()).query?.pages;
  if (!pages) throw new Error(`${host}: phản hồi lạ`);
  return pages.some((p) => SECTION[host][lang].test(p.revisions?.[0]?.slots.main.content ?? ''));
};

async function dictionaryApi(_lang, word, fetchFn) {
  const res = await request(fetchFn, `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`dictionaryapi.dev: HTTP ${res.status}`);
  return true;
}

const SOURCES = {
  vi: [wiktionary('vi.wiktionary.org'), wiktionary('en.wiktionary.org')],
  en: [dictionaryApi, wiktionary('en.wiktionary.org')],
};

/** true: có; false: mọi nguồn đều không có; null: có nguồn lỗi nên chưa kết luận được. */
export async function lookupOnline(lang, word, fetchFn = fetch) {
  let failed = false;
  for (const source of SOURCES[lang]) {
    try {
      if (await source(lang, word, fetchFn)) return true;
    } catch (e) {
      failed = true;
      console.warn('Tra online lỗi:', e.message);
    }
  }
  return failed ? null : false;
}
