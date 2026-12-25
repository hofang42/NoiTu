import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { COIN, formatCoins } from './economy.js';
import { BEASTS, FIRST_BONUS, TIERS, WILD_ODDS, draw } from './loot.js';

export const WILD_PREFIX = 'wild:';
export const WILD_GAP_MS = 5 * 60_000;
export const WILD_STAY_MS = 60_000;
const MIN_MESSAGES = 10;
const CHANCE = 0.2;

export const bonusText = (count, tier) => (count === 1
  ? `\n🆕 Loài mới! Thưởng **${formatCoins(FIRST_BONUS[tier])}** ${COIN}.` : `\nBạn đang có ${count} con.`);

/** Thú tự xuất hiện trong kênh đã bật khi có từ 2 người trò chuyện. Ai bấm trước thì bắt được. */
export class Wild {
  #talk = new Map();
  #loose = new Map();

  constructor({ store, post, edit, random = Math.random, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { store, post, edit, random, now, setTimer, clearTimer });
  }

  async tick({ channelId, author }) {
    if (!this.store.isWildChannel(channelId)) return false;
    let talk = this.#talk.get(channelId);
    if (!talk) this.#talk.set(channelId, talk = { count: 0, people: new Set(), last: this.now() });
    talk.count++;
    talk.people.add(author.id);
    if (talk.count < MIN_MESSAGES || talk.people.size < 2 || this.now() - talk.last < WILD_GAP_MS || this.random() >= CHANCE) return false;
    this.#talk.set(channelId, { count: 0, people: new Set(), last: this.now() });
    await this.spawn(channelId);
    return true;
  }

  async spawn(channelId) {
    const beast = draw(BEASTS, WILD_ODDS, this.random);
    const id = crypto.randomUUID().slice(0, 8);
    const wild = { beast };
    this.#loose.set(id, wild);
    let messageId;
    try {
      messageId = await this.post(channelId, this.#board(beast, `Một con **${beast.name}** (${TIERS[beast.tier]}) vừa xuất hiện! Ai nhanh tay thì bắt được.`, id));
    } catch (e) {
      this.#loose.delete(id);
      throw e;
    }
    if (!this.#loose.has(id)) return; // bị bắt ngay trong lúc gửi
    wild.timer = this.setTimer(() => {
      if (!this.#loose.delete(id)) return;
      return this.edit(channelId, messageId, this.#board(beast, `**${beast.name}** đã chạy mất.`))
        .catch((e) => console.error('Không sửa được tin thú hoang:', e.message));
    }, WILD_STAY_MS);
  }

  #board(beast, text, id) {
    const embed = new EmbedBuilder().setColor(id ? 0x2ecc71 : 0x4f545c).setDescription(`# ${beast.icon}\n${text}`);
    const components = id ? [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(WILD_PREFIX + id).setLabel('Bắt!').setStyle(ButtonStyle.Success))] : [];
    return { embeds: [embed], components, allowedMentions: { parse: [] } };
  }

  /** null nếu con này đã bị bắt hoặc chạy mất, ngược lại là bảng mới để sửa vào tin. */
  catch(id, guildId, userId) {
    const wild = this.#loose.get(id);
    if (!wild) return null;
    this.#loose.delete(id);
    this.clearTimer(wild.timer);
    const { beast } = wild;
    const count = this.store.addItem(guildId, userId, beast.id, FIRST_BONUS[beast.tier]);
    return this.#board(beast, `<@${userId}> đã bắt được **${beast.name}** (${TIERS[beast.tier]})!${bonusText(count, beast.tier)}`);
  }
}
