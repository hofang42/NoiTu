import { randomInt } from 'node:crypto';
import { ButtonBuilder, ButtonStyle, MessageFlags } from 'discord.js';
import { card } from './card.js';
import { COIN } from './economy.js';
import { speak } from './lang.js';
import { LiveBoard } from './live.js';

export const AUCTION_PREFIX = 'dg:';
/** Đồ trong kho: giá bán lại ở kho nhỏ, và số lần ra trong 1.000 món. */
export const GOODS = [
  { icon: '🩴', value: 10, weight: 140, name: (t) => t('Dép đứt quai') },
  { icon: '📰', value: 20, weight: 140, name: (t) => t('Chồng báo cũ') },
  { icon: '🫖', value: 40, weight: 130, name: (t) => t('Ấm trà sứt vòi') },
  { icon: '☂️', value: 80, weight: 120, name: (t) => t('Ô gãy cán') },
  { icon: '📻', value: 140, weight: 110, name: (t) => t('Đài cát-sét') },
  { icon: '🚲', value: 240, weight: 100, name: (t) => t('Xe đạp cũ') },
  { icon: '📷', value: 400, weight: 90, name: (t) => t('Máy ảnh phim') },
  { icon: '🎸', value: 600, weight: 70, name: (t) => t('Đàn ghi-ta') },
  { icon: '🛵', value: 900, weight: 45, name: (t) => t('Xe máy đời cổ') },
  { icon: '⌚', value: 1_400, weight: 30, name: (t) => t('Đồng hồ cổ') },
  { icon: '🖼️', value: 2_400, weight: 15, name: (t) => t('Tranh quý') },
  { icon: '🏺', value: 5_000, weight: 10, name: (t) => t('Bình gốm cổ') },
];
export const HIDDEN = 3;
const SHOWN = 2;
/** Trung bình một món trùm kín, ở kho nhỏ. */
export const AVERAGE = GOODS.reduce((n, g) => n + g.value * g.weight, 0) / 1000;
/** Giá khởi điểm của phần trùm kín cao hơn trung bình một chút, nên mua đều đều thì lỗ, chỉ lời khi gặp may. */
const MARKUP = 1.08;
export const PEEK = 200;
/** Cỡ kho nhân mọi giá lên, để người nhiều xu cũng có chỗ tiêu. */
export const SIZES = {
  small: { scale: 1, name: (t) => t('Kho nhỏ') },
  big: { scale: 5, name: (t) => t('Kho lớn') },
  huge: { scale: 25, name: (t) => t('Kho khổng lồ') },
};
export const AUCTION_MS = 30_000;
/** Có người trả giá thì còn ít nhất chừng này, để người khác kịp trả lại. */
export const EXTEND_MS = 15_000;
/** Hô "lần thứ nhất", "lần thứ hai" khi còn bấy nhiêu. */
const CALLS = [8_000, 4_000];
const REVEAL_MS = 1_500;
const COLORS = { open: 0xe67e22, sold: 0xf1c40f, over: 0x4f545c };
const BID = 'auction';
const PEEKS = 'auction-peek';

const roundUp = (n, step) => Math.ceil(n / step) * step;
/** Giá khởi điểm của kho có phần nhìn thấy đáng giá `seen`. */
export const startPrice = (seen, scale) => roundUp(seen + HIDDEN * AVERAGE * MARKUP * scale, 10 * scale);

/** Đấu giá kho cũ: nhìn thấy vài món, đoán phần còn lại, ai trả cao nhất lấy cả kho. */
export class Auction {
  #sales = new Map();
  #serial = 0;

