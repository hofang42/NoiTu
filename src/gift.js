import { COIN } from './economy.js';

/** Từ mức này thì dùng câu dành cho đại gia, dưới mức kia thì dùng câu cho quà nhỏ. */
export const GIFT_BIG = 20_000;
export const GIFT_SMALL = 1_000;

/** Mỗi câu phải có đủ người cho (a), người nhận (b) và số xu (n), để đọc câu nào cũng biết ai cho ai bao nhiêu. */
export const GIFT_LINES = {
  small: [
    (t, a, b, n) => t`🍬 ${a} dúi cho ${b} ${n} mua kẹo.`,
    (t, a, b, n) => t`🐜 Của ít lòng nhiều, ${a} gửi ${b} ${n}.`,
    (t, a, b, n) => t`🧋 ${a} góp cho ${b} ${n} mua trà sữa, thiếu thì tự bù nhé.`,
    (t, a, b, n) => t`🪙 Leng keng! ${a} thả ${n} vào túi ${b}.`,
    (t, a, b, n) => t`🤏 ${a} cho ${b} ${n}. Một chút thôi nhưng vẫn là lộc.`,
  ],
  normal: [
    (t, a, b, n) => t`🧧 ${a} phát lộc! ${b} hứng được ${n}.`,
    (t, a, b, n) => t`🎁 Ting ting! ${b} vừa nhận ${n} từ ${a}.`,
    (t, a, b, n) => t`🌧️ Trời đổ mưa xu, ${a} làm rơi ${n} trúng đầu ${b}.`,
    (t, a, b, n) => t`🦊 ${a} rỉ tai ${b}: "Cầm lấy ${n}, đừng kể ai nha." Cả kênh nghe hết rồi.`,
    (t, a, b, n) => t`🍀 Hôm nay ${b} đỏ thế! ${a} lì xì hẳn ${n}.`,
    (t, a, b, n) => t`🚚 Giao hàng! ${a} gửi ${b} một kiện ${n}, miễn phí vận chuyển.`,
    (t, a, b, n) => t`🎩 Úm ba la! ${n} biến khỏi túi ${a} và hiện ra trong túi ${b}.`,
    (t, a, b, n) => t`🐟 ${a} bán cá trúng mùa, chia cho ${b} ${n}.`,
    (t, a, b, n) => t`🤝 Bạn tốt là đây: ${a} san sẻ ${n} cho ${b}.`,
    (t, a, b, n) => t`🌟 ${b} ước một điều, ${a} biến nó thành ${n}.`,
    (t, a, b, n) => t`🐔 Gà nhà ${a} đẻ trứng vàng, ${b} được chia ${n}.`,
    (t, a, b, n) => t`📦 ${b} mở hộp quà của ${a}: bên trong là ${n}!`,
  ],
  big: [
    (t, a, b, n) => t`👑 Đại gia ${a} xuất hiện! ${b} được ban ${n}.`,
    (t, a, b, n) => t`🚨 Tin nóng: ${a} vừa tặng ${b} tận ${n}. Cả kênh nín thở.`,
    (t, a, b, n) => t`💸 ${a} vung tay một cái, ${b} ôm về ${n}.`,
    (t, a, b, n) => t`🎆 Bắn pháo hoa đi! ${a} phát lộc lớn cho ${b}: ${n}.`,
    (t, a, b, n) => t`🐉 Rồng vàng ghé nhà ${b}, chở theo ${n} của ${a}.`,
    (t, a, b, n) => t`🏦 ${a} mở két, ${b} xách bao ra hốt ${n}.`,
    (t, a, b, n) => t`🛥️ ${a} tặng ${b} ${n}. Nhớ bạn bè khi lên du thuyền nhé.`,
  ],
};

/** Bộ câu còn lại của từng server và từng mức: rút hết mới xáo lại, nên không lặp câu liền nhau. */
const decks = new Map();
function draw(id, lines, random) {
  let { left, last } = decks.get(id) ?? { left: [] };
  if (!left.length) {
    left = [...lines];
    for (let i = left.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [left[i], left[j]] = [left[j], left[i]];
    }
    if (left.at(-1) === last) left.unshift(left.pop());
  }
  last = left.pop();
  decks.set(id, { left, last });
  return last;
}

/** Câu báo cho xu, mỗi lần một kiểu. */
export function giftLine(t, guildId, from, to, amount, random = Math.random) {
  const size = amount >= GIFT_BIG ? 'big' : amount < GIFT_SMALL ? 'small' : 'normal';
  return draw(`${guildId}:${size}`, GIFT_LINES[size], random)(t, `<@${from}>`, `<@${to}>`, `**${t.coins(amount)}** ${COIN}`);
}
