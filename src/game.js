import { parse, key, head, tail } from './text.js';

const START_TRIES = 50;

export class Game {
  #queues = new Map();

  constructor({ store, dict }) {
    this.store = store;
    this.dict = dict;
  }

  start(channelId, guildId, lang) {
    const isUsed = this.#isUsed(channelId);
    let word;
    // Từ vừa dùng gần đây vẫn bị khoá qua ván mới, nên tránh mở ván bằng từ đó hoặc bằng ngõ cụt.
    for (let i = 0; i < START_TRIES; i++) {
      word = this.dict.randomStart(lang);
      if (!isUsed(word) && this.dict.hasNext(guildId, lang, word, isUsed)) break;
    }
    this.store.startRound(channelId, guildId, lang, word);
    return { word };
  }

  #isUsed(channelId) { return (w) => this.store.turnsToWait(channelId, w) > 0; }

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
    const bad = (reason, detail) => ({ result: 'bad', reason, lang, word, ...detail });
    if (lang === 'en' && word.length < 3) return bad('short');
    if (game.last_user === userId) return bad('twice');
    if (head(lang, k) !== tail(lang, key(game.current))) return bad('link', { need: tail(lang, game.current) });
    const wait = this.store.turnsToWait(channelId, k);
    if (wait) return bad('used', { wait });

    const known = await this.dict.check(guildId, lang, word);
    // Ván có thể bị dừng hoặc mở lại trong lúc tra online.
    if (this.store.game(channelId)?.round_id !== game.round_id) return null;
    if (known === null) return { result: 'unsure', lang, word };
    if (!known) return bad('unknown');

    this.store.accept(game, word, userId);
    if (this.dict.hasNext(guildId, lang, word, this.#isUsed(channelId))) return { result: 'ok' };
    return { result: 'win', word, next: this.start(channelId, guildId, lang).word };
  }
}
