import { EN } from './en.js';

/** Ngôn ngữ bot trả lời. Câu gốc tiếng Việt nằm ngay trong code, bản dịch nằm ở en.js. */
export const BOT_LANGS = { vi: 'Tiếng Việt', en: 'English' };
const LOCALES = { vi: 'vi-VN', en: 'en-US' };

/**
 * Hàm dịch `t` của một ngôn ngữ: t('câu') hoặc t`câu có ${giá trị}`.
 * Khoá trong en.js là câu tiếng Việt với giá trị thay bằng {0}, {1}... Câu chưa dịch thì giữ tiếng Việt.
 */
function translator(lang) {
  const book = lang === 'en' ? EN : {};
  const t = (text, ...values) => {
    const key = typeof text === 'string' ? text : text.reduce((all, part, i) => `${all}{${i - 1}}${part}`);
    const said = book[key] ?? key;
    return values.length ? said.replace(/\{(\d+)\}/g, (_, i) => String(values[i])) : said;
  };
  t.lang = lang;
  t.locale = LOCALES[lang];
  t.coins = (n) => n.toLocaleString(t.locale);
  return t;
}
export const VI = translator('vi');
export const EN_T = translator('en');

/** Hàm dịch cho một người, hoặc cho cả server nếu bỏ trống `userId`. */
export const speak = (store, guildId, userId) => (store.lang(guildId, userId) === 'en' ? EN_T : VI);

/** Mã gõ trong lệnh của một món, luôn là tiếng Anh như tên lệnh: dùng `en` hoặc tên tiếng Anh viết liền. */
export const code = (x) => x.en ?? EN_T(x.name).toLowerCase().replace(/[^a-z]/g, '');
/** Mã tiếng Việt cũ, không hiện ra nữa nhưng vẫn gõ được. */
export const oldCode = (x) => x.key ?? x.id;
/** Tìm món theo mã mới hoặc mã cũ, bỏ qua dấu câu (`T-Rex` là `trex`). */
export const byCode = (list, text) => {
  const typed = text.toLowerCase().replace(/[^\p{L}\d]/gu, '');
  return list.find((x) => oldCode(x) === typed) ?? list.find((x) => code(x) === typed);
};