  constructor({ store, progress, pot, post, edit, roll = randomInt, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)), track = (showing) => showing }) {
    Object.assign(this, { store, progress, pot, post, edit, roll, now, setTimer, clearTimer, sleep, track });
  }

  /** false nếu kênh đang có phiên. */
  async open(channelId, guildId, size = 'small') {
    if (this.#sales.has(channelId)) return false;
    const { scale } = SIZES[size];
    const goods = Array.from({ length: SHOWN + HIDDEN }, () => this.#draw());
    const seen = goods.slice(0, SHOWN).reduce((n, g) => n + g.value * scale, 0);
    const sale = {
      id: `${this.now().toString(36)}${++this.#serial}`, channelId, guildId, size, scale, goods,
      price: startPrice(seen, scale), leader: null, bids: 0, peeks: new Map(), calls: 0, endsAt: this.now() + AUCTION_MS,
    };
    this.#sales.set(channelId, sale);
    // `opened`: số món đã mở sau khi gõ búa.
    sale.board = new LiveBoard({ post: this.post, edit: this.edit, channelId, render: () => (sale.opened ? this.#result(sale) : this.#board(sale)) });
    try {
      await sale.board.open();
    } catch (e) {
      this.#cancel(sale);
      throw e;
    }
    this.#schedule(sale);
    return true;
  }

  #draw() {
    let n = this.roll(1000);
    return GOODS.find((g) => (n -= g.weight) < 0);
  }
  #live(sale) { return this.#sales.get(sale.channelId) === sale; }
  #drop(sale) {
    this.clearTimer(sale.timer);
    if (this.#live(sale)) this.#sales.delete(sale.channelId);
  }
  #cancel(sale) {
    if (!this.#live(sale)) return;
    this.#drop(sale);
    this.pot.refund(BID, sale.channelId);
    this.pot.refund(PEEKS, sale.channelId);
  }
  /** Hẹn lần hô kế tiếp, hoặc lúc gõ búa. */
  #schedule(sale) {
    this.clearTimer(sale.timer);
    const at = sale.endsAt - (CALLS[sale.calls] ?? 0);
    sale.timer = this.setTimer(() => this.#tick(sale).catch((e) => {
      console.error('Lỗi đấu giá:', e);
      this.#cancel(sale);
    }), Math.max(0, at - this.now()));
  }
  async #tick(sale) {
    if (!this.#live(sale)) return;
    if (sale.calls >= CALLS.length) return this.track(this.#sell(sale));
    sale.calls++;
    this.#schedule(sale); // hẹn trước khi gửi tin, để Discord chậm cũng không kéo dài phiên
    await sale.board.draw();
  }

  /** Các mức giá đang bấm được. Chưa ai trả thì mức đầu là giá khởi điểm. */
  #offers(sale) {
    const step = 10 * sale.scale;
    return [sale.leader ? 1.05 : 1, 1.2, 1.5].map((x) => roundUp(sale.price * x, step));
  }
  /** Trả giá: giữ xu của người mới, trả lại xu cho người vừa bị vượt. */
  #bid(sale, userId, amount, t) {
    if (sale.leader === userId) return t('Bạn đang trả giá cao nhất rồi.');
    if (amount < this.#offers(sale)[0]) return t`Giá đã lên **${t.coins(sale.price)}** ${COIN}, bấm mức mới trên bảng nhé.`;
    const held = this.progress.tx(() => {
      if (this.store.coins(sale.guildId, userId) < amount) return false;
      this.pot.refund(BID, sale.channelId);
      return this.pot.take(BID, sale.channelId, sale.guildId, userId, amount);
    });
    if (!held) return t`Bạn chỉ còn ${t.coins(this.store.coins(sale.guildId, userId))} ${COIN}.`;
    Object.assign(sale, { price: amount, leader: userId, bids: sale.bids + 1, calls: 0, endsAt: Math.max(sale.endsAt, this.now() + EXTEND_MS) });
    this.#schedule(sale);
    return null;
  }
  /** Soi thêm một món trùm kín, chỉ người trả tiền thấy. Soi hết rồi thì bấm lại xem miễn phí. */
  #peek(sale, userId, t) {
    const done = sale.peeks.get(userId) ?? 0;
    const cost = PEEK * sale.scale;
    if (done < HIDDEN && !this.pot.take(PEEKS, sale.channelId, sale.guildId, userId, cost)) return t`Soi đèn tốn ${t.coins(cost)} ${COIN}, bạn không đủ xu.`;
    const seen = Math.min(done + 1, HIDDEN);
    sale.peeks.set(userId, seen);
    return [
      t('🔦 Chỉ bạn thấy những món này:'),
      ...sale.goods.slice(SHOWN, SHOWN + seen).map((g, i) => `${SHOWN + i + 1}. ${this.#label(sale, g, t)}`),
    ].join('\n');
  }

  /** Gõ búa: trả xu trước, rồi mới mở từng món cho mọi người xem. */
  async #sell(sale) {
    const total = sale.goods.reduce((n, g) => n + g.value, 0) * sale.scale;
    this.progress.tx(() => {
      this.pot.clear(BID, sale.channelId);
      this.pot.clear(PEEKS, sale.channelId);
      if (sale.leader) this.store.addCoins(sale.guildId, sale.leader, total);
    });
    this.#drop(sale);
    sale.total = total;
    for (sale.opened = sale.leader ? SHOWN : sale.goods.length; sale.opened < sale.goods.length; sale.opened++) {
      await sale.board.draw();
      await this.sleep(REVEAL_MS);
    }
    await sale.board.draw();
  }

  #label(sale, good, t) { return `${good.icon} ${good.name(t)} · **${t.coins(good.value * sale.scale)}** ${COIN}`; }
  #list(sale, open, t) { return sale.goods.map((g, i) => `${i + 1}. ${i < open ? this.#label(sale, g, t) : t('📦 Trùm kín')}`).join('\n'); }
  #title(sale, t) { return t`## 🏚️ Đấu giá ${SIZES[sale.size].name(t).toLowerCase()}`; }

  #board(sale) {
    const t = speak(this.store, sale.guildId);
    const { scale } = sale;
    const offers = this.#offers(sale).map((n, i) => new ButtonBuilder().setCustomId(`${AUCTION_PREFIX}${sale.id}:bid:${n}`)
      .setLabel(t`Trả ${t.coins(n)}`).setStyle(i ? ButtonStyle.Primary : ButtonStyle.Success));
    const peek = new ButtonBuilder().setCustomId(`${AUCTION_PREFIX}${sale.id}:peek`).setEmoji('🔦')
      .setLabel(t`Soi một món (${t.coins(PEEK * scale)} xu)`).setStyle(ButtonStyle.Secondary);
    const call = ['', t('🔨 **Lần thứ nhất!**\n'), t('🔨 **Lần thứ hai!** Ai trả hơn không?\n')][sale.calls];
    return card(COLORS.open, [
      t`${this.#title(sale, t)}\nTrả giá cao nhất thì lấy cả kho và bán lại hết. Món trùm kín đáng giá từ ${t.coins(GOODS[0].value * scale)} đến ${t.coins(GOODS.at(-1).value * scale)} ${COIN}.`,
      this.#list(sale, SHOWN, t),
      `${call}${sale.leader ? t`💰 <@${sale.leader}> đang trả **${t.coins(sale.price)}** ${COIN}` : t`💰 Giá khởi điểm **${t.coins(sale.price)}** ${COIN}, chưa ai trả`}\n${t`⏳ Gõ búa <t:${Math.ceil(sale.endsAt / 1000)}:R>`}`,
    ], offers, peek);
  }

  #result(sale) {
    const { opened: open, total } = sale;
    const t = speak(this.store, sale.guildId);
    const again = t`-# Gõ \`${sale.size === 'small' ? 'hbauction' : `hbauction ${sale.size}`}\` để mở kho khác.`;
    if (!sale.leader) {
      return card(COLORS.over, [this.#title(sale, t), this.#list(sale, open, t), t`Không ai trả giá. Cả kho đáng giá **${t.coins(total)}** ${COIN}, khởi điểm là ${t.coins(sale.price)} ${COIN}.`, again]);
    }
    const sold = t`🔨 Bán cho <@${sale.leader}> với giá **${t.coins(sale.price)}** ${COIN}.`;
    const profit = total - sale.price;
    const end = open < sale.goods.length ? t('Đang mở từng món...')
      : profit >= 0 ? t`🎉 Cả kho bán được **${t.coins(total)}** ${COIN}, lời **${t.coins(profit)}**!`
        : t`💸 Cả kho bán được **${t.coins(total)}** ${COIN}, lỗ **${t.coins(-profit)}**.`;
    return card(COLORS.sold, [`${this.#title(sale, t)}\n${sold}`, this.#list(sale, open, t), end, open < sale.goods.length ? null : again]);
  }

  async handle(interaction) {
    const [id, action, amount] = interaction.customId.slice(AUCTION_PREFIX.length).split(':');
    const { user, channelId, guildId } = interaction;
    const t = speak(this.store, guildId, user.id);
    const whisper = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    const sale = this.#sales.get(channelId);
    if (sale?.id !== id || this.now() >= sale.endsAt) return whisper(t('Phiên đấu giá này đã kết thúc. Gõ `hbauction` để mở phiên mới.'));
    if (action === 'peek') return whisper(this.#peek(sale, user.id, t));
    const problem = this.#bid(sale, user.id, Number(amount), t);
    return problem ? whisper(problem) : sale.board.answer(interaction);
  }
}
