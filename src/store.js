import { DatabaseSync } from 'node:sqlite';
import { key, tail } from './text.js';
import { BET_MAX, BET_MIN, GIFT_DAILY, GIFT_MIN, START_COINS, WORD_COINS, dailyReward, vnDay } from './economy.js';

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
      CREATE TABLE IF NOT EXISTS wallets (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, coins INTEGER NOT NULL, PRIMARY KEY (guild_id, user_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS bc_rounds (
        channel_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL, message_id TEXT, ends_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS bc_bets (
        channel_id TEXT NOT NULL, user_id TEXT NOT NULL, animal TEXT NOT NULL, amount INTEGER NOT NULL,
        PRIMARY KEY (channel_id, user_id, animal));
      CREATE TABLE IF NOT EXISTS gifts (
        guild_id TEXT NOT NULL, from_id TEXT NOT NULL, to_id TEXT NOT NULL, amount INTEGER NOT NULL,
        day TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS gifts_from ON gifts (guild_id, from_id, day);
      CREATE INDEX IF NOT EXISTS gifts_to ON gifts (guild_id, to_id, day);
      CREATE TABLE IF NOT EXISTS scores (
        guild_id TEXT NOT NULL, lang TEXT NOT NULL, user_id TEXT NOT NULL, points INTEGER NOT NULL,
        PRIMARY KEY (guild_id, lang, user_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS custom (
        guild_id TEXT NOT NULL, lang TEXT NOT NULL, word TEXT NOT NULL,
        PRIMARY KEY (guild_id, lang, word)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS online (
        lang TEXT NOT NULL, word TEXT NOT NULL, found INTEGER NOT NULL, at INTEGER NOT NULL,
        PRIMARY KEY (lang, word)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS turn_sources (
        message_id TEXT PRIMARY KEY, lang TEXT NOT NULL, word TEXT NOT NULL, kind TEXT NOT NULL,
        explained INTEGER NOT NULL DEFAULT 0
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS daily (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, day TEXT NOT NULL, streak INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS cooldowns (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, action TEXT NOT NULL, until INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id, action)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS items (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, item TEXT NOT NULL, count INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id, item)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS rods (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, level INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS wild_channels (channel_id TEXT PRIMARY KEY, guild_id TEXT NOT NULL) WITHOUT ROWID;
    `);
    // Database tạo trước khi có luật 50 lượt chưa có cột này.
    if (!this.#all('PRAGMA table_info(used)').some((c) => c.name === 'turn')) {
      this.db.exec('ALTER TABLE used ADD COLUMN turn INTEGER NOT NULL DEFAULT 0');
    }
    this.#transaction(() => {
      if (!this.#all('PRAGMA table_info(turn_sources)').some((c) => c.name === 'explained')) {
        this.db.exec('ALTER TABLE turn_sources ADD COLUMN explained INTEGER NOT NULL DEFAULT 0');
      }
      if (!this.#all('PRAGMA table_info(online)').some((c) => c.name === 'source')) {
        this.db.exec("ALTER TABLE online ADD COLUMN source TEXT; DELETE FROM online WHERE lang = 'en' AND found = 0");
      }
      // Chấm lại các mục tiếng Anh từng được nhận chỉ dựa vào tiêu đề ngôn ngữ.
      if (this.#get('PRAGMA user_version').user_version < 1) {
        this.db.exec("DELETE FROM online WHERE lang = 'en' AND found = 1; PRAGMA user_version = 1");
      }
    });
  }

  #run(sql, ...args) { return this.db.prepare(sql).run(...args); }
  #get(sql, ...args) { return this.db.prepare(sql).get(...args); }
  #all(sql, ...args) { return this.db.prepare(sql).all(...args); }
  #transaction(fn) {
    this.db.exec('BEGIN');
    try { fn(); this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  game(channelId) { return this.#get('SELECT * FROM games WHERE channel_id = ?', channelId); }
  saveTurnSource(messageId, lang, word, kind) {
    this.#run('INSERT OR IGNORE INTO turn_sources (message_id, lang, word, kind) VALUES (?, ?, ?, ?)', messageId, lang, word, kind);
  }
  turnSource(messageId) {
    return this.#get('SELECT lang, word, kind, explained FROM turn_sources WHERE message_id = ?', messageId);
  }
  markTurnExplained(messageId) {
    this.#run('UPDATE turn_sources SET explained = 1 WHERE message_id = ?', messageId);
  }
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
      this.#add(game.guild_id, userId, WORD_COINS);
    });
  }
  removeGame(channelId) {
    this.#transaction(() => {
      this.#run('DELETE FROM games WHERE channel_id = ?', channelId);
      this.#run('DELETE FROM used WHERE channel_id = ?', channelId);
      this.#run('DELETE FROM tails WHERE channel_id = ?', channelId);
    });
  }

  // --- Ví xu: ví chưa có thì coi như đang có START_COINS.
  #add(guildId, userId, delta) {
    this.#run(`INSERT INTO wallets VALUES (?, ?, ?)
      ON CONFLICT DO UPDATE SET coins = coins + excluded.coins - ?`, guildId, userId, START_COINS + delta, START_COINS);
  }
  coins(guildId, userId) {
    return this.#get('SELECT coins FROM wallets WHERE guild_id = ? AND user_id = ?', guildId, userId)?.coins ?? START_COINS;
  }
  addCoins(guildId, userId, delta) { this.#add(guildId, userId, delta); }
  richest(guildId, limit = 10) {
    return this.#all('SELECT user_id, coins FROM wallets WHERE guild_id = ? ORDER BY coins DESC, user_id LIMIT ?', guildId, limit);
  }

  // --- Cho xu, có hạn mức theo ngày giờ Việt Nam
  giftedToday(guildId, userId, now) {
    const day = vnDay(now);
    const sum = (sql) => this.#get(`SELECT COALESCE(SUM(amount), 0) AS n FROM gifts WHERE guild_id = ? AND ${sql} AND day = ?`,
      guildId, userId, day).n;
    return { sent: sum('from_id = ?'), received: sum('to_id = ?') };
  }
  /**
   * Chuyển xu. Lỗi: self, range, poor {coins}, sendCap {left}, recvCap {left}.
   * Thành công: { coins (người cho còn), toCoins, sentLeft (hôm nay còn cho được) }.
   */
  gift({ guildId, from, to, amount, now }) {
    if (from === to) return { error: 'self' };
    if (!Number.isInteger(amount) || amount < GIFT_MIN) return { error: 'range' };
    let result;
    this.#transaction(() => {
      const coins = this.coins(guildId, from);
      const sendLeft = GIFT_DAILY - this.giftedToday(guildId, from, now).sent;
      const recvLeft = GIFT_DAILY - this.giftedToday(guildId, to, now).received;
      if (amount > sendLeft) result = { error: 'sendCap', left: sendLeft };
      else if (amount > recvLeft) result = { error: 'recvCap', left: recvLeft };
      else if (amount > coins) result = { error: 'poor', coins };
      if (result) return;
      this.#add(guildId, from, -amount);
      this.#add(guildId, to, amount);
      this.#run('INSERT INTO gifts VALUES (?, ?, ?, ?, ?, ?)', guildId, from, to, amount, vnDay(now), now);
      result = { coins: coins - amount, toCoins: this.coins(guildId, to), sentLeft: sendLeft - amount };
    });
    return result;
  }

  // --- Điểm danh, tính theo ngày giờ Việt Nam
  /** { reward, streak, coins }, hoặc { error: 'claimed', streak } nếu hôm nay đã nhận. */
  claimDaily(guildId, userId, now) {
    const last = this.#get('SELECT day, streak FROM daily WHERE guild_id = ? AND user_id = ?', guildId, userId);
    const today = vnDay(now);
    if (last?.day === today) return { error: 'claimed', streak: last.streak };
    const streak = last?.day === vnDay(now - 24 * 3600_000) ? last.streak + 1 : 1;
    const reward = dailyReward(streak);
    this.#transaction(() => {
      this.#run('INSERT OR REPLACE INTO daily VALUES (?, ?, ?, ?)', guildId, userId, today, streak);
      this.#add(guildId, userId, reward);
    });
    return { reward, streak, coins: this.coins(guildId, userId) };
  }

  // --- Câu cá và sưu tập thú
  /** 0 nếu dùng được (và bắt đầu tính giờ chờ), ngược lại là thời điểm hết chờ. */
  takeCooldown(guildId, userId, action, ms, now) {
    const until = this.#get('SELECT until FROM cooldowns WHERE guild_id = ? AND user_id = ? AND action = ?',
      guildId, userId, action)?.until ?? 0;
    if (until > now) return until;
    this.#run('INSERT OR REPLACE INTO cooldowns VALUES (?, ?, ?, ?)', guildId, userId, action, now + ms);
    return 0;
  }
  /** Thêm một món, kèm thưởng nếu là lần đầu có. Trả về số lượng đang có. */
  addItem(guildId, userId, item, firstBonus = 0) {
    let count;
    this.#transaction(() => {
      count = this.#get(`INSERT INTO items VALUES (?, ?, ?, 1)
        ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count`, guildId, userId, item).count;
      if (count === 1 && firstBonus) this.#add(guildId, userId, firstBonus);
    });
    return count;
  }
  /** Map từ mã món tới số lượng. */
  items(guildId, userId) {
    return new Map(this.#all('SELECT item, count FROM items WHERE guild_id = ? AND user_id = ?', guildId, userId)
      .map((r) => [r.item, r.count]));
  }
  /** Bán các món trong `goods` ({ id, price }), giữ lại `keep` con mỗi loại. */
  sellItems(guildId, userId, goods, keep = 0) {
    const have = this.items(guildId, userId);
    let sold = 0;
    let gain = 0;
    this.#transaction(() => {
      for (const { id, price } of goods) {
        const n = (have.get(id) ?? 0) - keep;
        if (n <= 0) continue;
        sold += n;
        gain += n * price;
        if (keep) this.#run('UPDATE items SET count = ? WHERE guild_id = ? AND user_id = ? AND item = ?', keep, guildId, userId, id);
        else this.#run('DELETE FROM items WHERE guild_id = ? AND user_id = ? AND item = ?', guildId, userId, id);
      }
      if (gain) this.#add(guildId, userId, gain);
    });
    return { sold, gain, coins: this.coins(guildId, userId) };
  }
  rodLevel(guildId, userId) {
    return this.#get('SELECT level FROM rods WHERE guild_id = ? AND user_id = ?', guildId, userId)?.level ?? 1;
  }
  /** false nếu không đủ xu. */
  buyRod(guildId, userId, level, cost) {
    if (this.coins(guildId, userId) < cost) return false;
    this.#transaction(() => {
      this.#add(guildId, userId, -cost);
      this.#run('INSERT OR REPLACE INTO rods VALUES (?, ?, ?)', guildId, userId, level);
    });
    return true;
  }
  isWildChannel(channelId) { return !!this.#get('SELECT 1 FROM wild_channels WHERE channel_id = ?', channelId); }
  setWildChannel(channelId, guildId, on) {
    if (on) this.#run('INSERT OR IGNORE INTO wild_channels VALUES (?, ?)', channelId, guildId);
    else this.#run('DELETE FROM wild_channels WHERE channel_id = ?', channelId);
  }

  // --- Bầu cua
  bcRound(channelId) { return this.#get('SELECT * FROM bc_rounds WHERE channel_id = ?', channelId); }
  bcRounds() { return this.#all('SELECT * FROM bc_rounds'); }
  /** false nếu kênh đang có ván. */
  bcOpen(channelId, guildId, endsAt) {
    return this.#run('INSERT OR IGNORE INTO bc_rounds VALUES (?, ?, NULL, ?)', channelId, guildId, endsAt).changes > 0;
  }
  bcSetMessage(channelId, messageId) {
    this.#run('UPDATE bc_rounds SET message_id = ? WHERE channel_id = ?', messageId, channelId);
  }
  bcBets(channelId) { return this.#all('SELECT user_id, animal, amount FROM bc_bets WHERE channel_id = ? ORDER BY rowid', channelId); }
  /**
   * Trừ xu và ghi cược trong một giao dịch.
   * Trả về { total, coins } nếu nhận, hoặc { error: 'closed' | 'range' | 'max' | 'poor', coins }.
   */
  bcBet({ channelId, messageId, userId, animal, amount, now }) {
    const round = this.bcRound(channelId);
    if (!round || round.ends_at <= now || (messageId && round.message_id !== messageId)) return { error: 'closed' };
    const coins = this.coins(round.guild_id, userId);
    if (!Number.isInteger(amount) || amount < BET_MIN || amount > BET_MAX) return { error: 'range', coins };
    const before = this.#get('SELECT amount FROM bc_bets WHERE channel_id = ? AND user_id = ? AND animal = ?',
      channelId, userId, animal)?.amount ?? 0;
    if (before + amount > BET_MAX) return { error: 'max', coins, total: before };
    if (amount > coins) return { error: 'poor', coins };
    this.#transaction(() => {
      this.#add(round.guild_id, userId, -amount);
      this.#run(`INSERT INTO bc_bets VALUES (?, ?, ?, ?)
        ON CONFLICT DO UPDATE SET amount = amount + excluded.amount`, channelId, userId, animal, amount);
    });
    return { total: before + amount, coins: coins - amount };
  }
  /** Trả thưởng và xoá ván trong một giao dịch. `prize(bet)` là số xu trả về cho cược đó. Trả về null nếu ván không còn. */
  bcSettle(channelId, prize) {
    const round = this.bcRound(channelId);
    if (!round) return null;
    const bets = this.bcBets(channelId).map((b) => ({ ...b, prize: prize(b) }));
    this.#transaction(() => {
      for (const b of bets) if (b.prize) this.#add(round.guild_id, b.user_id, b.prize);
      this.#run('DELETE FROM bc_bets WHERE channel_id = ?', channelId);
      this.#run('DELETE FROM bc_rounds WHERE channel_id = ?', channelId);
    });
    return { round, bets };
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
  onlineSource(lang, word) {
    return this.#get('SELECT source FROM online WHERE lang = ? AND word = ? AND found = 1', lang, key(word))?.source;
  }

  saveOnline(lang, word, found, source = null) {
    this.#run('INSERT OR REPLACE INTO online (lang, word, found, at, source) VALUES (?, ?, ?, ?, ?)',
      lang, key(word), found ? 1 : 0, Date.now(), source);
  }

  close() { this.db.close(); }
}
