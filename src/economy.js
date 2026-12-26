export const START_COINS = 10_000;
export const WORD_COINS = 100;
export const WIN_COINS = 2_000;
export const BET_MIN = 100;
export const BET_MAX = 250_000;
export const ROUND_MS = 30_000;
/** Cho xu: tối thiểu mỗi lần, và tổng mỗi người được cho / được nhận trong một ngày. */
export const GIFT_MIN = 100;
export const GIFT_DAILY = 100_000;

export const COIN = '🪙';
/** Điểm danh: tăng dần theo chuỗi ngày liên tiếp, tối đa ở ngày thứ 7. */
export const dailyReward = (streak) => 1_000 + 500 * (Math.min(streak, 7) - 1);
export const VTV_COINS = 300;
/** Thưởng thêm cho người dẫn đầu một trận Vua Tiếng Việt nhiều câu. */
export const VTV_WIN_COINS = 1_000;
export const WOLF_COINS = 1_000;

/** Ngày theo giờ Việt Nam (UTC+7), dạng "2026-12-18"; hạn mức cho xu tính lại lúc 0 giờ. */
export const vnDay = (now) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);

/** Số phút còn lại tới 0 giờ Việt Nam, từ 1 đến 1440. */
export const minutesToMidnight = (now) => Math.ceil((86_400_000 - (now + 7 * 3600_000) % 86_400_000) / 60_000);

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

/** Tài xỉu: 3 xúc xắc, ván dài hơn bầu cua vì có nhiều cửa để chọn. */
export const TX_ROUND_MS = 45_000;
/**
 * Cược đúng tổng thì ăn bấy nhiêu lần tiền cược. Tổng càng hiếm trả càng cao, và luôn thấp hơn mức hoà vốn
 * (tổng 10 ra 27/216, hoà vốn ở 7 lần): trả đồng giá 10 lần thì cược 10 và 11 mãi sẽ ra xu vô hạn.
 */
export const TOTAL_ODDS = {
  3: 180, 4: 60, 5: 30, 6: 18, 7: 12, 8: 8, 9: 7, 10: 6, 11: 6, 12: 7, 13: 8, 14: 12, 15: 18, 16: 30, 17: 60, 18: 180,
};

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

export function giftReply(r, to, t) {
  switch (r.error) {
    case 'self': return t('Không cho chính mình xu được.');
    case 'range': return t`Mỗi lần cho ít nhất ${t.coins(GIFT_MIN)} ${COIN}.`;
    case 'poor': return t`Bạn chỉ còn ${t.coins(r.coins)} ${COIN}.`;
    case 'sendCap': return t`Mỗi ngày cho tối đa ${t.coins(GIFT_DAILY)} ${COIN}. Hôm nay bạn còn cho được ${t.coins(r.left)} ${COIN}.`;
    case 'recvCap': return t`Mỗi ngày nhận tối đa ${t.coins(GIFT_DAILY)} ${COIN}. Hôm nay <@${to}> còn nhận được ${t.coins(r.left)} ${COIN}.`;
  }
  return t('Không cho được.');
}
