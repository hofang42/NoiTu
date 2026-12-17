import { spellings } from './text.js';

const HEADERS = { 'User-Agent': 'NoiTuBot/1.0 (Discord word game)' };

const SECTION = {
  'vi.wiktionary.org': { vi: /\{\{-vie-\}\}|\{\{langname\|vi\}\}|^==\s*Tiếng Việt\s*==/im },
  'en.wiktionary.org': { vi: /^==\s*Vietnamese\s*==\s*$/m, en: /^==\s*English\s*==\s*$/m },
};

const DEFAULT_PAUSE = 30;

const wiktionary = (host) => ({ host, async find(lang, word, request) {
  // Trang có thể đặt tên theo kiểu bỏ dấu nào cũng được.
  const titles = spellings(word).join('|');
  const params = new URLSearchParams({
    action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
    redirects: '1', format: 'json', formatversion: '2', titles,
  });
  const res = await request(`https://${host}/w/api.php?${params}`);
  const pages = (await res.json()).query?.pages;
  if (!pages) throw new Error(`${host}: phản hồi lạ`);
  return pages.some((p) => SECTION[host][lang].test(p.revisions?.[0]?.slots.main.content ?? ''));
} });

const dictionaryApi = { host: 'api.dictionaryapi.dev', async find(_lang, word, request) {
  const res = await request(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
  return res.status !== 404;
} };

const SOURCES = {
  vi: [wiktionary('vi.wiktionary.org'), wiktionary('en.wiktionary.org')],
  en: [dictionaryApi, wiktionary('en.wiktionary.org')],
};

/**
 * Hàm trả về: true là có; false là mọi nguồn đều không có; null là có nguồn lỗi nên chưa kết luận được.
 * Nguồn bị lỗi được tạm nghỉ để không gọi dồn và không làm chậm các lượt sau.
 */
export function createLookup({ fetchFn = fetch, now = Date.now } = {}) {
  const pausedUntil = new Map();

  return async function lookupOnline(lang, word) {
    let failed = false;
    for (const { host, find } of SOURCES[lang]) {
      if ((pausedUntil.get(host) ?? 0) > now()) {
        failed = true;
        continue;
      }
      let pause = DEFAULT_PAUSE;
      const request = async (url) => {
        const res = await fetchFn(url, { headers: HEADERS, signal: AbortSignal.timeout(5000) });
        if (!res.ok && res.status !== 404) {
          pause = Number(res.headers?.get('retry-after')) || DEFAULT_PAUSE;
          throw new Error(`HTTP ${res.status}`);
        }
        return res;
      };
      try {
        if (await find(lang, word, request)) return true;
      } catch (e) {
        failed = true;
        pausedUntil.set(host, now() + pause * 1000);
        console.warn(`Tra online lỗi, ${host} nghỉ ${pause} giây: ${e.message}`);
      }
    }
    return failed ? null : false;
  };
}
