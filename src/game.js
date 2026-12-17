import { parse, key, head, tail } from './text.js';

const bad = (reason) => ({ result: 'bad', reason });

export class Game {
  #queues = new Map();

  constructor({ store, dict }) {
    this.store = store;
    this.dict = dict;
  }

  start(channelId, guildId, lang) {
    const word = this.dict.randomStart(lang);
    this.store.startRound(channelId, guildId, lang, word);
    return { word };
  }

  stop(channelId) {
    const existed = !!this.store.game(channelId);
    this.store.removeGame(channelId);
    return existed;
  }

  /** Chấm lần lượt từng tin trong một kênh, để lượt đang tra online không bị lượt sau vượt mặt. */
  play(turn) {
    const { channelId } = turn;
    const run = (this.#queues.get(channelId) ?? Promise.resolve()).then(() => this.#judge(turn));
    const settled = run.catch(() => {}).then(() => {
      if (this.#queues.get(channelId) === settled) this.#queues.delete(channelId);
    });
    this.#queues.set(channelId, settled);
    return run;
  }

  async #judge({ channelId, userId, text }) {
    const game = this.store.game(channelId);
    if (!game) return null;
    const { lang, guild_id: guildId } = game;
    const word = parse(lang, text);
    if (!word) return null;

    const k = key(word);
    if (lang === 'en' && word.length < 3) return bad('short');
    if (game.last_user === userId) return bad('twice');
    if (head(lang, k) !== tail(lang, key(game.current))) return bad('link');
    const isUsed = (w) => this.store.isUsed(channelId, w);
    if (isUsed(k)) return bad('used');

    const known = await this.dict.check(guildId, lang, word);
    // Ván có thể bị dừng hoặc mở lại trong lúc tra online.
    if (this.store.game(channelId)?.round_id !== game.round_id) return null;
    if (known === null) return { result: 'unsure' };
    if (!known) return bad('unknown');

    this.store.accept(game, word, userId);
    if (this.dict.hasNext(guildId, lang, word, isUsed)) return { result: 'ok' };
    return { result: 'win', word, next: this.start(channelId, guildId, lang).word };
  }
}
