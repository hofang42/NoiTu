export const LANGS = { vi: 'Tiếng Việt', en: 'English' };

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

export const head = (lang, k) => (lang === 'vi' ? k.split(' ')[0] : k[0]);
export const tail = (lang, k) => (lang === 'vi' ? k.split(' ').at(-1) : k.at(-1));
