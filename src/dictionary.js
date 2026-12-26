import { readFileSync } from 'node:fs';
import englishWords from 'an-array-of-english-words' with { type: 'json' };
import { EN_MIN_LETTERS, key, head, tail } from './text.js';

const MIN_NEXT_FOR_START = 5;
/** Từ ngắn hơn thì xáo chữ quá dễ. */
const MIN_PUZZLE_LETTERS = 4;
const EN_SURNAMES = new Set(
  readFileSync(new URL('../data/en-surnames.txt', import.meta.url), 'utf8').trim().split(/\r?\n/),
);
const isSurnameOnly = (lang, word) => lang === 'en' && EN_SURNAMES.has(word);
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

const readLines = (name) => readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean);

export function loadWords() {
  const lines = readLines('vi.txt');
  // Phần bổ sung chỉ để chấm từ người chơi gõ. Từ mở đầu và câu đố vẫn lấy từ các từ thông dụng của vi.txt.
  const all = [...lines.map((l) => l.replace('*', '')), ...readLines('vi-extra.txt')];
  const index = indexByHead('vi', new Set(all.map(key)));
  const common = lines.filter((l) => l.endsWith('*')).map((l) => l.slice(0, -1));
  // Câu đố xáo chữ không cần nối tiếp được, nên dùng được mọi từ thông dụng.
  const puzzles = common.filter((w) => key(w).replace(' ', '').length >= MIN_PUZZLE_LETTERS);
  const starts = common
    .filter((w) => (index.get(tail('vi', key(w)))?.length ?? 0) >= MIN_NEXT_FOR_START);
  const en = englishWords.filter((w) => w.length >= EN_MIN_LETTERS && /^[a-z]+$/.test(w) && !isSurnameOnly('en', w));
  return { vi: { all, starts, puzzles }, en: { all: en, starts: EN_STARTS } };
}

export class Dictionary {
  constructor({ words, store, online }) {
    this.store = store;
    this.online = online;
    this.langs = {};
    for (const [lang, { all, starts, puzzles = starts }] of Object.entries(words)) {
      const keys = new Set(all.map(key));
      this.langs[lang] = { keys, starts, puzzles, index: indexByHead(lang, keys) };
    }
  }

  /** true | false | null (chưa tra được). */
  async check(guildId, lang, word) {
    word = key(word);
    if (this.langs[lang].keys.has(word) || this.store.isCustom(guildId, lang, word)) return true;
    if (isSurnameOnly(lang, word)) return false;
    const saved = this.store.onlineResult(lang, word);
    if (saved !== undefined) return saved;
    let source;
    const found = await this.online(lang, word, (url) => { source = url; });
    if (!found && (this.store.onlineResult(lang, word) || this.store.isCustom(guildId, lang, word))) return true;
    if (found !== null) this.store.saveOnline(lang, word, found, source);
    return found;
  }

  /** Có trong dữ liệu sẵn của bot, không tra mạng. */
  has(lang, word) { return this.langs[lang].keys.has(key(word)); }

  /** Một từ tiếng Việt thông dụng để làm câu đố. */
  randomCommon(random = Math.random) {
    const { puzzles } = this.langs.vi;
    return puzzles[Math.floor(random() * puzzles.length)];
  }

  sourceKind(guildId, lang, word) {
    if (this.langs[lang].keys.has(key(word))) return 'local';
    if (this.store.isCustom(guildId, lang, word)) return 'custom';
    return 'online';
  }

  hasNext(guildId, lang, word, isUsed) {
    const t = tail(lang, key(word));
    return (
      (this.langs[lang].index.get(t) ?? []).some((k) => !isUsed(k)) ||
      this.store.extraWords(guildId, lang).some((k) =>
        head(lang, k) === t && !isUsed(k) && (!isSurnameOnly(lang, k) || this.store.isCustom(guildId, lang, k)))
    );
  }

  async canContinue(guildId, lang, word, isUsed) {
    if (this.hasNext(guildId, lang, word, isUsed)) return true;
    if (!this.online.findNext) return false;
    const blocked = (candidate) => isUsed(candidate) || isSurnameOnly(lang, candidate);
    const match = await this.online.findNext(lang, tail(lang, key(word)), blocked);
    if (match) {
      this.store.saveOnline(lang, match.word, true, match.url);
      return true;
    }
    // Có thể vừa có từ mới từ quản trị viên hoặc kênh khác.
    return this.hasNext(guildId, lang, word, isUsed) || match;
  }

  randomStart(lang, guildId, isUsed = () => false) {
    const { starts, keys } = this.langs[lang];
    const offset = Math.floor(Math.random() * starts.length);
    const playable = (word) => {
      const k = key(word);
      return !isUsed(k) && this.hasNext(guildId, lang, word, (next) => next === k || isUsed(next));
    };
    for (let i = 0; i < starts.length; i++) {
      const word = starts[(offset + i) % starts.length];
      if (playable(word)) return word;
    }
    // Danh sách mở đầu tiếng Anh ngắn hơn cửa sổ khóa 50 lượt.
    if (lang === 'en') {
      for (const word of keys) {
        if (playable(word)) return word;
      }
    }
    return starts[offset];
  }

  add(guildId, lang, word) { this.store.addCustom(guildId, lang, word); }
}
