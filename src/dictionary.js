import { readFileSync } from 'node:fs';
import englishWords from 'an-array-of-english-words' with { type: 'json' };
import { EN_MIN_LETTERS, key, head, tail } from './text.js';

const MIN_NEXT_FOR_START = 5;
const EN_STARTS = ['apple', 'music', 'garden', 'planet', 'window', 'river', 'dragon', 'summer', 'coffee', 'rocket',
  'mountain', 'orange', 'pencil', 'castle', 'forest', 'bridge', 'island', 'guitar', 'winter', 'friend'];

function indexByHead(lang, keys) {
  const index = new Map();
  for (const k of keys) {
    const h = head(lang, k);
    if (!index.has(h)) index.set(h, []);
    index.get(h).push(k);
  }
  return index;
}

export function loadWords() {
  const lines = readFileSync(new URL('../data/vi.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean);
  const all = lines.map((l) => l.replace('*', ''));
  const index = indexByHead('vi', new Set(all.map(key)));
  const starts = lines
    .filter((l) => l.endsWith('*'))
    .map((l) => l.slice(0, -1))
    .filter((w) => (index.get(tail('vi', key(w)))?.length ?? 0) >= MIN_NEXT_FOR_START);
  return { vi: { all, starts }, en: { all: englishWords.filter((w) => w.length >= EN_MIN_LETTERS && /^[a-z]+$/.test(w)), starts: EN_STARTS } };
}

export class Dictionary {
  constructor({ words, store, online }) {
    this.store = store;
    this.online = online;
    this.langs = {};
    for (const [lang, { all, starts }] of Object.entries(words)) {
      const keys = new Set(all.map(key));
      this.langs[lang] = { keys, starts, index: indexByHead(lang, keys) };
    }
  }

  /** true | false | null (chưa tra được). */
  async check(guildId, lang, word) {
    if (this.langs[lang].keys.has(key(word)) || this.store.isCustom(guildId, lang, word)) return true;
    const saved = this.store.onlineResult(lang, word);
    if (saved !== undefined) return saved;
    const found = await this.online(lang, word);
    if (found !== null) this.store.saveOnline(lang, word, found);
    return found;
  }

  hasNext(guildId, lang, word, isUsed) {
    const t = tail(lang, key(word));
    return (
      (this.langs[lang].index.get(t) ?? []).some((k) => !isUsed(k)) ||
      this.store.extraWords(guildId, lang).some((k) => head(lang, k) === t && !isUsed(k))
    );
  }

  randomStart(lang) {
    const { starts } = this.langs[lang];
    return starts[Math.floor(Math.random() * starts.length)];
  }

  add(guildId, lang, word) { this.store.addCustom(guildId, lang, word); }
}
