import { EN_MIN_LETTERS, head, key, parse, spellings } from './text.js';

const HEADERS = { 'User-Agent': 'NoiTuBot/1.0 (Discord word game)' };

const SECTION = {
  'vi.wiktionary.org': { vi: /\{\{-vie-\}\}|\{\{langname\|vi\}\}|^==\s*Tiếng Việt\s*==/im },
  'en.wiktionary.org': { vi: /^==\s*Vietnamese\s*==\s*$/m, en: /^==\s*English\s*==\s*$/m },
};

const DEFAULT_PAUSE = 30;
const CALENDAR = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
]);

function languageSection(host, lang, content) {
  const start = SECTION[host][lang].exec(content);
  if (!start) return '';
  const body = content.slice(start.index + start[0].length);
  return body.split(/^==[^=\n]+==[ \t]*$|^----+[ \t]*$|^\{\{langname\|[a-z-]+\}\}[ \t]*$/m)[0];
}

function wikiSenses(host, lang, content, title = '') {
  const body = languageSection(host, lang, content);
  const definition = /^#[ \t]*(?![#:*])([^\s#:*].*)$/gm;
  if (lang === 'vi') return [...body.matchAll(definition)].map((match) => match[1]);
  const sections = body.split(/^={3,}\s*([^=\n]+?)\s*={3,}[ \t]*$/m);
  const senses = [];
  for (let i = 1; i < sections.length; i += 2) {
    const pos = sections[i].trim().toLowerCase();
    if (pos === 'proper noun' && !CALENDAR.has(title.toLowerCase())) continue;
    for (const match of sections[i + 1].matchAll(definition)) senses.push(match[1]);
  }
  return senses;
}

function plainSense(sense) {
  return sense.replace(/\{\{(?:l|m|link|mention|w|wikipedia)\|(?:[a-z-]+\|)?([^|{}]+)(?:\|[^{}]*)?\}\}/gi, '$1')
    .replace(/\{\{(?:[^|{}]+ of)\|[a-z-]+\|([^|{}]+)(?:\|[^{}]*)?\}\}/gi, (_, word) => `Variant of ${word}`)
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/<ref\b[^>]*>.*?<\/ref>|<[^>]*>|'{2,}/gi, '')
    .replace(/\s+/g, ' ').trim();
}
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
  return lang === 'en' ? wikiSenses(host, lang, content, page.title).length > 0 : SECTION[host][lang].test(content);
}

async function wikiQuery(host, request, options) {
  const params = new URLSearchParams({ ...WIKI_QUERY, ...options });
  const res = await request(`https://${host}/w/api.php?${params}`);
  const data = await res.json();
  if (!res.ok || data.error || data.warnings) throw new Error(data.error?.code ?? 'Lỗi truy vấn Wiktionary');
  return data;
}

const wiktionary = (host) => ({ host, async find(lang, word, request, explain = false) {
  // Trang có thể đặt tên theo kiểu bỏ dấu nào cũng được.
  const variants = spellings(word);
  if (lang === 'en') variants.push(variants[0][0].toUpperCase() + variants[0].slice(1));
  const titles = [...new Set(variants)].join('|');
  const pages = (await wikiQuery(host, request, { titles, redirects: '1' })).query?.pages;
  if (!pages?.length) throw new Error(`${host}: phản hồi lạ`);
  for (const page of pages) {
    if (!matches(host, lang, page)) continue;
    const url = wikiLink(host, lang, page.title ?? word);
    if (!explain) return { url };
    const definitions = wikiSenses(host, lang, page.revisions[0].slots.main.content, page.title)
      .map(plainSense).filter((text) => /\p{L}/u.test(text) && !text.includes('{{'));
    if (definitions.length) return { url, definitions };
  }
} });

const dictionaryApi = { host: 'api.dictionaryapi.dev', async find(_lang, word, request) {
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
  const res = await request(url);
  if (res.status === 404) return;
  const entries = await res.json();
  const matches = Array.isArray(entries) && entries.filter((entry) => entry.word?.toLowerCase() === word);
  const meanings = matches && matches.flatMap((entry) => entry.meanings ?? []).filter((meaning) => meaning.definitions?.length);
  if (!meanings?.length) {
    throw new Error('Thiếu định nghĩa phù hợp');
  }
  const eligible = meanings.filter((m) => CALENDAR.has(word) || !/^proper noun$/i.test(m.partOfSpeech));
  if (!eligible.length) return;
  return { url, definitions: eligible.flatMap((m) => m.definitions.map((sense) => sense.definition)).filter(Boolean) };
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
    const entry = await search(SOURCES[lang], ({ find }, request) => find(lang, key(word), request));
    if (!entry) return entry;
    onSource?.(entry.url);
    return true;
  }

  lookupOnline.definitions = async (lang, word, preferredUrl) => {
    const sources = [...SOURCES[lang]];
    const preferred = sources.findIndex(({ host }) => preferredUrl?.startsWith(`https://${host}/`));
    if (preferred > 0) sources.unshift(...sources.splice(preferred, 1));
    const normalized = key(word);
    const entries = await Promise.all(sources.map((source) => search([source], async ({ find }, request) => {
      const entry = await find(lang, normalized, request, true);
      return entry?.definitions?.length ? entry : undefined;
    })));
    return entries.filter(Boolean);
  };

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
            const entry = await find(lang, word, request);
            if (entry) return { word, url: entry.url };
          }
          cursor = data.continue;
        } while (cursor);
      }
    });
  };
  return lookupOnline;
}
