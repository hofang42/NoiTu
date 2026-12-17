import { DatabaseSync } from 'node:sqlite';
import { key, tail } from './text.js';

/** Từ đã dùng bị khoá cho tới khi kênh có thêm chừng này lượt đúng. */
export const REUSE_AFTER = 50;
const NOT_FOUND_TTL = 7 * 24 * 3600 * 1000;

export class Store {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS games (
        channel_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, lang TEXT NOT NULL,
        round_id TEXT NOT NULL, current TEXT NOT NULL, last_user TEXT);
      CREATE TABLE IF NOT EXISTS used (
        channel_id TEXT NOT NULL, word TEXT NOT NULL, turn INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (channel_id, word)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS tails (
        channel_id TEXT NOT NULL, tail TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (channel_id, tail)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS scores (
        guild_id TEXT NOT NULL, lang TEXT NOT NULL, user_id TEXT NOT NULL, points INTEGER NOT NULL,
        PRIMARY KEY (guild_id, lang, user_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS custom (
        guild_id TEXT NOT NULL, lang TEXT NOT NULL, word TEXT NOT NULL,
        PRIMARY KEY (guild_id, lang, word)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS online (
        lang TEXT NOT NULL, word TEXT NOT NULL, found INTEGER NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY (lang, word)) WITHOUT ROWID;
    `);
    // Database tạo trước khi có luật 50 lượt chưa có cột này.
    if (!this.#all('PRAGMA table_info(used)').some((c) => c.name === 'turn')) {
      this.db.exec('ALTER TABLE used ADD COLUMN turn INTEGER NOT NULL DEFAULT 0');
    }
  }

  #run(sql, ...args) { return this.db.prepare(sql).run(...args); }
  #get(sql, ...args) { return this.db.prepare(sql).get(...args); }
  #all(sql, ...args) { return this.db.prepare(sql).all(...args); }
  #transaction(fn) {
    this.db.exec('BEGIN');
    try { fn(); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  game(channelId) { return this.#get('SELECT * FROM games WHERE channel_id = ?', channelId); }
  #lastTurn(channelId) {
    return this.#get('SELECT COALESCE(MAX(turn), 0) AS turn FROM used WHERE channel_id = ?', channelId).turn;
  }
  /** Số lượt phải chờ nữa mới được dùng lại từ này, 0 nếu dùng được ngay. */
  turnsToWait(channelId, word) {
    const row = this.#get('SELECT turn FROM used WHERE channel_id = ? AND word = ?', channelId, key(word));
    return row ? Math.max(0, REUSE_AFTER - (this.#lastTurn(channelId) - row.turn)) : 0;
  }
  #markUsed(channelId, word) {
    const turn = this.#lastTurn(channelId) + 1;
    this.#run('INSERT OR REPLACE INTO used VALUES (?, ?, ?)', channelId, key(word), turn);
    this.#run('DELETE FROM used WHERE channel_id = ? AND turn <= ?', channelId, turn - REUSE_AFTER);
  }

  /** Số từ trong ván này có cùng đuôi với `word`. */
  tailCount(channelId, lang, word) {
    return this.#get('SELECT count FROM tails WHERE channel_id = ? AND tail = ?', channelId, tail(lang, key(word)))?.count ?? 0;
  }
  #countTail(channelId, lang, word) {
    this.#run(`INSERT INTO tails VALUES (?, ?, 1)
      ON CONFLICT DO UPDATE SET count = count + 1`, channelId, tail(lang, key(word)));
  }

  startRound(channelId, guildId, lang, word) {
    this.#transaction(() => {
      this.#run('INSERT OR REPLACE INTO games VALUES (?, ?, ?, ?, ?, NULL)', channelId, guildId, lang, crypto.randomUUID(), word);
      this.#markUsed(channelId, word);
      this.#run('DELETE FROM tails WHERE channel_id = ?', channelId);
      this.#countTail(channelId, lang, word);
    });
  }
  accept(game, word, userId) {
    this.#transaction(() => {
      this.#run('UPDATE games SET current = ?, last_user = ? WHERE channel_id = ?', word, userId, game.channel_id);
      this.#markUsed(game.channel_id, word);
      this.#countTail(game.channel_id, game.lang, word);
      this.#run(`INSERT INTO scores VALUES (?, ?, ?, 1)
        ON CONFLICT DO UPDATE SET points = points + 1`, game.guild_id, game.lang, userId);
    });
  }
  removeGame(channelId) {
    this.#transaction(() => {
      this.#run('DELETE FROM games WHERE channel_id = ?', channelId);
      this.#run('DELETE FROM used WHERE channel_id = ?', channelId);
      this.#run('DELETE FROM tails WHERE channel_id = ?', channelId);
    });
  }

  top(guildId, lang, limit = 10) {
    return this.#all('SELECT user_id, points FROM scores WHERE guild_id = ? AND lang = ? ORDER BY points DESC, user_id LIMIT ?', guildId, lang, limit);
  }

  addCustom(guildId, lang, word) { this.#run('INSERT OR IGNORE INTO custom VALUES (?, ?, ?)', guildId, lang, key(word)); }
  /** true nếu từ có trong danh sách server tự thêm và đã được xoá. */
  removeCustom(guildId, lang, word) {
    return this.#run('DELETE FROM custom WHERE guild_id = ? AND lang = ? AND word = ?', guildId, lang, key(word)).changes > 0;
  }
  customWords(guildId, lang) {
    return this.#all('SELECT word FROM custom WHERE guild_id = ? AND lang = ?', guildId, lang)
      .map((r) => r.word).sort((a, b) => a.localeCompare(b, 'vi'));
  }
  /** Từ server tự thêm và từ từng tìm thấy online. */
  extraWords(guildId, lang) {
    return this.#all(`SELECT word FROM custom WHERE guild_id = ? AND lang = ?
      UNION SELECT word FROM online WHERE lang = ? AND found = 1`, guildId, lang, lang).map((r) => r.word);
  }
  isCustom(guildId, lang, word) {
    return !!this.#get('SELECT 1 FROM custom WHERE guild_id = ? AND lang = ? AND word = ?', guildId, lang, key(word));
  }

  onlineResult(lang, word) {
    const row = this.#get('SELECT found, at FROM online WHERE lang = ? AND word = ?', lang, key(word));
    if (!row || (!row.found && Date.now() - row.at > NOT_FOUND_TTL)) return undefined;
    return !!row.found;
  }
  saveOnline(lang, word, found) {
    this.#run('INSERT OR REPLACE INTO online VALUES (?, ?, ?, ?)', lang, key(word), found ? 1 : 0, Date.now());
  }

  close() { this.db.close(); }
}
