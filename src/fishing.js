import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { COIN, formatCoins } from './economy.js';
import {
  BAITS, BIG_CHANCE, CHARMS, CHARM_MAX, CHEST_CHANCE, FISH, FISH_MS, FISH_ODDS, FISH_XP, PLACES, RODS, TIERS,
  draw, fishNeed, levelOf, pick, placeBonus, withLuck,
} from './loot.js';

export const FISH_PREFIX = 'cau:';
export const PULL_MS = 20_000;
const SPOTS = 4;
const PULLS = 2;

export const kilos = (grams) => (grams < 1000 ? `${grams} g` : `${(grams / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} kg`);
const byId = (list, id) => list.find((x) => x.id === id);

/** Câu cá: vùng câu mở theo cấp, mồi, rương, bùa, sổ cá, kỷ lục và cá lớn phải bấm nút kéo lên. */
export class Fishing {
  #big = new Map();

  constructor({ progress, random = Math.random, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { progress, store: progress.store, random, now, setTimer, clearTimer });
  }

  profile(g, u) {
    const p = this.progress;
    const level = levelOf(p.stat(g, u, 'cauxp'), fishNeed);
    const charms = Object.fromEntries(CHARMS.map((c) => [c.id, p.stat(g, u, `bua:${c.id}`)]));
    const bait = byId(BAITS, p.choice(g, u, 'moi'));
    return {
      ...level, charms, rod: RODS[this.store.rodLevel(g, u) - 1],
      place: byId(PLACES, p.choice(g, u, 'vung')) ?? PLACES[0],
      bait: bait && p.stat(g, u, `moi:${bait.id}`) > 0 ? bait : null,
      price: 1 + 0.02 * charms.tai,
    };
  }

  /** Một lần quăng câu. Trả về { until } nếu chưa hồi, ngược lại { text, components, onSent }. */
  cast(g, u) {
    const until = this.store.takeCooldown(g, u, 'cau', FISH_MS, this.now());
    if (until) return { until };
    const me = this.profile(g, u);
    const { bait, place, rod } = me;
    const luck = rod.luck + (bait?.luck ?? 0) + 0.02 * me.charms.may;
    const lines = [];
    this.progress.tx(() => {
      const before = me.level;
      const caught = new Map();
      let xp = 0;
      for (let i = 0; i < rod.catch + (bait?.catch ?? 0); i++) {
        const fish = draw(place.fish, withLuck(FISH_ODDS, luck), this.random);
        caught.set(fish, (caught.get(fish) ?? 0) + 1);
        xp += FISH_XP[fish.tier];
        this.#keep(g, u, fish, lines);
      }
      lines.unshift(`${place.icon} **${place.name}**: ${[...caught].map(([f, n]) => `${f.icon} ${f.name}${n > 1 ? ` ×${n}` : ''}${f.tier > 1 ? ` **(${TIERS[f.tier]})**` : ''}`).join(', ')}`);
      if (bait) {
        const left = this.progress.addStat(g, u, `moi:${bait.id}`, -1);
        if (!left) lines.push(`${bait.icon} Hết ${bait.name.toLowerCase()} rồi, gõ \`hbmua ${bait.id} 10\` để mua thêm.`);
      }
      if (this.random() < CHEST_CHANCE * (bait?.chest ?? 1)) lines.push(this.#chest(g, u, place));
      this.#gainXp(g, u, Math.round(xp * (bait?.xp ?? 1) * (1 + 0.03 * me.charms.hoc)), before, lines);
      this.progress.bump(g, u, 'cau', this.now());
    });
    if (this.random() >= BIG_CHANCE) return { text: lines.join('\n') };
    return this.#bite(g, u, place, lines);
  }

  #gainXp(g, u, xp, before, lines) {
    const { level, xp: into, need } = levelOf(this.progress.addStat(g, u, 'cauxp', xp), fishNeed);
    lines.push(`-# +${xp} kinh nghiệm · Cấp ${level} (${into}/${need})`);
    if (level <= before) return;
    lines.push(`⬆️ Lên **cấp ${level}**!`);
    for (const p of PLACES) if (p.level > before && p.level <= level) lines.push(`🗺️ Mở vùng mới: ${p.icon} **${p.name}**, gõ \`hbdi ${p.id}\`.`);
    for (const b of BAITS) if (b.level > before && b.level <= level) lines.push(`🛒 Mua được mồi mới: ${b.icon} **${b.name}**.`);
  }

