import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { COIN } from './economy.js';
import { speak } from './lang.js';
import { BEASTS, TIERS, WILD_ODDS, draw, pick } from './loot.js';

export const WILD_PREFIX = 'wild:';
export const WILD_GAP_MS = 5 * 60_000;
export const WILD_STAY_MS = 60_000;
/** Sau người bấm đầu tiên, ai bấm trong khoảng này đều có cơ hội như nhau. */
export const WILD_RUSH_MS = 1_500;
/** Bắt được rồi thì nghỉ chừng này mới bắt tiếp, để một người không gom hết. */
export const WILD_REST_MS = 5 * 60_000;
const MIN_MESSAGES = 10;
const MESSAGE_GAP_MS = 1_500;
const CHANCE = 0.2;

/** Thú tự xuất hiện trong kênh đã bật khi có từ 2 người trò chuyện. */
export class Wild {
  #talk = new Map();
  #loose = new Map();

  constructor({ store, hunting, post, edit, random = Math.random, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { store, hunting, post, edit, random, now, setTimer, clearTimer });
  }

  async tick({ channelId, guildId, author }) {
    if (!this.store.isWildChannel(channelId)) return false;
    let talk = this.#talk.get(channelId);
    if (!talk) this.#talk.set(channelId, talk = { count: 0, people: new Map(), last: this.now() });
    // Nhắn dồn dập chỉ tính một lần, để spam không gọi được thú.
    if (this.now() - (talk.people.get(author.id) ?? -Infinity) >= MESSAGE_GAP_MS) {
      talk.count++;
      talk.people.set(author.id, this.now());
    }
    if (talk.count < MIN_MESSAGES || talk.people.size < 2 || this.now() - talk.last < WILD_GAP_MS || this.random() >= CHANCE) return false;
    this.#talk.set(channelId, { count: 0, people: new Map(), last: this.now() });
    await this.spawn(channelId, guildId);
    return true;
  }

  async spawn(channelId, guildId) {
    const t = speak(this.store, guildId);
    const beast = draw(BEASTS, WILD_ODDS, this.random);
    const id = crypto.randomUUID().slice(0, 8);
    const wild = { beast, channelId, chasers: new Set() };
    this.#loose.set(id, wild);
    try {
      wild.sent = this.post(channelId, this.#board(t, beast,
        t`Một con **${t(beast.name)}** (${t(TIERS[beast.tier])}) vừa xuất hiện!\nNhiều người cùng bấm thì chọn ngẫu nhiên một người bắt được.`, id));
      await wild.sent;
    } catch (e) {
      this.#loose.delete(id);
      throw e;
    }
    if (wild.chasers.size) return; // có người bấm ngay trong lúc gửi
    wild.timer = this.setTimer(() => {
      if (wild.chasers.size || !this.#loose.delete(id)) return;
      return this.#show(wild, this.#board(t, beast, t`**${t(beast.name)}** đã chạy mất.`));
    }, WILD_STAY_MS);
  }

  /** Có thể bấm bắt trước khi Discord trả về ID tin nhắn, nên phải chờ gửi xong. */
  async #show(wild, board) {
    try {
      await this.edit(wild.channelId, await wild.sent, board);
    } catch (e) {
      console.error('Không sửa được tin thú hoang:', e.message);
    }
  }
  #board(t, beast, text, id) {
    const embed = new EmbedBuilder().setColor(id ? 0x2ecc71 : 0x4f545c).setDescription(`# ${beast.icon}\n${text}`);
    const components = id ? [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(WILD_PREFIX + id).setLabel(t('Bắt!')).setStyle(ButtonStyle.Success))] : [];
    return { embeds: [embed], components, allowedMentions: { parse: [] } };
  }

  /** Ghi tên người đuổi theo. Trả về lời báo lỗi, hoặc null nếu đã ghi tên. */
  chase(id, guildId, userId) {
    const t = speak(this.store, guildId, userId);
    const wild = this.#loose.get(id);
    if (!wild) return t('Chậm mất rồi, con này không còn ở đây.');
    if (wild.chasers.has(userId)) return t('Bạn đang đuổi theo con này rồi.');
    const until = this.store.cooldown(guildId, userId, 'bat');
    if (until > this.now()) return t`Bạn vừa bắt một con, nghỉ tới <t:${Math.ceil(until / 1000)}:R> nhé.`;
    wild.chasers.add(userId);
    if (wild.chasers.size === 1) {
      this.clearTimer(wild.timer);
      this.setTimer(() => this.#settle(id, wild, guildId), WILD_RUSH_MS);
    }
    return null;
  }

  #settle(id, wild, guildId) {
    const t = speak(this.store, guildId);
    this.#loose.delete(id);
    const { beast, chasers } = wild;
    const winner = pick([...chasers], this.random);
    this.store.takeCooldown(guildId, winner, 'bat', WILD_REST_MS, this.now());
    const { count, bonus } = this.hunting.collect(guildId, winner, beast);
    const crowd = chasers.size > 1 ? t` (${chasers.size} người cùng đuổi)` : '';
    return this.#show(wild, this.#board(t, beast, t`<@${winner}> đã bắt được **${t(beast.name)}** (${t(TIERS[beast.tier])})${crowd}!${
      bonus ? t`\n🆕 Loài mới! Thưởng **${t.coins(bonus)}** ${COIN}.` : t`\nĐang có ${count} con.`}`));
  }
}
