import { randomInt } from 'node:crypto';
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { ANIMAL, ANIMALS, BET_MAX, BET_MIN, ROUND_MS, parseAmount, payout } from './economy.js';
import { VI, speak } from './lang.js';

export const BUTTON_PREFIX = 'bc:';
export const MODAL_PREFIX = 'bcbet:';
const COIN = '🪙';
/** Thời gian xóc dĩa trước khi lật con đầu, và giữa hai lần lật. */
export const SHAKE_MS = 3_000;
export const REVEAL_MS = 1_500;

/** Ván bầu cua mỗi kênh. Việc gửi/sửa tin nhắn được truyền vào để test không cần Discord. */
export class BauCua {
  #timers = new Map();
  /** Cách khoá bảng và đăng kết quả qua chính lệnh /baucua, để bot không cần quyền gửi tin trong kênh. */
  #via = new Map();

  constructor({ store, post, edit, emoji = () => null, roll = () => randomInt(ANIMALS.length), now = Date.now,
    setTimer = setTimeout, clearTimer = clearTimeout, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    Object.assign(this, { store, post, edit, emoji, roll, now, setTimer, clearTimer, sleep });
  }

  icon(id) { return this.emoji(id) ?? ANIMAL[id].fallback; }

  /** Bát đang xóc ở ô thứ `i` (0..2), mỗi ô một nhịp lắc riêng. */
  bowl(i) { return this.emoji(`xoc${i + 1}`) ?? '🎲'; }

  /**
   * Mở ván. Trả về false nếu kênh đang có ván.
   * `via` (tuỳ chọn): { post(channelId, board) → messageId, edit(board), followUp(msg) → messageId,
   * editFollowUp(messageId, msg) } thay cho kênh.
   */
  async open(channelId, guildId, via = {}) {
    const post = via.post ?? this.post;
    const endsAt = this.now() + ROUND_MS;
    if (!this.store.bcOpen(channelId, guildId, endsAt)) return false;
    try {
      const messageId = await post(channelId, this.board(endsAt, false, speak(this.store, guildId)));
      this.store.bcSetMessage(channelId, messageId);
      if (via.edit && via.followUp && via.editFollowUp) this.#via.set(channelId, via);
    } catch (e) {
      // Không đăng được bảng thì chưa ai cược được, huỷ ván.
      this.store.bcSettle(channelId, () => 0);
      throw e;
    }
    this.#schedule(channelId, endsAt);
    return true;
  }

  /** Lên lịch lại các ván còn dở khi bot khởi động. */
  resume() {
    for (const r of this.store.bcRounds()) this.#schedule(r.channel_id, r.ends_at);
  }

  bet({ channelId, messageId, userId, animal, text }) {
    if (!ANIMAL[animal]) return { error: 'closed' };
    const amount = parseAmount(text);
    if (amount === null) return { error: 'format' };
    return this.store.bcBet({ channelId, messageId, userId, animal, amount, now: this.now() });
  }

  #schedule(channelId, endsAt) {
    this.clearTimer(this.#timers.get(channelId));
    this.#timers.set(channelId, this.setTimer(() => {
      this.#timers.delete(channelId);
      this.settle(channelId).catch((e) => console.error('Lỗi kết thúc ván bầu cua:', e));
    }, Math.max(0, endsAt - this.now())));
  }

  /**
   * Lắc, trả thưởng, khoá bảng, rồi xóc dĩa và lật từng con.
   * Trả thưởng trước khi gửi tin, nên lỗi mạng hay bot tắt giữa chừng không làm mất xu.
   */
  async settle(channelId) {
    const dice = [this.roll(), this.roll(), this.roll()].map((i) => ANIMALS[i].id);
    const hits = (animal) => dice.filter((d) => d === animal).length;
    const done = this.store.bcSettle(channelId, (b) => payout(b.amount, hits(b.animal)));
    if (!done) return null;
    const { round, bets } = done;
    const t = speak(this.store, round.guild_id);
    const via = this.#via.get(channelId);
    this.#via.delete(channelId);
    // Bot tắt ngay lúc mở ván, bảng chưa kịp đăng: không ai cược được, huỷ lặng lẽ.
    if (!round.message_id && !bets.length) return { dice, bets };
    if (round.message_id) {
      const board = this.board(round.ends_at, true, t);
      await (via ? via.edit(board) : this.edit(channelId, round.message_id, board))
        .catch((e) => console.error('Không khoá được bảng bầu cua:', e.message));
    }
    await this.#reveal(channelId, via, dice, bets, t);
    return { dice, bets };
  }

  /** Đăng bát đang xóc, lật lần lượt từng con, con cuối kèm tổng kết. */
  async #reveal(channelId, via, dice, bets, t) {
    const shaking = this.result(dice, bets, 0, t);
    let edit;
    if (via) {
      try {
        const id = await via.followUp(shaking);
        edit = (msg) => via.editFollowUp(id, msg);
      } catch { /* đăng vào kênh bên dưới */ }
    }
    if (!edit) {
      const id = await this.post(channelId, shaking);
      edit = (msg) => this.edit(channelId, id, msg);
    }
    await this.sleep(SHAKE_MS);
    for (let shown = 1; shown <= dice.length; shown++) {
      const msg = this.result(dice, bets, shown, t);
      if (shown < dice.length) {
        await edit(msg).catch((e) => console.error('Không lật được con bầu cua:', e.message));
        await this.sleep(REVEAL_MS);
      } else {
        // Không sửa được thì đăng tổng kết thành tin mới, để ai cũng biết thắng thua.
        await edit(msg).catch(() => this.post(channelId, msg));
      }
    }
  }

  board(endsAt, closed = false, t = VI) {
    const embed = new EmbedBuilder()
      .setColor(closed ? 0x4f545c : 0x3498db)
      .setTitle(t('Bầu Cua Tôm Cá 🔥🔥🔥'))
      .setDescription(closed
        ? t('Ván đã kết thúc. Gõ `/baucua` để mở ván mới.')
        : [
          t`Chọn **bầu, cua, tôm, cá, gà** hoặc **nai** rồi nhập số xu muốn cược (${t.coins(BET_MIN)} đến ${t.coins(BET_MAX)} ${COIN}).`,
          t('Cược được nhiều con. Mỗi con trúng trả 1 lần tiền cược, kèm hoàn lại tiền gốc.'),
          t`⏳ Lắc <t:${Math.ceil(endsAt / 1000)}:R>.`,
        ].join('\n'));
    const button = (a) => {
      const b = new ButtonBuilder().setCustomId(BUTTON_PREFIX + a.id).setLabel(t(a.name))
        .setStyle(ButtonStyle.Primary).setDisabled(closed);
      const e = this.emoji(a.id);
      return e ? b.setEmoji(e) : b.setEmoji({ name: a.fallback });
    };
    const rows = [ANIMALS.slice(0, 3), ANIMALS.slice(3)].map((group) => new ActionRowBuilder().addComponents(group.map(button)));
    return { embeds: [embed], components: rows, allowedMentions: { parse: [] } };
  }

  /**
   * Tin kết quả khi đã lật `shown` con: ô chưa lật là bát đang xóc, đủ 3 con thì kèm tổng kết.
   * Dòng trên chỉ có emoji để Discord hiện cỡ lớn; chữ để trong khung bên dưới.
   */
  result(dice, bets, shown = dice.length, t = VI) {
    const quiet = { allowedMentions: { parse: [] } };
    const content = dice.map((d, i) => (i < shown ? this.icon(d) : this.bowl(i))).join(' ');
    if (shown < dice.length) {
      const status = new EmbedBuilder().setColor(0xc0392b).setDescription(shown ? t`Mở bát thứ ${shown}...` : t('Đang xóc dĩa...'));
      return { content, embeds: [status], ...quiet };
    }
    const lines = bets.map((b) => {
      const name = `**${t(ANIMAL[b.animal].name).toLowerCase()} ${t.coins(b.amount)}** ${COIN}`;
      return b.prize
        ? t`<@${b.user_id}> đã cược ${name} và **thắng ${t.coins(b.prize - b.amount)}** ${COIN}`
        : t`<@${b.user_id}> đã cược ${name} và **thua ${t.coins(b.amount)}** ${COIN}`;
    });
    const embed = new EmbedBuilder().setColor(0xf1c40f).setTitle(t('Tổng kết'))
      .setDescription(lines.join('\n') || t('Ván này không có ai cược.'));
    return { content, embeds: [embed], ...quiet };
  }
}

