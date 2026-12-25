import { readFileSync } from 'node:fs';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { COIN } from './economy.js';
import { speak } from './lang.js';

export const TRIVIA_PREFIX = 'tv:';
export const TRIVIA_MS = 15_000;
export const TRIVIA_BREAK_MS = 6_000;
export const TRIVIA_ROUNDS = 5;
export const TRIVIA_ROUNDS_MAX = 15;
export const TRIVIA_COINS = 150;
/** Thưởng thêm cho người trả lời đúng sớm nhất, và cho người thắng trận từ 5 câu trở lên. */
export const TRIVIA_FAST_COINS = 50;
export const TRIVIA_WIN_COINS = 500;
/** Bộ câu hỏi có hạn, nên mỗi ngày chỉ trả xu cho chừng này câu đúng để không ai học thuộc rồi cày xu. */
export const TRIVIA_DAILY = 30;
/** Ngần này câu liền không ai trả lời thì tự dừng. */
const IDLE_MAX = 2;
const LETTERS = ['A', 'B', 'C', 'D'];
const COLORS = { general: 0x3498db, emoji: 0x9b59b6, proverb: 0x27ae60 };
export const TRIVIA_KINDS = Object.keys(COLORS);
const kindName = (kind, t) => ({ general: () => t('🧠 Kiến thức'), emoji: () => t('🖼️ Đuổi hình bắt chữ'), proverb: () => t('📜 Ca dao tục ngữ') })[kind]();

/** Mỗi dòng trong data/trivia.txt: loại|câu hỏi|đáp án đúng|ba đáp án sai. */
export const loadTrivia = () => readFileSync(new URL('../data/trivia.txt', import.meta.url), 'utf8').split(/\r?\n/)
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => { const [kind, ask, right, ...wrong] = line.split('|'); return { kind, ask, right, wrong }; });

/**
 * Đố vui trắc nghiệm: cả kênh bấm nút, mỗi người chọn một lần, hết giờ mới lộ đáp án.
 * Mỗi kênh một trận, giữ trong bộ nhớ.
 */
export class Trivia {
  #matches = new Map();
  /** Câu chưa hỏi của từng server và loại, để hỏi hết mới lặp lại. */
  #decks = new Map();
  #serial = 0;

  constructor({ store, progress, post, edit, random = Math.random, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, bank = loadTrivia() }) {
    Object.assign(this, { store, progress, post, edit, random, now, setTimer, clearTimer, bank });
  }

