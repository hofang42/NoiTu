import { COIN } from './economy.js';
import { byCode, speak } from './lang.js';
import {
  BATTLE_MS, BEASTS, BOX_CHANCE, BOX_DAILY, ESSENCE, FIRST_BONUS, GEMS, HUNT_MS, HUNT_ODDS, KIND_NAMES, PET_LEVEL_MAX, PET_XP,
  TIERS, TRAP_MAX, ZOO_POINTS, draw, levelOf, petNeed, pick, trapCost, trapHours, trapRate, withLuck,
} from './loot.js';

const HOUR = 3600_000;
export const TEAM_SIZE = 3;
const MAX_ROUNDS = 20;
const BEAST = new Map(BEASTS.map((b) => [b.key, b]));
export const POINTS = new Map(BEASTS.map((b) => [b.id, ZOO_POINTS[b.tier]]));

/** Chỉ số của một con thú: bậc và cấp càng cao càng mạnh, mỗi kiểu có một thế mạnh. */
export function petStats(beast, level) {
  const power = (1 + 0.25 * beast.tier) * (1 + 0.08 * (level - 1));
  return {
    beast, level,
    hp: Math.round(100 * power * (beast.kind === 'thu' ? 1.35 : 1)),
    attack: Math.round(22 * power * (beast.kind === 'cong' ? 1.3 : 1)),
    crit: beast.kind === 'nhanh' ? 0.35 : 0.05,
  };
}

/**
 * Hai đội tự đánh theo lượt: mỗi con còn sống đánh con đứng đầu đội kia, đòn chí mạng gây gấp đôi.
 * Trả về { won: true | false | null (hoà), rounds, left } với `left` là phần trăm máu còn lại của mỗi đội.
 */
export function fight(ours, theirs, random = Math.random) {
  const sides = [ours, theirs].map((team) => team.map((p) => ({ ...p, max: p.hp })));
  const alive = (side) => side.filter((p) => p.hp > 0);
  const first = random() < 0.5 ? 0 : 1; // bên đánh trước, đổi lượt mỗi vòng
  let rounds = 0;
  while (rounds < MAX_ROUNDS && sides.every((s) => alive(s).length)) {
    for (const turn of [0, 1]) {
      const attackers = sides[(first + rounds + turn) % 2];
      const defenders = sides[(first + rounds + turn + 1) % 2];
      for (const p of alive(attackers)) {
        const target = alive(defenders)[0];
        if (!target) break;
        target.hp = Math.max(0, target.hp - Math.round(p.attack * (0.85 + 0.3 * random()) * (random() < p.crit ? 2 : 1)));
      }
    }
    rounds++;
  }
  const left = sides.map((s) => Math.round(100 * s.reduce((n, p) => n + p.hp, 0) / s.reduce((n, p) => n + p.max, 0)));
  const down = sides.map((s) => !alive(s).length);
  return { won: down[0] === down[1] ? (left[0] === left[1] ? null : left[0] > left[1]) : down[1], rounds, left };
}

/** Săn thú: hộp quà và ngọc, tinh hoa và bẫy, đội hình và đấu thú. */
export class Hunting {
  constructor({ progress, random = Math.random, now = Date.now }) {
    Object.assign(this, { progress, store: progress.store, random, now });
  }

  /** Thêm thú vào bộ sưu tập, thưởng loài mới. Trả về { count, bonus }. */
  collect(g, u, beast) {
    const count = this.progress.addItem(g, u, beast.id);
    const bonus = count === 1 ? FIRST_BONUS[beast.tier] : 0;
    if (bonus) this.store.addCoins(g, u, bonus);
    return { count, bonus };
  }

