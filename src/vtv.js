import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { COIN, VTV_COINS, formatCoins } from './economy.js';
import { key, parse } from './text.js';

export const VTV_NEXT = 'vtv:next';
export const VTV_MS = 60_000;
export const VTV_HINT_MS = 30_000;

const letters = (word) => [...key(word).replace(' ', '')];
const signature = (word) => letters(word).sort().join('');

export function scramble(word, random = Math.random) {
  const original = letters(word);
  for (let attempt = 0; attempt < 10; attempt++) {
    const mixed = [...original];
    for (let i = mixed.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
    }
    if (mixed.join('') !== original.join('')) return mixed;
  }
  return original.reverse();
}

const nextButton = () => [new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId(VTV_NEXT).setLabel('Câu tiếp theo').setStyle(ButtonStyle.Primary))];
const quiet = { allowedMentions: { parse: [], repliedUser: false } };

/** Vua Tiếng Việt: xáo chữ cái, ai ghép đúng trước thì thắng. Mỗi kênh một câu, giữ trong bộ nhớ. */
export class VuaTiengViet {
  #rounds = new Map();

  constructor({ store, dict, post, random = Math.random, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { store, dict, post, random, setTimer, clearTimer });
  }

  active(channelId) { return this.#rounds.has(channelId); }

  /** false nếu kênh đang có câu chưa giải. */
  async start(channelId, guildId) {
    if (this.active(channelId)) return false;
    const answer = this.dict.randomCommon(this.random);
    const round = { answer, guildId };
    this.#rounds.set(channelId, round);
    const embed = new EmbedBuilder().setColor(0xe67e22).setTitle('👑 Vua Tiếng Việt')
      .setDescription([
        `# ${scramble(answer, this.random).join(' / ')}`,
        `Ghép các chữ trên thành **từ có 2 tiếng** rồi nhắn vào kênh. Đúng trước được **${formatCoins(VTV_COINS)}** ${COIN}.`,
        `Bạn có ${VTV_MS / 1000} giây.`,
      ].join('\n'));
    try {
      await this.post(channelId, { embeds: [embed], ...quiet });
    } catch (e) {
      if (this.#rounds.get(channelId) === round) this.#rounds.delete(channelId);
      throw e;
    }
    // Có người giải xong ngay trong lúc đang gửi câu.
    if (this.#rounds.get(channelId) !== round) return true;
    round.timer = this.setTimer(() => this.#hint(channelId, round), VTV_HINT_MS);
    return true;
  }

  #hint(channelId, round) {
    if (this.#rounds.get(channelId) !== round) return;
    round.timer = this.setTimer(() => this.#expire(channelId, round), VTV_MS - VTV_HINT_MS);
    const hint = round.answer.split(' ').map((s) => [...s].map((c, i) => (i ? '\\_' : c)).join(' ')).join('   ');
    return this.post(channelId, { content: `💡 Gợi ý: **${hint}**`, ...quiet })
      .catch((e) => console.error('Không gửi được gợi ý:', e.message));
  }

  #expire(channelId, round) {
    if (this.#rounds.get(channelId) !== round) return;
    this.#rounds.delete(channelId);
    return this.post(channelId, { content: `⏰ Hết giờ! Đáp án là **${round.answer}**.`, components: nextButton(), ...quiet })
      .catch((e) => console.error('Không gửi được đáp án:', e.message));
  }

  /** true nếu tin nhắn là đáp án đúng. Nhận cả từ khác trong từ điển ghép từ đúng bộ chữ đó. */
  async guess(message) {
    const round = this.#rounds.get(message.channelId);
    const word = round && parse('vi', message.content);
    if (!word || signature(word) !== signature(round.answer)) return false;
    if (key(word) !== key(round.answer) && !this.dict.has('vi', word)) return false;
    this.#rounds.delete(message.channelId);
    this.clearTimer(round.timer);
    this.store.addCoins(round.guildId, message.author.id, VTV_COINS);
    await message.reply({
      content: `🎉 <@${message.author.id}> đúng rồi! Từ cần tìm là **${key(word)}**. +${formatCoins(VTV_COINS)} ${COIN}`,
      components: nextButton(), ...quiet,
    });
    return true;
  }
}
