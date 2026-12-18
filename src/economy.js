export const START_COINS = 10_000;
export const WORD_COINS = 100;
export const WIN_COINS = 2_000;
export const BET_MIN = 100;
export const BET_MAX = 250_000;
export const ROUND_MS = 30_000;

/** Thứ tự giống bảng của Neko: Nai, Bầu, Gà / Cá, Cua, Tôm. */
export const ANIMALS = [
  { id: 'nai', name: 'Nai', fallback: '🦌' },
  { id: 'bau', name: 'Bầu', fallback: '🍐' },
  { id: 'ga', name: 'Gà', fallback: '🐓' },
  { id: 'ca', name: 'Cá', fallback: '🐟' },
  { id: 'cua', name: 'Cua', fallback: '🦀' },
  { id: 'tom', name: 'Tôm', fallback: '🦐' },
];
export const ANIMAL = Object.fromEntries(ANIMALS.map((a) => [a.id, a]));

export const formatCoins = (n) => n.toLocaleString('vi-VN');

/** "1.000", "1,000", "1000", "1k", "2.5k" → số nguyên; sai dạng → null. */
export function parseAmount(text) {
  const t = String(text).trim().toLowerCase().replace(/\s+/g, '');
  const k = /^(\d+(?:[.,]\d+)?)k$/.exec(t);
  if (k) {
    const n = Number(k[1].replace(',', '.')) * 1000;
    return Number.isInteger(n) ? n : null;
  }
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ''));
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** Số xu nhận về cho một cược: hoàn gốc + tiền cược × số lần trúng. */
export const payout = (amount, hits) => (hits ? amount * (hits + 1) : 0);
