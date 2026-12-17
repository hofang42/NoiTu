export const LANGS = { vi: 'Tiếng Việt', en: 'English' };
/** Từ tiếng Anh phải có ít nhất chừng này chữ cái. */
export const EN_MIN_LETTERS = 2;

const SHAPE = { vi: /^\p{L}+ \p{L}+$/u, en: /^[a-z]+$/ };

/** Trả về từ đã chuẩn hoá nếu tin nhắn có dạng một lượt chơi, ngược lại null. */
export function parse(lang, text) {
  const word = text.normalize('NFC').toLowerCase().trim().replace(/\s+/g, ' ');
  return word.length <= 60 && SHAPE[lang].test(word) ? word : null;
}

/** Dạng so sánh: coi hai kiểu bỏ dấu là một (hòa = hoà, thủy = thuỷ). */
export function key(word) {
  return word
    .normalize('NFC')
    .toLowerCase()
    .split(' ')
    .map((s) => s.normalize('NFD').replace(/(o(?=.[ae]$)|u(?=.y$))([̣̀́̃̉])(.)$/, '$1$3$2').normalize('NFC'))
    .join(' ');
}

/** Mọi cách bỏ dấu của từ, để tra ở nguồn chỉ có một kiểu viết. */
export function spellings(word) {
  return key(word).split(' ').reduce((words, s) => {
    const old = s.normalize('NFD').replace(/(o(?=[ae])|(?<!q)u(?=y))([aey])([\u0300\u0301\u0303\u0309\u0323])$/, '$1$3$2').normalize('NFC');
    return words.flatMap((w) => [...new Set([s, old])].map((x) => (w ? w + ' ' + x : x)));
  }, ['']);
}

export const head = (lang, k) => (lang === 'vi' ? k.split(' ')[0] : k[0]);
export const tail = (lang, k) => (lang === 'vi' ? k.split(' ').at(-1) : k.at(-1));
