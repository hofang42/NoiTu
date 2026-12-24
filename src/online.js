import { EN_MIN_LETTERS, head, key, parse, spellings } from './text.js';

const HEADERS = { 'User-Agent': 'NoiTuBot/1.0 (Discord word game)' };

const SECTION = {
  'vi.wiktionary.org': { vi: /\{\{-vie-\}\}|\{\{langname\|vi\}\}|^==\s*Tiếng Việt\s*==/im },
  'en.wiktionary.org': { vi: /^==\s*Vietnamese\s*==\s*$/m, en: /^==\s*English\s*==\s*$/m },
};

const DEFAULT_PAUSE = 30;
const WIKI_QUERY = {
  action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main',
  format: 'json', formatversion: '2',
};

function wikiLink(host, lang, title) {
  const section = lang === 'en' ? '#English' : '#Vietnamese';
  return `https://${host}/wiki/${encodeURIComponent(title)}${host === 'en.wiktionary.org' ? section : ''}`;
}

function matches(host, lang, page) {
  if (page.missing || page.invalid) return false;
  const content = page.revisions?.[0]?.slots?.main?.content;
  if (typeof content !== 'string') throw new Error('Thiếu nội dung mục từ');
  return SECTION[host][lang].test(content);
}

async function wikiQuery(host, request, options) {
  const params = new URLSearchParams({ ...WIKI_QUERY, ...options });
  const res = await request(`https://${host}/w/api.php?${params}`);
  const data = await res.json();
  if (!res.ok || data.error || data.warnings) throw new Error(data.error?.code ?? 'Lỗi truy vấn Wiktionary');
  return data;
}

const wiktionary = (host) => ({ host, async find(lang, word, request) {
  // Trang có thể đặt tên theo kiểu bỏ dấu nào cũng được.
  const variants = spellings(word);
  if (lang === 'en') variants.push(variants[0][0].toUpperCase() + variants[0].slice(1));
  const titles = [...new Set(variants)].join('|');
  const pages = (await wikiQuery(host, request, { titles, redirects: '1' })).query?.pages;
  if (!pages?.length) throw new Error(`${host}: phản hồi lạ`);
  const page = pages.find((p) => matches(host, lang, p));
  return page && wikiLink(host, lang, page.title ?? word);
} });

const dictionaryApi = { host: 'api.dictionaryapi.dev', async find(_lang, word, request) {
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
  const res = await request(url);
  if (res.status === 404) return;
  const entries = await res.json();
  if (!Array.isArray(entries) || !entries.some((entry) =>
    entry.word?.toLowerCase() === word && entry.meanings?.some((meaning) => meaning.definitions?.length))) {
    throw new Error('Thiếu định nghĩa phù hợp');
  }
  return url;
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

  async function search(sources, visit) {
    let failed = false;
    for (const source of sources) {
      const { host } = source;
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
        const result = await visit(source, request);
        if (result) return result;
      } catch (e) {
        failed = true;
        pausedUntil.set(host, now() + pause * 1000);
        console.warn(`Tra online lỗi, ${host} nghỉ ${pause} giây: ${e.message}`);
      }
    }
    return failed ? null : false;
  }

  async function lookupOnline(lang, word, onSource) {
    const url = await search(SOURCES[lang], ({ find }, request) => find(lang, key(word), request));
    if (!url) return url;
    onSource?.(url);
    return true;
  }

  lookupOnline.findNext = async (lang, first, isUsed) => {
    const prefixes = lang === 'vi' ? spellings(first).map((s) => s + ' ') : [first, first.toUpperCase()];
    const hosts = SOURCES[lang].filter((s) => s !== dictionaryApi);
    const deadline = now() + 12_000;
    return search(hosts, async ({ host, find }, request) => {
      for (const gapprefix of prefixes) {
        let cursor = {};
        do {
          if (now() >= deadline) throw new Error('Hết thời gian kiểm tra đường nối');
          const data = await wikiQuery(host, request, {
            generator: 'allpages', gapprefix, gaplimit: '50', prop: 'info|revisions', ...cursor,
          });
          if (!data.batchcomplete && !data.continue) throw new Error('Kết quả chưa đầy đủ');
          const pages = data.query?.pages ?? [];
          const redirects = [];
          for (const page of pages) {
            const word = parse(lang, page.title);
            if (!word || (lang === 'en' && word.length < EN_MIN_LETTERS)) continue;
            // Chỉ nhận tiêu đề mà lượt tra trực tiếp cũng có thể tìm thấy.
            if (page.title !== word && !(lang === 'en' && page.title === first.toUpperCase() + word.slice(1))) continue;
            const k = key(word);
            if (head(lang, k) !== first || isUsed(k)) continue;
            if (page.redirect) redirects.push(word);
            else if (matches(host, lang, page)) return { word, url: wikiLink(host, lang, page.title) };
          }
          for (const word of redirects) {
            if (now() >= deadline) throw new Error('Hết thời gian kiểm tra chuyển hướng');
            const url = await find(lang, word, request);
            if (url) return { word, url };
          }
          cursor = data.continue;
        } while (cursor);
      }
    });
  };
  return lookupOnline;
}
