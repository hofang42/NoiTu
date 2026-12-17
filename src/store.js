import { DatabaseSync } from 'node:sqlite';
import { key } from './text.js';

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
        channel_id TEXT NOT NULL, word TEXT NOT NULL, PRIMARY KEY (channel_id, word)) WITHOUT ROWID;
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
  }

  #run(sql, ...args) { return this.db.prepare(sql).run(...args); }
  #get(sql, ...args) { return this.db.prepare(sql).get(...args); }
  #all(sql, ...args) { return this.db.prepare(sql).all(...args); }
  #transaction(fn) {
    this.db.exec('BEGIN');
    try { fn(); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  game(channelId) { return this.#get('SELECT * FROM games WHERE channel_id = ?', channelId); }
  usedWords(channelId) {
    return new Set(this.#all('SELECT word FROM used WHERE channel_id = ?', channelId).map((r) => r.word));
  }

  startRound(channelId, guildId, lang, word) {
    this.#transaction(() => {
      this.#run('DELETE FROM used WHERE channel_id = ?', channelId);
      this.#run('INSERT OR REPLACE INTO games VALUES (?, ?, ?, ?, ?, NULL)', channelId, guildId, lang, crypto.randomUUID(), word);
      this.#run('INSERT INTO used VALUES (?, ?)', channelId, key(word));
    });
  }
  accept(game, word, userId) {
    this.#transaction(() => {
      this.#run('UPDATE games SET current = ?, last_user = ? WHERE channel_id = ?', word, userId, game.channel_id);
      this.#run('INSERT INTO used VALUES (?, ?)', game.channel_id, key(word));
      this.#run(`INSERT INTO scores VALUES (?, ?, ?, 1)
        ON CONFLICT DO UPDATE SET points = points + 1`, game.guild_id, game.lang, userId);
    });
  }
  removeGame(channelId) {
    this.#transaction(() => {
      this.#run('DELETE FROM games WHERE channel_id = ?', channelId);
      this.#run('DELETE FROM used WHERE channel_id = ?', channelId);
    });
  }

  top(guildId, lang, limit = 10) {
    return this.#all('SELECT user_id, points FROM scores WHERE guild_id = ? AND lang = ? ORDER BY points DESC, user_id LIMIT ?', guildId, lang, limit);
  }

  addCustom(guildId, lang, word) { this.#run('INSERT OR IGNORE INTO custom VALUES (?, ?, ?)', guildId, lang, key(word)); }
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
