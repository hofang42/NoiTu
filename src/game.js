import { EN_MIN_LETTERS, parse, key, head, tail } from './text.js';
import { WIN_COINS } from './economy.js';

/** Tiếng Anh gần như không bao giờ hết từ, nên chữ cuối nào xuất hiện đủ số lần này thì thắng. */
export const TAIL_WINS = 10;

export class Game {
  #queues = new Map();

  constructor({ store, dict }) {
    this.store = store;
    this.dict = dict;
  }

  start(channelId, guildId, lang) {
    const isUsed = this.#isUsed(channelId);
    const word = this.dict.randomStart(lang, guildId, isUsed);
    this.store.startRound(channelId, guildId, lang, word);
    return { word };
  }

  #isUsed(channelId) { return (w) => this.store.turnsToWait(channelId, w) > 0; }

  stop(channelId) {
    const existed = !!this.store.game(channelId);
    const queue = this.#queues.get(channelId);
    if (queue) queue.cancelled = true;
    this.#queues.delete(channelId);
    this.store.removeGame(channelId);
    return existed;
  }

  /** Chấm lần lượt từng tin trong một kênh, để lượt đang tra online không bị lượt sau vượt mặt. */
  play(turn) {
    const { channelId } = turn;
    if (!this.store.game(channelId)) return Promise.resolve(null);
    const queue = this.#queues.get(channelId) ?? { pending: Promise.resolve(), cancelled: false };
    const run = queue.pending.then(() => queue.cancelled ? null : this.#judge(turn));
    const settled = run.catch(() => {}).then(() => {
      if (this.#queues.get(channelId)?.pending === settled) this.#queues.delete(channelId);
    });
    queue.pending = settled;
    this.#queues.set(channelId, queue);
    return run;
  }

  async #judge({ channelId, userId, text }) {
    const game = this.store.game(channelId);
    if (!game) return null;
    const { lang, guild_id: guildId } = game;
    const word = parse(lang, text);
    if (!word) return null;

    const k = key(word);
    const bad = (reason, detail) => ({ result: 'bad', reason, lang, word, ...detail });
    if (lang === 'en' && word.length < EN_MIN_LETTERS) return bad('short');
    if (game.last_user === userId) return bad('twice');
    if (head(lang, k) !== tail(lang, key(game.current))) return bad('link', { need: tail(lang, game.current) });
    const wait = this.store.turnsToWait(channelId, k);
    if (wait) return bad('used', { wait });

    const known = await this.dict.check(guildId, lang, word);
    // Ván có thể bị dừng hoặc mở lại trong lúc tra online.
    if (this.store.game(channelId)?.round_id !== game.round_id) return null;
    if (known === null) return { result: 'unsure', lang, word };
    if (!known) return bad('unknown');

    const reached = lang === 'en' ? this.store.tailCount(channelId, lang, word) + 1 : undefined;
    const byCount = reached >= TAIL_WINS;
    // Dự tính trạng thái sau lượt này, chỉ ghi điểm khi đã tra xong.
    const blocked = (candidate) => candidate === k || this.store.turnsToWait(channelId, candidate) > 1;
    const canContinue = !byCount && await this.dict.canContinue(guildId, lang, word, blocked);
    if (this.store.game(channelId)?.round_id !== game.round_id) return null;
    if (canContinue === null) return { result: 'unsure', reason: 'next', lang, word };
    this.store.accept(game, word, userId);
    if (canContinue) return { result: 'ok', lang, word, count: reached };
    this.store.addCoins(guildId, userId, WIN_COINS);
    return { result: 'win', lang, word, count: reached, byCount, next: this.start(channelId, guildId, lang).word };
  }
}