  /** Cất cá vào túi, ghi sổ cá và kỷ lục. */
  #keep(g, u, fish, lines) {
    this.progress.addItem(g, u, fish.id);
    const grams = Math.max(1, Math.round(fish.grams * (0.5 + 2 * this.random() ** 3)));
    if (this.progress.weigh(g, u, fish.id, grams) && fish.tier >= 2) lines.push(`🏅 Kỷ lục server: ${fish.icon} **${fish.name}** nặng **${kilos(grams)}**!`);
    if (this.progress.addStat(g, u, `so:${fish.id}`, 1) > 1) return;
    const place = byId(PLACES, fish.place);
    lines.push(`📖 Loài mới trong sổ: ${fish.icon} **${fish.name}**`);
    if (place.fish.every((f) => this.progress.stat(g, u, `so:${f.id}`))) {
      this.store.addCoins(g, u, placeBonus(place));
      lines.push(`🏆 Đủ mọi loài ở **${place.name}**! Thưởng **${formatCoins(placeBonus(place))}** ${COIN}.`);
    }
  }

  #chest(g, u, place) {
    const p = this.progress;
    const roll = this.random();
    const charm = pick(CHARMS.filter((c) => p.stat(g, u, `bua:${c.id}`) < CHARM_MAX), this.random);
    if (roll < 0.25 && charm) {
      const level = p.addStat(g, u, `bua:${charm.id}`, 1);
      return `🎁 Rương báu! ${charm.icon} **${charm.name}** lên cấp ${level} (${charm.about}).`;
    }
    if (roll < 0.6) {
      const { level } = this.profile(g, u);
      const bait = pick(BAITS.filter((b) => b.level <= level), this.random);
      p.addStat(g, u, `moi:${bait.id}`, 5);
      return `🎁 Rương báu! Có 5 ${bait.icon} **${bait.name}**, gõ \`hbmoi ${bait.id}\` để dùng.`;
    }
    const coins = Math.round((300 + this.random() * 1_200) * place.rate);
    this.store.addCoins(g, u, coins);
    return `🎁 Rương báu! Có **${formatCoins(coins)}** ${COIN}.`;
  }

  // --- Cá lớn: bóng cá đổi chỗ, bấm đúng ô để kéo
  #bite(g, u, place, lines) {
    const id = crypto.randomUUID().slice(0, 8);
    const big = {
      g, u, place, pulls: 0, spot: Math.floor(this.random() * SPOTS), lines,
      fish: draw(place.fish.filter((f) => f.tier >= 2), withLuck(FISH_ODDS, 0.3).map((w, i) => (i < 2 ? 0 : w)), this.random),
    };
    this.#big.set(id, big);
    this.#wait(id, big); // tính giờ ngay, để tin gửi lỗi thì cá vẫn tự thoát
    return {
      text: this.#water(big), components: this.#spots(id, big),
      onSent: (edit) => { big.edit = edit; },
    };
  }
  #water(big) {
    return [...big.lines, `\n🎣 **Cá lớn cắn câu!** Bấm vào ô có bóng cá để kéo (${big.pulls + 1}/${PULLS}).`,
      `# ${Array.from({ length: SPOTS }, (_, i) => (i === big.spot ? '🐟' : '🌊')).join(' ')}`].join('\n');
  }
  #spots(id, big) {
    return [new ActionRowBuilder().addComponents(Array.from({ length: SPOTS }, (_, i) => new ButtonBuilder()
      .setCustomId(`${FISH_PREFIX}${id}:${big.pulls}:${i}`).setLabel(`${i + 1}`).setStyle(ButtonStyle.Primary)))];
  }
  #wait(id, big) {
    this.clearTimer(big.timer);
    big.timer = this.setTimer(() => {
      if (!this.#big.delete(id)) return;
      return big.edit?.({ content: [...big.lines, '\n💨 Bạn kéo chậm quá, cá lớn thoát mất.'].join('\n'), components: [] })
        .catch((e) => console.error('Không sửa được tin câu cá:', e.message));
    }, PULL_MS);
  }

  async handle(i) {
    const [id, step, spot] = i.customId.slice(FISH_PREFIX.length).split(':');
    const big = this.#big.get(id);
    if (!big || Number(step) !== big.pulls) return i.whisper('Con cá này không còn ở đây nữa.');
    if (big.u !== i.user.id) return i.whisper('Đây là cá của người khác, gõ `hbcau` để tự câu nhé.');
    if (Number(spot) !== big.spot) {
      this.#end(id, big);
      return i.update({ content: [...big.lines, '\n💥 Kéo trượt! Cá lớn đã thoát.'].join('\n'), components: [] });
    }
    if (++big.pulls < PULLS) {
      big.spot = (big.spot + 1 + Math.floor(this.random() * (SPOTS - 1))) % SPOTS;
      this.#wait(id, big);
      return i.update({ content: this.#water(big), components: this.#spots(id, big) });
    }
    this.#end(id, big);
    const { g, u, fish, lines } = big;
    lines.push(`\n🎉 Kéo được cá lớn: ${fish.icon} **${fish.name}** (${TIERS[fish.tier]}), giá ${formatCoins(fish.price)} ${COIN}!`);
    this.progress.tx(() => {
      this.#keep(g, u, fish, lines);
      this.#gainXp(g, u, FISH_XP[fish.tier], this.profile(g, u).level, lines);
    });
    return i.update({ content: lines.join('\n'), components: [] });
  }
  #end(id, big) {
    this.#big.delete(id);
    this.clearTimer(big.timer);
  }

  sell(g, u) {
    const { price } = this.profile(g, u);
    return this.progress.tx(() => {
      const taken = this.progress.takeItems(g, u, FISH);
      const gain = Math.round(taken.reduce((sum, { good, n }) => sum + good.price * n, 0) * price);
      if (gain) this.store.addCoins(g, u, gain);
      return { sold: taken.reduce((sum, { n }) => sum + n, 0), gain, coins: this.store.coins(g, u) };
    });
  }
}