  active(channelId) { return this.#matches.has(channelId); }
  owner(channelId) { return this.#matches.get(channelId)?.owner; }

  /** false nếu kênh đang chơi. `kind` bỏ trống thì trộn mọi loại. */
  async start(channelId, guildId, { rounds = TRIVIA_ROUNDS, kind = null, owner } = {}) {
    if (this.active(channelId)) return false;
    const match = { id: `${this.now().toString(36)}${++this.#serial}`, channelId, guildId, owner, rounds, kind, played: 0, idle: 0, scores: new Map(), round: null };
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
    this.#drop(match);
    if (round?.messageId) await this.#show(match, round, this.#board(match, round, t, t('🛑 Đã dừng.')));
    await this.#finish(match, false);
    return true;
  }

  #live(match) { return this.#matches.get(match.channelId) === match; }
  #drop(match) {
    this.clearTimer(match.timer);
    match.round = null;
    if (this.#live(match)) this.#matches.delete(match.channelId);
  }
  #later(match, fn, ms) {
    match.timer = this.setTimer(() => Promise.resolve(fn()).catch((e) => {
      console.error('Lỗi đố vui:', e.message);
      this.#drop(match);
    }), ms);
  }
  #shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  #draw({ guildId, kind }) {
    const id = `${guildId}:${kind}`;
    if (!this.#decks.get(id)?.length) this.#decks.set(id, this.#shuffle(this.bank.filter((q) => !kind || q.kind === kind)));
    return this.#decks.get(id).pop();
  }

  async #ask(match) {
    const t = speak(this.store, match.guildId);
    const q = this.#draw(match);
    match.played++;
    const round = { n: match.played, q, options: this.#shuffle([q.right, ...q.wrong]), picks: new Map(), endsAt: this.now() + TRIVIA_MS };
    match.round = round;
    const messageId = await this.post(match.channelId, this.#board(match, round, t));
    round.messageId = messageId;
    round.endsAt = this.now() + TRIVIA_MS; // Discord gửi chậm thì người chơi vẫn đủ giờ
    if (!this.#live(match)) return this.#show(match, round, this.#board(match, round, t, t('🛑 Đã dừng.'))); // bị dừng trong lúc gửi câu
    this.#later(match, () => this.#reveal(match, round), TRIVIA_MS);
  }

  /** `result` có nội dung thì khoá nút và lộ đáp án. */
  #board(match, round, t, result = '') {
    const { q, options } = round;
    const big = q.kind === 'emoji' ? `# ${q.ask}` : `### ${q.ask}`;
    const embed = new EmbedBuilder().setColor(COLORS[q.kind]).setTitle(t`${kindName(q.kind, t)} · Câu ${round.n}/${match.rounds}`)
      .setDescription([
        big,
        options.map((o, i) => `${result && o === q.right ? '✅' : `**${LETTERS[i]}.**`} ${o}`).join('\n'),
        '',
        result || t`Bấm nút để chọn, mỗi người một lần. Hết giờ <t:${Math.ceil(round.endsAt / 1000)}:R>.`,
      ].join('\n'));
    const buttons = options.map((o, i) => new ButtonBuilder().setCustomId(`${TRIVIA_PREFIX}${match.id}:${round.n}:${i}`).setLabel(LETTERS[i])
      .setStyle(result ? (o === q.right ? ButtonStyle.Success : ButtonStyle.Secondary) : ButtonStyle.Primary).setDisabled(!!result));
    return { embeds: [embed], components: [new ActionRowBuilder().addComponents(buttons)], allowedMentions: { parse: [] } };
  }

  /** Sửa bảng câu hỏi, không sửa được thì đăng tin mới. Lỗi cả hai thì trận vẫn chạy tiếp. */
  async #show(match, round, msg) {
    await this.edit(match.channelId, round.messageId, msg).catch(() => this.post(match.channelId, msg))
      .catch((e) => console.error('Không đăng được đáp án đố vui:', e.message));
  }

  /** Câu trả lời riêng cho người bấm nút. */
  pick(customId, channelId, userId, t) {
    const [id, n, i] = customId.slice(TRIVIA_PREFIX.length).split(':');
    const match = this.#matches.get(channelId);
    const round = match?.round;
    if (!round || match.id !== id || round.n !== Number(n) || this.now() >= round.endsAt) return t('Câu này đã hết giờ.');
    const before = round.picks.get(userId);
    if (before !== undefined) return t`Bạn đã chọn **${LETTERS[before]}** rồi, không đổi được.`;
    round.picks.set(userId, Number(i));
    return t`Đã chọn **${LETTERS[i]}**. Chờ hết giờ để xem đáp án nhé.`;
  }

  async #reveal(match, round) {
    if (!this.#live(match) || match.round !== round) return;
    match.round = null;
    const t = speak(this.store, match.guildId);
    const right = round.options.indexOf(round.q.right);
    const winners = [...round.picks].filter(([, i]) => i === right).map(([u]) => u); // theo thứ tự bấm
    const lines = this.progress.tx(() => winners.map((u, i) => {
      const coins = this.progress.bump(match.guildId, u, 'dovui', this.now()) <= TRIVIA_DAILY ? TRIVIA_COINS + (i === 0 ? TRIVIA_FAST_COINS : 0) : 0;
      if (coins) this.store.addCoins(match.guildId, u, coins);
      const score = match.scores.get(u) ?? { right: 0, coins: 0 };
      match.scores.set(u, { right: score.right + 1, coins: score.coins + coins });
      return `${i === 0 ? '⚡ ' : ''}<@${u}>${coins ? ` +${coins}` : ''}`;
    }));
    const list = lines.length > 15 ? [...lines.slice(0, 15), t`và ${lines.length - 15} người nữa`] : lines;
    const result = winners.length ? t`🎉 Đúng: ${list.join(', ')}` : round.picks.size ? t('Không ai đúng câu này.') : t('⏰ Hết giờ, không ai trả lời.');
    match.idle = round.picks.size ? 0 : match.idle + 1;
    const last = match.played >= match.rounds || match.idle >= IDLE_MAX;
    // Hẹn câu sau trước khi gửi tin, để lệnh dừng trong lúc gửi vẫn huỷ được.
    if (last) this.#drop(match);
    else this.#later(match, () => (this.#live(match) ? this.#ask(match) : null), TRIVIA_BREAK_MS);
    await this.#show(match, round, this.#board(match, round, t, result));
    if (last) await this.#finish(match, match.played >= match.rounds);
  }

  /** Bảng điểm cuối trận. `completed`: đã hỏi đủ số câu. */
  async #finish(match, completed) {
    const t = speak(this.store, match.guildId);
    const board = [...match.scores].sort((a, b) => b[1].right - a[1].right || b[1].coins - a[1].coins);
    const lines = [t('🏁 **Kết quả đố vui**'), board.slice(0, 10).map(([id, s], i) => t`${i + 1}. <@${id}>: ${s.right} câu, ${t.coins(s.coins)} ${COIN}`).join('\n') || t('Không ai trả lời đúng câu nào.')];
    const [first] = board;
    if (completed && match.rounds >= TRIVIA_ROUNDS && board.length > 1 && this.progress.today(match.guildId, first[0], 'dovui', this.now()) <= TRIVIA_DAILY) {
      this.store.addCoins(match.guildId, first[0], TRIVIA_WIN_COINS);
      lines.push(t`👑 <@${first[0]}> thắng trận, thưởng thêm **${t.coins(TRIVIA_WIN_COINS)}** ${COIN}!`);
    }
    await this.post(match.channelId, { content: lines.join('\n'), allowedMentions: { parse: [] } })
      .catch((e) => console.error('Không gửi được kết quả đố vui:', e.message));
  }
}
