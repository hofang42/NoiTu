/**
 * Xu đang giữ trong ván chưa xong (giá đang trả, tiền góp). Trừ khỏi ví ngay khi cược,
 * và nằm trong database để bot tắt giữa ván thì lần chạy sau trả lại đủ.
 */
export class Pot {
  constructor({ store, progress }) {
    Object.assign(this, { store, progress, db: store.db });
    this.db.exec(`CREATE TABLE IF NOT EXISTS pots (
      game TEXT NOT NULL, channel_id TEXT NOT NULL, guild_id TEXT NOT NULL, user_id TEXT NOT NULL, amount INTEGER NOT NULL,
      PRIMARY KEY (game, channel_id, user_id)) WITHOUT ROWID`);
  }

  /** false nếu không đủ xu. */
  take(game, channelId, guildId, userId, amount) {
    return this.progress.tx(() => {
      if (!this.progress.pay(guildId, userId, amount)) return false;
      this.db.prepare(`INSERT INTO pots VALUES (?, ?, ?, ?, ?)
        ON CONFLICT DO UPDATE SET amount = amount + excluded.amount`).run(game, channelId, guildId, userId, amount);
      return true;
    });
  }
  /** Bỏ phần đang giữ mà không trả lại: ván đã xong, tiền được chia ở nơi khác. */
  clear(game, channelId) { this.db.prepare('DELETE FROM pots WHERE game = ? AND channel_id = ?').run(game, channelId); }
  /** Trả lại cho mọi người trong một ván. */
  refund(game, channelId) { this.#giveBack('WHERE game = ? AND channel_id = ?', game, channelId); }
  /** Lúc bot khởi động: chưa ván nào mở, nên mọi khoản còn giữ đều là của ván bị cắt ngang. */
  refundAll() { this.#giveBack(''); }

  #giveBack(where, ...args) {
    this.progress.tx(() => {
      for (const p of this.db.prepare(`SELECT * FROM pots ${where}`).all(...args)) this.store.addCoins(p.guild_id, p.user_id, p.amount);
      this.db.prepare(`DELETE FROM pots ${where}`).run(...args);
    });
  }
}
