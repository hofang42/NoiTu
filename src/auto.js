import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { COIN } from './economy.js';
import { speak } from './lang.js';
import {
  AUTO_MIN_MINUTES, BEASTS, HUNT_ODDS, autoHours, autoPrice, autoRate, autoXp, draw, trapHours, trapRate, upgradeCost,
} from './loot.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const AUTO_PREFIX = 'run:bay:';
/** Bốn chỉ số nâng được. `trap`: người đã nâng bẫy (bản cũ) được giữ cấp ở chỉ số này. */
export const TRAITS = [
  { id: 'toc', icon: '⚡', max: 10, trap: true, typed: ['speed', 'tocdo', 'toc'], name: (t) => t('Tốc độ'), show: (n, t) => t`${autoRate(n)} con mỗi giờ` },
  { id: 'gio', icon: '⏳', max: 9, trap: true, typed: ['time', 'thoigian', 'gio'], name: (t) => t('Thời gian'), show: (n, t) => t`đi tối đa ${autoHours(n)} giờ` },
  { id: 'phi', icon: '🪙', max: 10, typed: ['price', 'gia', 'phi'], name: (t) => t('Giá'), show: (n, t) => t`${autoPrice(n)} xu mỗi con` },
  { id: 'kn', icon: '🎓', max: 10, typed: ['xp', 'kn', 'kinhnghiem'], name: (t) => t('Kinh nghiệm'), show: (n, t) => t`+${autoXp(n)} mỗi giờ cho đội thú` },
];

/** Số phút từ `4h`, `90m`, `1h30`, `4`. null nếu không đọc được. */
export function parseMinutes(text) {
  const m = /^(\d{1,4})(?:(h|g|giờ|gio)(\d{1,2})?(?:m|p|phút|phut)?|(m|p|phút|phut|min))?$/.exec(text);
  if (!m) return null;
  return m[4] ? Number(m[1]) : Number(m[1]) * 60 + Number(m[3] ?? 0);
}

/**
 * Robot săn thú: trả xu, chọn số giờ, robot đi săn rồi bot nhắc khi về. Mỗi người một robot trong mỗi server.
 * Chuyến đi nằm trong database nên bot khởi động lại vẫn còn. Thú được rút lúc nhận, không ai xem trước được.
 */
export class AutoHunt {
  #timers = new Map();

  constructor({ progress, hunting, post, random = Math.random, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { progress, store: progress.store, hunting, post, random, now, setTimer, clearTimer });
    progress.db.exec(`CREATE TABLE IF NOT EXISTS autohunts (
      guild_id TEXT NOT NULL, user_id TEXT NOT NULL, channel_id TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL,
      count INTEGER NOT NULL, xp INTEGER NOT NULL, told INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (guild_id, user_id)) WITHOUT ROWID`);
  }

