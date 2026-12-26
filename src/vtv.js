import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { COIN, VTV_COINS, VTV_WIN_COINS } from './economy.js';
import { speak } from './lang.js';
import { meaningButton } from './meaning.js';
import { key, parse } from './text.js';

export const VTV_NEXT = 'vtv:next';
export const VTV_MS = 60_000;
export const VTV_HINT_MS = 30_000;
export const VTV_ROUNDS_MAX = 10;
/** Nghỉ giữa hai câu của một trận. */
export const VTV_BREAK_MS = 4_000;
/** Mỗi server không gặp lại chừng này từ gần nhất. */
export const VTV_RECENT = 3_000;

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

/** Giải càng sớm càng nhiều xu: từ mức tối đa giảm dần còn một nửa, có gợi ý rồi thì bớt thêm 20%. */
export const vtvReward = (ms, hinted) =>
  Math.round(VTV_COINS * (1 - Math.min(ms, VTV_MS) / VTV_MS / 2) * (hinted ? 0.8 : 1) / 10) * 10;

/**
 * Nút dưới tin lộ đáp án: câu tiếp theo và xem nghĩa. `word` rỗng thì không có nút nghĩa.
 * Nút câu tiếp theo mang theo đáp án, để bấm rồi vẫn giữ được nút nghĩa của câu cũ.
 */
export function answerButtons(word, t, next = true) {
  const buttons = [
    next && new ButtonBuilder().setCustomId(word ? `${VTV_NEXT}:${word}` : VTV_NEXT).setLabel(t('Câu tiếp theo')).setStyle(ButtonStyle.Primary),
    word && meaningButton('vi', word, t),
  ].filter(Boolean);
  return buttons.length ? [new ActionRowBuilder().addComponents(buttons)] : [];
}
const quiet = { allowedMentions: { parse: [], repliedUser: false } };

/**
 * Vua Tiếng Việt: xáo chữ cái, ai ghép đúng trước thì thắng. Chơi từng câu hoặc một trận nhiều câu,
 * câu sau dài hơn câu trước. Mỗi kênh một trận, giữ trong bộ nhớ.
 */
export class VuaTiengViet {
  #matches = new Map();
  /** Từ đã ra gần đây của từng server. Bot khởi động lại thì tính lại từ đầu. */
  #recent = new Map();

  constructor({ store, progress, dict, post, edit, random = Math.random, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { store, progress, dict, post, edit, random, now, setTimer, clearTimer });
  }

  active(channelId) { return this.#matches.has(channelId); }
  owner(channelId) { return this.#matches.get(channelId)?.owner; }

  /** false nếu kênh đang chơi. */
  async start(channelId, guildId, { rounds = 1, owner } = {}) {
    if (this.active(channelId)) return false;
    const match = { channelId, guildId, owner, rounds, played: 0, scores: new Map() };
    this.#matches.set(channelId, match);
    try {
      await this.#ask(match);
    } catch (e) {
      this.#drop(match);
      throw e;
    }
    return true;
  }

  async stop(channelId) {
    const match = this.#matches.get(channelId);
    if (!match) return false;
    const { round } = match;
    const t = speak(this.store, match.guildId);
    if (round) this.#close(match, round, round.answer);
    await this.#finish(match, t`🛑 Đã dừng.${round ? t` Đáp án là **${round.answer}**.` : ''}`, { word: round?.answer });
    return true;
  }

  /** Gửi lỗi thì chỉ ghi log, trận vẫn chạy tiếp. */
  #tell(match, content, components = []) {
    return this.post(match.channelId, { content, components, ...quiet }).catch((e) => console.error('Không gửi được tin Vua Tiếng Việt:', e.message));
  }
  #is(match, round) { return this.#matches.get(match.channelId) === match && match.round === round; }
  #drop(match) {
    this.clearTimer(match.timer);
    match.round = null;
    if (this.#matches.get(match.channelId) === match) this.#matches.delete(match.channelId);
  }
  #later(match, fn, ms) {
    match.timer = this.setTimer(() => Promise.resolve(fn()).catch((e) => {
      console.error('Lỗi Vua Tiếng Việt:', e.message);
      this.#drop(match);
    }), ms);
  }

  /** Trận nhiều câu khó dần: 1/3 đầu từ ngắn, 1/3 cuối từ dài. */
  #word(match) {
    const stage = match.rounds === 1 ? null : Math.floor(3 * match.played / match.rounds);
    if (!this.#recent.has(match.guildId)) this.#recent.set(match.guildId, new Set());
    const recent = this.#recent.get(match.guildId);
    let word;
    for (let i = 0; i < 80; i++) {
      word = this.dict.randomCommon(this.random);
      const n = letters(word).length;
      if (recent.has(word)) continue;
      if (stage === null || (stage === 0 ? n <= 6 : stage === 1 ? n >= 6 && n <= 8 : n >= 8)) break;
    }
    recent.delete(word);
    recent.add(word);
    if (recent.size > VTV_RECENT) recent.delete(recent.values().next().value);
    return word;
  }