export function betModal(animal, messageId, coins, t = VI) {
  const input = new TextInputBuilder().setCustomId('amount').setStyle(TextInputStyle.Short).setRequired(true)
    .setLabel(t`Số xu cược (bạn đang có ${t.coins(coins)})`.slice(0, 45))
    .setPlaceholder(t`${t.coins(BET_MIN)} đến ${t.coins(BET_MAX)}, ví dụ 1000 hoặc 1k`).setMaxLength(12);
  return new ModalBuilder().setCustomId(`${MODAL_PREFIX}${animal}:${messageId}`)
    .setTitle(t`Cược vào ${t(ANIMAL[animal].name)}`)
    .addComponents(new ActionRowBuilder().addComponents(input));
}

export function betReply(animal, r, t = VI) {
  const name = ANIMAL[animal] ? t(ANIMAL[animal].name) : '';
  switch (r.error) {
    case undefined: return t`Đã cược **${t.coins(r.total)}** ${COIN} vào **${name}**. Còn lại ${t.coins(r.coins)} ${COIN}.`;
    case 'closed': return t('Ván này đã kết thúc. Gõ `/baucua` để mở ván mới.');
    case 'format': return t('Số xu không hợp lệ. Nhập số như 1000, 1.000 hoặc 1k.');
    case 'range': return t`Mỗi lần cược từ ${t.coins(BET_MIN)} đến ${t.coins(BET_MAX)} ${COIN}.`;
    case 'max': return t`Mỗi con cược tối đa ${t.coins(BET_MAX)} ${COIN}. Bạn đã cược ${t.coins(r.total)} vào ${name}.`;
    case 'poor': return t`Bạn chỉ còn ${t.coins(r.coins)} ${COIN}. Chơi nối từ để kiếm thêm nhé.`;
  }
  return t('Không cược được.');
}
