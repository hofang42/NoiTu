import { dailyReward, vnDay } from './economy.js';

export const FREEZE_MAX = 2;
const DAY = 24 * 3600_000;

/** Dữ liệu dài hạn của câu cá, săn thú, điểm danh và nhiệm vụ. Dùng chung database với Store. */
export class Progress {
  #depth = 0;

  constructor(store) {
    this.store = store;
    this.db = store.db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS stats (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, key TEXT NOT NULL, value INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id, key)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS choices (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
        PRIMARY KEY (guild_id, user_id, key)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS today (
        guild_id TEXT NOT NULL, user_id TEXT NOT NULL, key TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id, key)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS records (
        guild_id TEXT NOT NULL, item TEXT NOT NULL, user_id TEXT NOT NULL, grams INTEGER NOT NULL,
        PRIMARY KEY (guild_id, item)) WITHOUT ROWID;
    `);
  }

  #run(sql, ...args) { return this.db.prepare(sql).run(...args); }
  #get(sql, ...args) { return this.db.prepare(sql).get(...args); }
  #all(sql, ...args) { return this.db.prepare(sql).all(...args); }
  /** Gộp nhiều thay đổi thành một. Gọi lồng nhau thì dùng chung giao dịch ngoài cùng. */
  tx(fn) {
    if (this.#depth) return fn();
    this.db.exec('BEGIN');
    this.#depth++;
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    } finally {
      this.#depth--;
    }
  }

  // --- Số đếm lâu dài: kinh nghiệm, bùa, mồi, hộp, tinh hoa...
  stat(g, u, key) { return this.#get('SELECT value FROM stats WHERE guild_id = ? AND user_id = ? AND key = ?', g, u, key)?.value ?? 0; }
  setStat(g, u, key, value) { this.#run('INSERT OR REPLACE INTO stats VALUES (?, ?, ?, ?)', g, u, key, value); }
  addStat(g, u, key, delta) {
    this.#run(`INSERT INTO stats VALUES (?, ?, ?, ?)
      ON CONFLICT DO UPDATE SET value = value + excluded.value`, g, u, key, delta);
    return this.stat(g, u, key);
  }
  choice(g, u, key) { return this.#get('SELECT value FROM choices WHERE guild_id = ? AND user_id = ? AND key = ?', g, u, key)?.value; }
  setChoice(g, u, key, value) {
    if (value === null) this.#run('DELETE FROM choices WHERE guild_id = ? AND user_id = ? AND key = ?', g, u, key);
    else this.#run('INSERT OR REPLACE INTO choices VALUES (?, ?, ?, ?)', g, u, key, value);
  }
  /** Lựa chọn `key` của mọi người khác trong server. */
  others(g, u, key) { return this.#all('SELECT user_id, value FROM choices WHERE guild_id = ? AND key = ? AND user_id <> ?', g, key, u); }

  // --- Số đếm trong ngày, tự về 0 lúc 0 giờ Việt Nam
  today(g, u, key, now) {
    const row = this.#get('SELECT day, count FROM today WHERE guild_id = ? AND user_id = ? AND key = ?', g, u, key);
    return row?.day === vnDay(now) ? row.count : 0;
  }
  bump(g, u, key, now, by = 1) {
    const count = this.today(g, u, key, now) + by;
    this.#run('INSERT OR REPLACE INTO today VALUES (?, ?, ?, ?, ?)', g, u, key, vnDay(now), count);
    return count;
  }

  // --- Món đồ (bảng `items` của Store)
  items(g, u) { return this.store.items(g, u); }
  /** Cộng một món, trả về số đang có. */
  addItem(g, u, item) {
    this.#run(`INSERT INTO items VALUES (?, ?, ?, 1)
      ON CONFLICT DO UPDATE SET count = count + 1`, g, u, item);
    return this.#get('SELECT count FROM items WHERE guild_id = ? AND user_id = ? AND item = ?', g, u, item).count;
  }
  /** Lấy đi các món trong `goods`, giữ `keep` con mỗi loại. Trả về [{ good, n }]. */
  takeItems(g, u, goods, keep = 0) {
    const have = this.items(g, u);
    const taken = [];
    for (const good of goods) {
      const n = (have.get(good.id) ?? 0) - keep;
      if (n <= 0) continue;
      taken.push({ good, n });
      if (keep) this.#run('UPDATE items SET count = ? WHERE guild_id = ? AND user_id = ? AND item = ?', keep, g, u, good.id);
      else this.#run('DELETE FROM items WHERE guild_id = ? AND user_id = ? AND item = ?', g, u, good.id);
    }
    return taken;
  }
  /** Trừ xu nếu đủ. */
  pay(g, u, cost) {
    if (this.store.coins(g, u) < cost) return false;
    this.store.addCoins(g, u, -cost);
    return true;
  }
  pointsBoard(g, points, limit = 10) {
    const total = new Map();
    for (const r of this.#all('SELECT user_id, item, count FROM items WHERE guild_id = ?', g)) {
      if (points.has(r.item)) total.set(r.user_id, (total.get(r.user_id) ?? 0) + points.get(r.item) * r.count);
    }
    return [...total].sort((a, b) => b[1] - a[1]).slice(0, limit);
  }

  // --- Kỷ lục cân nặng của server
  /** true nếu vừa lập kỷ lục mới cho loài này. */
  weigh(g, u, item, grams) {
    const best = this.#get('SELECT grams FROM records WHERE guild_id = ? AND item = ?', g, item)?.grams ?? 0;
    if (grams <= best) return false;
    this.#run('INSERT OR REPLACE INTO records VALUES (?, ?, ?, ?)', g, item, u, grams);
    return true;
  }
  records(g) { return this.#all('SELECT item, user_id, grams FROM records WHERE guild_id = ?', g); }

  // --- Điểm danh
  /**
   * { reward, streak, coins, used (thẻ giữ chuỗi vừa dùng), freezes, halved }, hoặc { error: 'claimed', streak }.
   * Lỡ ngày thì dùng thẻ giữ chuỗi, hết thẻ thì chuỗi còn một nửa chứ không về 0.
   */
  claimDaily(g, u, now) {
    const today = vnDay(now);
    const last = this.#get('SELECT day, streak FROM daily WHERE guild_id = ? AND user_id = ?', g, u);
    if (last?.day === today) return { error: 'claimed', streak: last.streak };
    const missed = last ? Math.max(0, Math.round((Date.parse(today) - Date.parse(last.day)) / DAY) - 1) : 0;
    let freezes = this.stat(g, u, 'freeze');
    const used = missed && missed <= freezes ? missed : 0;
    const halved = missed > 0 && !used;
    freezes -= used;
    const streak = Math.max(1, (halved ? Math.floor(last.streak / 2) : last?.streak ?? 0) + (halved ? 0 : 1));
    if (streak % 7 === 0 && !halved) freezes = Math.min(FREEZE_MAX, freezes + 1);
    const reward = dailyReward(streak);
    this.tx(() => {
      this.#run('INSERT OR REPLACE INTO daily VALUES (?, ?, ?, ?)', g, u, today, streak);
      this.setStat(g, u, 'freeze', freezes);
      this.addStat(g, u, 'box', 1);
      this.store.addCoins(g, u, reward);
    });
    return { reward, streak, used, halved, freezes, coins: this.store.coins(g, u) };
  }
}