  #list(g, u, beasts) {
    const t = speak(this.store, g, u);
    const caught = new Map();
    let bonus = 0;
    for (const b of beasts) {
      caught.set(b, (caught.get(b) ?? 0) + 1);
      bonus += this.collect(g, u, b).bonus;
    }
    const text = [...caught].sort((a, b) => b[0].tier - a[0].tier)
      .map(([b, n]) => `${b.icon} ${t(b.name)}${n > 1 ? ` ×${n}` : ''}${b.tier > 1 ? ` **(${t(TIERS[b.tier])})**` : ''}`).join(', ');
    return text + (bonus ? t`\n🆕 Có loài mới! Thưởng **${t.coins(bonus)}** ${COIN}.` : '');
  }

  hunt(g, u) {
    const p = this.progress;
    const until = this.store.takeCooldown(g, u, 'san', HUNT_MS, this.now());
    if (until) return { until };
    const t = speak(this.store, g, u);
    return p.tx(() => {
      const gems = GEMS.filter((x) => p.stat(g, u, `ngoc:${x.id}`) > 0);
      for (const x of gems) p.addStat(g, u, `ngoc:${x.id}`, -1);
      const luck = gems.reduce((n, x) => n + x.luck, 0);
      const beasts = Array.from({ length: 1 + gems.reduce((n, x) => n + x.animals, 0) },
        () => draw(BEASTS, withLuck(HUNT_ODDS, luck), this.random));
      const lines = [t`🏹 Bạn bắt được ${this.#list(g, u, beasts)}`];
      const ups = this.#trainTeam(g, u, beasts.reduce((n, b) => n + PET_XP[b.tier], 0));
      if (ups) lines.push(ups);
      // Lần săn đầu trong ngày luôn có hộp, tối đa BOX_DAILY hộp mỗi ngày.
      const boxes = p.today(g, u, 'hop', this.now());
      if (boxes === 0 || (boxes < BOX_DAILY && this.random() < BOX_CHANCE)) {
        p.bump(g, u, 'hop', this.now());
        lines.push(t`📦 Nhặt được **hộp quà** (${boxes + 1}/${BOX_DAILY} hôm nay). Đang có ${p.addStat(g, u, 'box', 1)}, gõ \`hbopen\` để mở.`);
      }
      if (gems.length) lines.push(`-# ${gems.map((x) => t`${x.icon} còn ${p.stat(g, u, `ngoc:${x.id}`)} lần`).join(' · ')}`);
      p.bump(g, u, 'san', this.now());
      return { text: lines.join('\n') };
    });
  }

  /** Mở mọi hộp đang có. null nếu không có hộp nào. */
  openBoxes(g, u) {
    const p = this.progress;
    const n = p.stat(g, u, 'box');
    if (!n) return null;
    const t = speak(this.store, g, u);
    return p.tx(() => {
      p.setStat(g, u, 'box', 0);
      const got = new Map();
      for (let i = 0; i < n; i++) {
        let roll = this.random() * GEMS.reduce((sum, x) => sum + x.weight, 0);
        const gem = GEMS.find((x) => (roll -= x.weight) < 0) ?? GEMS.at(-1);
        got.set(gem, (got.get(gem) ?? 0) + 1);
        p.addStat(g, u, `ngoc:${gem.id}`, gem.charges);
      }
      return [t`📦 Đã mở ${n} hộp quà:`, ...[...got].map(([x, c]) =>
        t`${x.icon} **${t(x.name)}**${c > 1 ? ` ×${c}` : ''}: ${t(x.about)}, còn ${p.stat(g, u, `ngoc:${x.id}`)} lần săn.`)].join('\n');
    });
  }

  // --- Bán hoặc hiến thú trùng, luôn giữ 1 con mỗi loài nên đội hình không bao giờ mất thú
  #spare(g, u, worth, give) {
    return this.progress.tx(() => {
      const taken = this.progress.takeItems(g, u, BEASTS, 1);
      const gain = taken.reduce((sum, { good, n }) => sum + worth(good) * n, 0);
      if (gain) give(gain);
      return { sold: taken.reduce((sum, { n }) => sum + n, 0), gain, coins: this.store.coins(g, u), essence: this.progress.stat(g, u, 'tinhhoa') };
    });
  }
  sell(g, u) { return this.#spare(g, u, (b) => b.price, (n) => this.store.addCoins(g, u, n)); }
  sacrifice(g, u) { return this.#spare(g, u, (b) => ESSENCE[b.tier], (n) => this.progress.addStat(g, u, 'tinhhoa', n)); }

  // --- Bẫy: đặt rồi đi chơi, quay lại thu thú
  trapLevel(g, u) { return Math.max(1, this.progress.stat(g, u, 'bay')); }
  /** Số thú trong bẫy, tính cả phần lẻ. */
  #caught(level, start) { return Math.min(trapHours(level) * HOUR, this.now() - start) * trapRate(level) / HOUR; }
  trap(g, u) {
    const t = speak(this.store, g, u);
    const p = this.progress;
    const level = this.trapLevel(g, u);
    const start = p.stat(g, u, 'baydat');
    const now = this.now();
    if (!start) {
      p.setStat(g, u, 'baydat', now);
      return t`🪤 Đã đặt bẫy cấp ${level}: khoảng ${trapRate(level)} con mỗi giờ, đầy sau ${trapHours(level)} giờ. Gõ \`hbtrap\` lúc quay lại để thu.`;
    }
    const n = Math.floor(this.#caught(level, start));
    if (!n) return t`🪤 Bẫy chưa có con nào, quay lại <t:${Math.ceil((start + HOUR / trapRate(level)) / 1000)}:R> nhé.`;
    return p.tx(() => {
      // Bẫy chưa đầy thì giữ lại phần lẻ cho lần thu sau.
      const full = n >= trapHours(level) * trapRate(level);
      p.setStat(g, u, 'baydat', full ? now : start + Math.floor(n * HOUR / trapRate(level)));
      const beasts = Array.from({ length: n }, () => draw(BEASTS, HUNT_ODDS, this.random));
      return t`🪤 Thu bẫy được ${n} con: ${this.#list(g, u, beasts)}\nBẫy đã được đặt lại, đầy sau ${trapHours(level)} giờ.`;
    });
  }
  upgradeTrap(g, u) {
    const t = speak(this.store, g, u);
    const p = this.progress;
    const level = this.trapLevel(g, u);
    if (level >= TRAP_MAX) return t('Bẫy đã ở cấp cao nhất.');
    const have = p.stat(g, u, 'tinhhoa');
    if (have < trapCost(level)) return t`Nâng bẫy lên cấp ${level + 1} cần **${t.coins(trapCost(level))}** tinh hoa, bạn có ${t.coins(have)}. Gõ \`hbsac\` để đổi thú trùng lấy tinh hoa.`;
    p.tx(() => {
      p.addStat(g, u, 'tinhhoa', -trapCost(level));
      p.setStat(g, u, 'bay', level + 1);
      // Giữ nguyên số thú đã sập bẫy, tốc độ mới chỉ tính từ lúc nâng.
      const start = p.stat(g, u, 'baydat');
      if (start) p.setStat(g, u, 'baydat', Math.floor(this.now() - this.#caught(level, start) * HOUR / trapRate(level + 1)));
    });
    return t`🪤 Bẫy lên **cấp ${level + 1}**: ${trapRate(level + 1)} con mỗi giờ, tối đa ${trapHours(level + 1)} giờ.`;
  }

  // --- Đội hình
  petLevel(g, u, beast) { return levelOf(this.progress.stat(g, u, `pet:${beast.key}`), petNeed, PET_LEVEL_MAX); }
  team(g, u) {
    return (this.progress.choice(g, u, 'doi') ?? '').split(' ').map((k) => BEAST.get(k)).filter(Boolean)
      .map((b) => petStats(b, this.petLevel(g, u, b).level));
  }
  /** Trả về lỗi dạng chữ, hoặc null nếu đã đổi đội. */
  setTeam(g, u, words) {
    const t = speak(this.store, g, u);
    const beasts = words.map((w) => byCode(BEASTS, w));
    const have = this.progress.items(g, u);
    if (words.length > TEAM_SIZE) return t`Đội tối đa ${TEAM_SIZE} con.`;
    for (const [i, beast] of beasts.entries()) {
      const typed = words[i].replace(/[`\\]/g, '').slice(0, 20);
      if (!beast) return t`Không có thú tên \`${typed}\`. Xem mã của từng con bằng \`hbzoo\`.`;
      if (!have.has(beast.id)) return t`Bạn chưa có ${t(beast.name)}.`;
    }
    if (new Set(beasts).size < beasts.length) return t('Mỗi loài chỉ vào đội một lần.');
    this.progress.setChoice(g, u, 'doi', beasts.map((b) => b.key).join(' '));
    return null;
  }
  describe(team, t) {
    return team.map((p, i) => t`${i + 1}. ${p.beast.icon} **${t(p.beast.name)}** cấp ${p.level} · ${t(KIND_NAMES[p.beast.kind])} · ❤️ ${p.hp} · ⚔️ ${p.attack}`).join('\n');
  }
  /** Chia kinh nghiệm cho cả đội, trả về dòng báo lên cấp nếu có. */
  #trainTeam(g, u, xp) {
    const t = speak(this.store, g, u);
    const ups = [];
    for (const { beast, level } of this.team(g, u)) {
      this.progress.addStat(g, u, `pet:${beast.key}`, xp);
      const now = this.petLevel(g, u, beast).level;
      if (now > level) ups.push(t`${beast.icon} ${t(beast.name)} lên cấp ${now}`);
    }
    return ups.length ? `⬆️ ${ups.join(', ')}!` : '';
  }

  /** Đấu với đội của `rival`, hoặc một người ngẫu nhiên trong server, hoặc thú rừng ngang sức. */
  battle(g, u, rival) {
    const t = speak(this.store, g, u);
    const p = this.progress;
    const ours = this.team(g, u);
    if (!ours.length) return { text: t('Bạn chưa có đội. Chọn tối đa 3 con bằng `hbteam chicken duck rabbit`.') };
    if (rival === u) return { text: t('Không tự đấu với mình được.') };
    if (rival && !this.team(g, rival).length) return { text: t`<@${rival}> chưa có đội thú.` };
    const until = this.store.takeCooldown(g, u, 'dau', BATTLE_MS, this.now());
    if (until) return { until };
    const foe = rival ?? pick(p.others(g, u, 'doi').map((r) => r.user_id).filter((id) => this.team(g, id).length), this.random);
    // Người lạ mạnh hơn hẳn hoặc yếu hơn hẳn thì trận đấu vô nghĩa, gặp thú rừng thay thế.
    const might = (team) => team.reduce((n, x) => n + x.hp * x.attack, 0);
    const near = foe && might(this.team(g, foe)) < 3 * might(ours) && might(ours) < 3 * might(this.team(g, foe));
    const theirs = rival || near ? this.team(g, foe) : ours.map(({ beast, level }) =>
      petStats(pick(BEASTS.filter((b) => b.tier === beast.tier), this.random), Math.max(1, level - 1 + Math.floor(this.random() * 3))));
    const name = rival || near ? t`đội của <@${foe}>` : t('bầy thú rừng');
    const { won, rounds, left } = fight(ours, theirs, this.random);
    return p.tx(() => {
      const icons = (team) => team.map((x) => x.beast.icon).join('');
      const lines = [`⚔️ ${icons(ours)}  vs  ${icons(theirs)}  ${name}`,
        t`${won === null ? t('🤝 **Hoà**') : won ? t('🏆 **Thắng!**') : t('💀 **Thua**')} sau ${rounds} hiệp. Máu còn lại: ${left[0]}% và ${left[1]}%.`];
      // Đấu giao hữu không tính chuỗi và không có xu, để hai người không dàn xếp kiếm xu.
      if (!rival) {
        const streak = won ? p.addStat(g, u, 'chuoi', 1) : won === false ? 0 : p.stat(g, u, 'chuoi');
        p.setStat(g, u, 'chuoi', streak);
        if (won) {
          const coins = 80 + (streak % 5 === 0 ? 100 * Math.min(streak, 50) / 5 : 0);
          this.store.addCoins(g, u, coins);
          lines.push(t`+${t.coins(coins)} ${COIN} · Chuỗi thắng **${streak}**`);
          p.bump(g, u, 'dau', this.now());
        }
      }
      const ups = this.#trainTeam(g, u, won ? 40 : 15);
      if (ups) lines.push(ups);
      return { text: lines.join('\n') };
    });
  }
}