  level(g, u, { id, max, trap }) {
    return Math.min(max, Math.max(1, this.progress.stat(g, u, `auto:${id}`), trap ? this.progress.stat(g, u, 'bay') : 0));
  }
  #robot(g, u) {
    const [toc, gio, phi, kn] = TRAITS.map((x) => this.level(g, u, x));
    return { rate: autoRate(toc), minutes: autoHours(gio) * 60, price: autoPrice(phi), xp: autoXp(kn) };
  }
  #trip(g, u) { return this.progress.db.prepare('SELECT * FROM autohunts WHERE guild_id = ? AND user_id = ?').get(g, u); }
  #cost(robot, minutes) {
    const count = Math.floor(robot.rate * minutes / 60);
    return { count, coins: count * robot.price };
  }

  /**
   * Một lệnh `hbauto` hoặc một lần bấm nút. Trả về { text, components }.
   * Nút ghi kèm giá đang hiện (`240m =1280`) hoặc cấp sẽ lên (`up speed 2`). Bấm đúp hay bấm bảng cũ mà không còn khớp thì chỉ vẽ lại bảng.
   */
  run(g, u, channelId, args = []) {
    const t = speak(this.store, g, u);
    const [first, second, target] = args;
    const notes = [];
    const old = this.#emptyTrap(g, u, t);
    if (old) notes.push(old);
    if (['notify', 'nhac'].includes(first)) notes.push(this.#notify(g, u, second, t));
    else if (['up', 'upgrade', 'nang'].includes(first)) notes.push(this.#upgrade(g, u, second, target, t));
    const timed = args.length > 0 && !notes[old ? 1 : 0];
    let trip = this.#trip(g, u);
    if (trip && this.now() >= trip.ends) {
      const lines = this.#claim(trip, t);
      if (!timed) return this.#back(g, u, [...notes, ...lines], t);
      notes.push(...lines.filter(Boolean), ''); // vừa nhận thú vừa đi chuyến mới
      trip = null;
    }
    if (timed && trip) notes.push(t('Robot còn đang đi săn, chờ nó về rồi mới đi tiếp được.'));
    else if (timed) {
      const problem = this.#send(g, u, channelId, args, t);
      if (problem) notes.push(problem);
    }
    return this.#trip(g, u) ? this.#progressView(this.#trip(g, u), notes, t) : this.#home(g, u, notes, t);
  }

  /** Trả về câu báo lỗi, hoặc null nếu robot đã lên đường. */
  #send(g, u, channelId, args, t) {
    const robot = this.#robot(g, u);
    const text = args.filter((a) => !a.startsWith('=')).join('');
    const shown = args.find((a) => a.startsWith('='));
    const asked = text === 'max' ? robot.minutes : parseMinutes(text);
    // Số trơn quá lớn thường là gõ phút mà quên chữ m.
    if (asked === null || (/^\d+$/.test(text) && asked > robot.minutes)) return t('Gõ số giờ như `hbauto 2h`, `hbauto 30m` hoặc `hbauto max`.');
    if (asked < AUTO_MIN_MINUTES) return t`Mỗi chuyến đi ít nhất ${AUTO_MIN_MINUTES} phút.`;
    const minutes = Math.min(asked, robot.minutes);
    const { count, coins } = this.#cost(robot, minutes);
    if (shown && Number(shown.slice(1)) !== coins) return t('Robot vừa thay đổi nên giá cũng khác, bạn xem lại rồi bấm nhé.');
    const paid = this.progress.tx(() => {
      if (!this.progress.pay(g, u, coins)) return false;
      this.progress.db.prepare('INSERT INTO autohunts VALUES (?, ?, ?, ?, ?, ?, ?, 0)')
        .run(g, u, channelId, this.now(), this.now() + minutes * MINUTE, count, Math.round(robot.xp * minutes / 60));
      return true;
    });
    if (!paid) return t`Chuyến này tốn **${t.coins(coins)}** ${COIN}, bạn chỉ còn ${t.coins(this.store.coins(g, u))}. Chọn ít giờ hơn nhé.`;
    this.#schedule(this.#trip(g, u));
    return null;
  }

  /** Cất thú vào bộ sưu tập, trả về các dòng kể lại. */
  #claim(trip, t) {
    const { guild_id: g, user_id: u, count, xp } = trip;
    this.clearTimer(this.#timers.get(`${g}:${u}`));
    this.#timers.delete(`${g}:${u}`);
    return this.progress.tx(() => {
      this.progress.db.prepare('DELETE FROM autohunts WHERE guild_id = ? AND user_id = ?').run(g, u);
      return [t`🤖 **Robot đã về** với ${count} con: ${this.hunting.haul(g, u, this.#draw(count))}`, this.hunting.trainTeam(g, u, xp)];
    });
  }
  #back(g, u, lines, t) {
    lines.push(t('-# Thú trùng: `hbsell zoo` để bán, `hbsac` để đổi lấy tinh hoa nâng robot.'));
    const again = this.#goButton(g, u, this.#robot(g, u).minutes, ButtonStyle.Success, t);
    return this.#view(lines.filter(Boolean), [again, this.#button(u, '', t('Xem robot'), ButtonStyle.Secondary)]);
  }
  #draw(count) { return Array.from({ length: count }, () => draw(BEASTS, HUNT_ODDS, this.random)); }

  /** Bẫy của bản cũ còn đang đặt: trả hết thú đã sập bẫy rồi cất bẫy. */
  #emptyTrap(g, u, t) {
    const start = this.progress.stat(g, u, 'baydat');
    if (!start) return null;
    const level = Math.max(1, this.progress.stat(g, u, 'bay'));
    const count = Math.floor(Math.min(trapHours(level) * HOUR, this.now() - start) * trapRate(level) / HOUR);
    return this.progress.tx(() => {
      this.progress.setStat(g, u, 'baydat', 0);
      return count > 0 ? t`🪤 Bẫy đã được thay bằng robot. Bẫy cũ còn ${count} con: ${this.hunting.haul(g, u, this.#draw(count))}` : t('🪤 Bẫy đã được thay bằng robot, cấp bẫy được giữ lại.');
    });
  }

  #upgrade(g, u, typed, target, t) {
    const trait = TRAITS.find((x) => x.typed.includes(typed));
    if (!trait) return t('Chọn thứ muốn nâng: `hbauto up speed`, `hbauto up time`, `hbauto up price` hoặc `hbauto up xp`.');
    const level = this.level(g, u, trait);
    if (target && Number(target) !== level + 1) return t`${trait.name(t)} đang ở cấp ${level}, bạn xem lại giá nâng nhé.`;
    if (level >= trait.max) return t`${trait.name(t)} đã ở cấp cao nhất.`;
    const have = this.progress.stat(g, u, 'tinhhoa');
    if (have < upgradeCost(level)) return t`Nâng lên cấp ${level + 1} cần **${t.coins(upgradeCost(level))}** tinh hoa, bạn có ${t.coins(have)}. Gõ \`hbsac\` để đổi thú trùng lấy tinh hoa.`;
    this.progress.tx(() => {
      this.progress.addStat(g, u, 'tinhhoa', -upgradeCost(level));
      this.progress.setStat(g, u, `auto:${trait.id}`, level + 1);
    });
    return t`⬆️ ${trait.name(t)} lên **cấp ${level + 1}**: ${trait.show(level + 1, t)}.${this.#trip(g, u) ? t(' Tính từ chuyến sau.') : ''}`;
  }
  #notify(g, u, typed, t) {
    const off = ['off', 'tat'].includes(typed);
    if (!off && !['on', 'bat'].includes(typed)) return t('Gõ `hbauto notify off` để tắt nhắc, `hbauto notify on` để bật lại.');
    this.progress.setStat(g, u, 'auto:im', off ? 1 : 0);
    return off ? t('🔕 Bot sẽ không nhắc khi robot về nữa.') : t('🔔 Bot sẽ nhắc bạn khi robot về.');
  }

  // --- Nhắc khi robot về
  resume() { for (const trip of this.progress.db.prepare('SELECT * FROM autohunts WHERE told = 0').all()) this.#schedule(trip); }
  #schedule({ guild_id: g, user_id: u, starts, ends }) {
    const id = `${g}:${u}`;
    this.clearTimer(this.#timers.get(id));
    this.#timers.set(id, this.setTimer(() => {
      this.#timers.delete(id);
      return this.#tell(g, u, starts).catch((e) => console.error('Không nhắc được robot đã về:', e.message));
    }, Math.max(0, ends - this.now())));
  }
  async #tell(g, u, starts) {
    const trip = this.#trip(g, u);
    if (!trip || trip.told || trip.starts !== starts) return;
    this.progress.db.prepare('UPDATE autohunts SET told = 1 WHERE guild_id = ? AND user_id = ?').run(g, u); // đánh dấu trước, thà sót còn hơn nhắc hai lần
    if (this.progress.stat(g, u, 'auto:im')) return;
    const t = speak(this.store, g, u);
    await this.post(trip.channel_id, {
      content: t`🤖 <@${u}> ơi, robot săn về rồi, mang theo **${trip.count}** con thú!\n-# Không muốn nhắc thì gõ \`hbauto notify off\`.`,
      components: this.#rows([this.#button(u, '', t('Nhận thú'), ButtonStyle.Success)]), allowedMentions: { users: [u] },
    });
  }

  // --- Bảng. Nút ghi sẵn chủ, người khác bấm thì thấy robot của chính họ.
  #button(u, args, label, style) { return new ButtonBuilder().setCustomId(`${AUTO_PREFIX}${u}:${args}`).setLabel(label).setStyle(style); }
  #goButton(g, u, minutes, style, t) {
    const { coins } = this.#cost(this.#robot(g, u), minutes);
    return this.#button(u, `${minutes}m =${coins}`, t`Đi ${minutes / 60} giờ (${t.coins(coins)} xu)`, style).setDisabled(this.store.coins(g, u) < coins);
  }
  #rows(...rows) { return rows.map((row) => new ActionRowBuilder().addComponents(row)); }
  #view(lines, ...rows) { return { text: lines.filter((x) => x !== null && x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n'), components: this.#rows(...rows) }; }

  #home(g, u, notes, t) {
    const essence = this.progress.stat(g, u, 'tinhhoa');
    const levels = TRAITS.map((x) => [x, this.level(g, u, x)]);
    const { minutes } = this.#robot(g, u);
    return this.#view([
      ...notes,
      t('🤖 **Robot săn thú**\nTrả xu để robot đi săn giúp bạn. Bạn vẫn tự săn được trong lúc đó.'),
      ...levels.map(([x, n]) => t`${x.icon} **${x.name(t)}** cấp ${n}: ${x.show(n, t)}`),
      t`✨ Bạn có **${t.coins(essence)}** tinh hoa để nâng robot, đổi thêm bằng \`hbsac\`.`,
      t('-# Chọn giờ khác: `hbauto 2h`, `hbauto 30m`.'),
    ], [this.#goButton(g, u, 60, ButtonStyle.Primary, t), this.#goButton(g, u, minutes, ButtonStyle.Success, t)],
    levels.map(([x, n]) => this.#button(u, `up ${x.typed[0]} ${n + 1}`, n >= x.max ? t`${x.name(t)}: tối đa` : `${x.name(t)} (${t.coins(upgradeCost(n))} ✨)`, ButtonStyle.Secondary)
      .setEmoji(x.icon).setDisabled(n >= x.max || essence < upgradeCost(n))));
  }
  #progressView({ user_id: u, starts, ends, count }, notes, t) {
    const done = Math.min(1, Math.max(0, (this.now() - starts) / (ends - starts)));
    const filled = Math.floor(done * 10);
    const at = Math.ceil(ends / 1000);
    return this.#view([
      ...notes,
      t`🤖 **Robot đang đi săn**\n${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)} ${Math.floor(done * 100)}% · đã bắt khoảng ${Math.floor(done * count)}/${count} con`,
      t`⏳ Về lúc <t:${at}:t> (<t:${at}:R>).`,
    ], [this.#button(u, '', t('Xem tiến độ'), ButtonStyle.Secondary)]);
  }
}