  async #ask(match) {
    const t = speak(this.store, match.guildId);
    const answer = this.#word(match);
    const round = { answer, at: this.now(), hinted: false, n: match.played + 1, mixed: scramble(answer, this.random).join(' / ') };
    match.round = round;
    match.played++;
    round.messageId = await this.post(match.channelId, this.#board(match, round, t));
    if (round.solved) this.#close(match, round, round.solved);
    if (!this.#is(match, round)) return; // có người giải xong ngay trong lúc gửi câu
    this.#later(match, () => this.#hint(match, round), VTV_HINT_MS);
  }

  /** Bảng câu đố. Có `solved` thì ngừng đếm giờ và hiện đáp án. */
  #board(match, round, t) {
    const embed = new EmbedBuilder().setColor(round.solved ? 0x4f545c : 0xe67e22)
      .setTitle(t`👑 Vua Tiếng Việt${match.rounds > 1 ? t` · Câu ${round.n}/${match.rounds}` : ''}`)
      .setDescription([
        `# ${round.mixed}`,
        ...(round.solved ? [t`Đáp án: **${round.solved}**`] : [
          t`Ghép các chữ trên thành **từ có 2 tiếng** rồi nhắn vào kênh. Giải càng nhanh càng nhiều xu, tối đa **${t.coins(VTV_COINS)}** ${COIN}.`,
          t`⏳ Hết giờ <t:${Math.ceil((round.at + VTV_MS) / 1000)}:R>.`,
        ]),
      ].join('\n'));
    return { embeds: [embed], ...quiet };
  }
  /** Khoá bảng. Bảng còn đang gửi thì #ask khoá sau khi gửi xong. Không ai phải chờ việc này. */
  #close(match, round, word) {
    round.solved = word;
    if (!round.messageId) return;
    this.edit(match.channelId, round.messageId, this.#board(match, round, speak(this.store, match.guildId)))
      .catch((e) => console.error('Không khoá được câu Vua Tiếng Việt:', e.message));
  }

  #hint(match, round) {
    if (!this.#is(match, round)) return;
    round.hinted = true;
    const t = speak(this.store, match.guildId);
    this.#later(match, () => this.#expire(match, round), VTV_MS - VTV_HINT_MS);
    const hint = round.answer.split(' ').map((s) => [...s].map((c, i) => (i ? '\\_' : c)).join(' ')).join('   ');
    return this.#tell(match, t`💡 Gợi ý: **${hint}**`);
  }

  async #expire(match, round) {
    if (!this.#is(match, round)) return;
    const t = speak(this.store, match.guildId);
    this.#close(match, round, round.answer);
    const text = t`⏰ Hết giờ! Đáp án là **${round.answer}**.`;
    if (match.rounds > 1 && match.played < match.rounds) {
      this.#pause(match);
      return this.#tell(match, text, answerButtons(round.answer, t, false));
    }
    return this.#finish(match, text, { completed: true, word: round.answer });
  }

  /** Nghỉ một chút rồi ra câu sau. */
  #pause(match) {
    this.clearTimer(match.timer);
    match.round = null;
    this.#later(match, () => (this.#matches.get(match.channelId) === match ? this.#ask(match) : null), VTV_BREAK_MS);
  }

  /** `completed`: câu cuối đã giải xong hoặc hết giờ, không phải bị dừng giữa chừng. `word`: đáp án vừa lộ trong tin này. */
  #finish(match, text, { completed = false, word } = {}) {
    const t = speak(this.store, match.guildId);
    this.#drop(match);
    const lines = text ? [text] : [];
    if (match.rounds > 1) {
      const board = [...match.scores].sort((a, b) => b[1].coins - a[1].coins);
      lines.push(t('\n🏁 **Kết quả trận**'), board.map(([id, s], i) => t`${i + 1}. <@${id}>: ${s.right} câu, ${t.coins(s.coins)} ${COIN}`).join('\n') || t('Không ai giải được câu nào.'));
      // Phải có người thi cùng và chơi hết trận mới có thưởng thêm.
      if (board.length > 1 && completed) {
        this.store.addCoins(match.guildId, board[0][0], VTV_WIN_COINS);
        lines.push(t`👑 <@${board[0][0]}> là Vua Tiếng Việt, thưởng thêm **${t.coins(VTV_WIN_COINS)}** ${COIN}!`);
      }
    }
    return this.post(match.channelId, { content: lines.join('\n'), components: answerButtons(word, t, match.rounds === 1), ...quiet });
  }

  /** true nếu tin nhắn là đáp án đúng. Nhận cả từ khác trong từ điển ghép từ đúng bộ chữ đó. */
  async guess(message) {
    const match = this.#matches.get(message.channelId);
    const round = match?.round;
    const word = round && parse('vi', message.content);
    if (!word || signature(word) !== signature(round.answer)) return false;
    if (key(word) !== key(round.answer) && !this.dict.has('vi', word)) return false;
    const id = message.author.id;
    const t = speak(this.store, match.guildId);
    const coins = vtvReward(this.now() - round.at, round.hinted);
    this.store.addCoins(match.guildId, id, coins);
    this.progress.bump(match.guildId, id, 'vtv', this.now());
    const score = match.scores.get(id) ?? { right: 0, coins: 0 };
    match.scores.set(id, { right: score.right + 1, coins: score.coins + coins });
    const more = match.rounds > 1 && match.played < match.rounds;
    this.#close(match, round, key(word));
    if (more) this.#pause(match);
    else this.#drop(match);
    await message.reply({
      content: t`🎉 <@${id}> đúng rồi! Từ cần tìm là **${key(word)}**. +${t.coins(coins)} ${COIN}`,
      components: answerButtons(key(word), t, match.rounds === 1), ...quiet,
    }).catch((e) => console.error('Không trả lời được:', e.message)); // tin bị xoá thì vẫn phải tổng kết trận
    if (match.rounds > 1 && !more) await this.#finish(match, '', { completed: true });
    return true;
  }
}
