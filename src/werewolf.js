import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, StringSelectMenuBuilder } from 'discord.js';
import { COIN, WOLF_COINS, formatCoins } from './economy.js';

export const WOLF_PREFIX = 'ms:';
export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 15;
export const LOBBY_MS = 5 * 60_000;
export const NIGHT_MS = 45_000;
export const WITCH_MS = 30_000;
export const DAY_MS = 120_000;

export const ROLES = {
  soi: { name: 'Ma Sói', icon: '🐺', about: 'Mỗi đêm cùng bầy sói chọn một người để cắn.' },
  tientri: { name: 'Tiên Tri', icon: '🔮', about: 'Mỗi đêm soi một người xem có phải sói không.' },
  baove: { name: 'Bảo Vệ', icon: '🛡️', about: 'Mỗi đêm bảo vệ một người khỏi sói, không chọn cùng một người hai đêm liền.' },
  phuthuy: { name: 'Phù Thủy', icon: '🧪', about: 'Có một bình cứu và một bình độc, mỗi bình dùng một lần, mỗi đêm dùng tối đa một bình.' },
  dan: { name: 'Dân Làng', icon: '👨‍🌾', about: 'Không có năng lực ban đêm. Ban ngày thảo luận và bỏ phiếu tìm sói.' },
};

/** Bộ vai theo số người: 5 người 1 sói, từ 6 có Phù Thủy và 2 sói, từ 9 có 3 sói, từ 12 có 4 sói. */
export function deck(n) {
  const wolves = n < 6 ? 1 : n < 9 ? 2 : n < 12 ? 3 : 4;
  const roles = [...Array(wolves).fill('soi'), 'tientri', 'baove'];
  if (n >= 6) roles.push('phuthuy');
  while (roles.length < n) roles.push('dan');
  return roles;
}

function shuffle(list, random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Các lựa chọn nhiều phiếu nhất. */
function leaders(picks) {
  const count = new Map();
  for (const p of picks) count.set(p, (count.get(p) ?? 0) + 1);
  const max = Math.max(0, ...count.values());
  return [...count].filter(([, n]) => n === max).map(([p]) => p);
}

const tag = (id) => `<@${id}>`;
const label = (role) => `${ROLES[role].icon} ${ROLES[role].name}`;
const silent = { allowedMentions: { parse: [] } };
const isWolf = (p) => p.role === 'soi';

/**
 * Ma Sói, mỗi kênh một ván, giữ trong bộ nhớ (bot khởi động lại thì ván mất).
 * Vai và hành động đêm hiện riêng cho từng người qua nút bấm, không cần tin nhắn riêng.
 */
export class Werewolf {
  #games = new Map();

  constructor({ store, post, edit, random = Math.random, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { store, post, edit, random, setTimer, clearTimer });
  }

  active(channelId) { return this.#games.has(channelId); }
  host(channelId) { return this.#games.get(channelId)?.host; }

  /** false nếu kênh đang có ván. `host` là { id, name }. */
  async open(channelId, guildId, host) {
    if (this.active(channelId)) return false;
    const g = {
      id: crypto.randomUUID().slice(0, 8), channelId, guildId, host: host.id, night: 0,
      players: [{ ...host, alive: true }], heal: true, poison: true, guarded: null,
    };
    this.#games.set(channelId, g);
    await this.#phase(g, 'lobby', () => this.#lobby(g), LOBBY_MS,
      () => this.#finish(g, '⌛ Phòng Ma Sói đã đóng vì chờ quá lâu.'));
    return true;
  }

  async stop(channelId) {
    const g = this.#games.get(channelId);
    if (!g) return false;
    await this.#finish(g, '🛑 Ván Ma Sói đã bị dừng.');
    return true;
  }

  // --- Chuyển pha. `g.key` xác định pha hiện tại, nút của pha cũ không khớp key nên vô hiệu.
  async #phase(g, name, board, ms, onTimeout) {
    g.phase = name;
    g.key = `${name}${g.night}`;
    const { key } = g;
    let messageId;
    try {
      messageId = await this.post(g.channelId, board());
    } catch (e) {
      if (this.#is(g, key)) this.#drop(g);
      throw e;
    }
    // Mọi người đã chọn xong hoặc ván bị dừng ngay trong lúc gửi tin.
    if (!this.#is(g, key)) return this.#lock(g, messageId);
    g.messageId = messageId;
    g.timer = this.setTimer(() => {
      if (this.#is(g, key)) return onTimeout().catch((e) => this.#crash(g, e));
    }, ms);
  }
  #is(g, key) { return this.#games.get(g.channelId) === g && g.key === key; }
  #drop(g) {
    this.clearTimer(g.timer);
    g.key = null;
    if (this.#games.get(g.channelId) === g) this.#games.delete(g.channelId);
  }
  #crash(g, e) {
    console.error('Lỗi ván Ma Sói:', e);
    this.#drop(g);
  }
  /** Đóng pha hiện tại: tắt hẹn giờ và gỡ nút khỏi tin của pha đó. */
  #close(g) {
    this.clearTimer(g.timer);
    g.key = null;
    this.#lock(g, g.messageId);
    g.messageId = null;
  }
  #lock(g, messageId) {
    if (!messageId) return;
    this.edit(g.channelId, messageId, { components: [] }).catch((e) => console.error('Không khoá được tin Ma Sói:', e.message));
  }

  #alive(g) { return g.players.filter((p) => p.alive); }
  #player(g, id) { return g.players.find((p) => p.id === id); }
  #holder(g, role) { return g.players.find((p) => p.alive && p.role === role); }

  // --- Tin công khai
  #embed(title, text, color) { return new EmbedBuilder().setTitle(title).setDescription(text).setColor(color); }
  #button(g, action, text, style = ButtonStyle.Secondary) {
    return new ButtonBuilder().setCustomId(`${WOLF_PREFIX}${g.id}:${g.key}:${action}`).setLabel(text).setStyle(style);
  }
  #menu(g, action, placeholder, options) {
    return [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId(`${WOLF_PREFIX}${g.id}:${g.key}:${action}`).setPlaceholder(placeholder).addOptions(options))];
  }
  #people(list) { return list.map((p) => ({ label: p.name.slice(0, 100) || p.id, value: p.id })); }

  #lobby(g) {
    return {
      embeds: [this.#embed('🐺 Ma Sói', [
        `Cần ${MIN_PLAYERS} đến ${MAX_PLAYERS} người. ${tag(g.host)} bấm **Bắt đầu** khi đủ.`,
        `Phe thắng được **${formatCoins(WOLF_COINS)}** ${COIN} mỗi người.`,
        `\n**Đã vào (${g.players.length})**\n${g.players.map((p) => tag(p.id)).join('\n')}`,
      ].join('\n'), 0x8e44ad)],
      components: [new ActionRowBuilder().addComponents(
        this.#button(g, 'join', 'Tham gia', ButtonStyle.Success), this.#button(g, 'leave', 'Rời phòng'),
        this.#button(g, 'start', 'Bắt đầu', ButtonStyle.Primary))],
      ...silent,
    };
  }

  #dayBoard(g) {
    const votes = [...g.votes].map(([from, to]) => `${tag(from)} → ${to === 'skip' ? 'bỏ qua' : tag(to)}`);
    const alive = this.#alive(g);
    return {
      embeds: [this.#embed(`☀️ Ngày ${g.night}`, [
        g.news,
        `\n**Còn sống (${alive.length})**: ${alive.map((p) => tag(p.id)).join(', ')}`,
        `Thảo luận rồi chọn người bị treo cổ. Hết ${DAY_MS / 1000} giây hoặc đủ phiếu thì chốt, hoà phiếu thì không ai bị treo.`,
        votes.length ? `\n**Phiếu (${votes.length}/${alive.length})**\n${votes.join('\n')}` : '',
      ].join('\n'), 0xf1c40f)],
      components: this.#menu(g, 'vote', 'Bỏ phiếu treo cổ', [...this.#people(alive), { label: 'Bỏ qua, không treo ai', value: 'skip' }]),
      ...silent,
    };
  }

  // --- Diễn biến
  async #begin(g) {
    this.#close(g);
    const roles = shuffle(deck(g.players.length), this.random);
    g.players.forEach((p, i) => { p.role = roles[i]; });
    const counts = Object.keys(ROLES).map((r) => [r, roles.filter((x) => x === r).length]).filter(([, n]) => n);
    g.intro = `Các vai trong ván: ${counts.map(([r, n]) => `${label(r)} ×${n}`).join(', ')}.\n`;
    await this.#nightfall(g);
  }

  #nightfall(g) {
    g.night++;
    g.busy = false;
    g.kills = new Map();
    g.seen = null;
    g.shield = null;
    g.victim = null;
    const intro = g.intro ?? '';
    g.intro = null;
    return this.#phase(g, 'night', () => ({
      // Đêm đầu gọi tên mọi người để ai cũng biết mà xem vai.
      content: g.night === 1 ? g.players.map((p) => tag(p.id)).join(' ') : undefined,
      embeds: [this.#embed(`🌙 Đêm ${g.night}`, `${intro}Cả làng đi ngủ. Bấm nút để xem vai và hành động, chỉ mình bạn thấy.\nTrời sáng sau tối đa ${NIGHT_MS / 1000} giây.`, 0x2c3e50)],
      components: [new ActionRowBuilder().addComponents(this.#button(g, 'act', 'Xem vai và hành động', ButtonStyle.Primary))],
      allowedMentions: { parse: [], users: g.night === 1 ? g.players.map((p) => p.id) : [] },
    }), NIGHT_MS, () => this.#endNight(g));
  }

  #nightReady(g) {
    return this.#alive(g).filter(isWolf).every((p) => g.kills.has(p.id))
      && (!this.#holder(g, 'tientri') || g.seen) && (!this.#holder(g, 'baove') || g.shield);
  }

  async #endNight(g) {
    this.#close(g);
    const top = leaders(g.kills.values());
    g.victim = top.length ? top[Math.floor(this.random() * top.length)] : null;
    g.guarded = g.shield;
    if (this.#holder(g, 'phuthuy') && (g.heal || g.poison)) {
      return this.#phase(g, 'witch', () => ({
        embeds: [this.#embed('🧪 Phù Thủy thức dậy', `Phù Thủy bấm nút để dùng bình. Còn tối đa ${WITCH_MS / 1000} giây.`, 0x16a085)],
        components: [new ActionRowBuilder().addComponents(this.#button(g, 'act', 'Hành động', ButtonStyle.Primary))],
        ...silent,
      }), WITCH_MS, () => this.#dawn(g, 'skip'));
    }
    return this.#dawn(g, 'skip');
  }

  async #dawn(g, choice) {
    if (g.key) this.#close(g);
    const dead = new Set();
    if (g.victim && g.victim !== g.shield && choice !== 'heal') dead.add(g.victim);
    if (choice === 'heal') g.heal = false;
    else if (choice !== 'skip') {
      g.poison = false;
      dead.add(choice);
    }
    for (const id of dead) this.#player(g, id).alive = false;
    g.news = dead.size
      ? [...dead].map((id) => `💀 ${tag(id)} đã chết trong đêm. Vai: **${label(this.#player(g, id).role)}**.`).join('\n')
      : '🌤️ Đêm qua không ai chết.';
    if (await this.#won(g, g.news)) return;
    if (this.#games.get(g.channelId) !== g) return;
    g.votes = new Map();
    await this.#phase(g, 'day', () => this.#dayBoard(g), DAY_MS, () => this.#endDay(g));
  }

  async #endDay(g) {
    this.#close(g);
    // Mọi người đã bỏ đi: đóng ván thay vì lặp đêm ngày mãi.
    if (!g.busy) return this.#finish(g, '💤 Cả đêm lẫn ngày không ai thao tác, ván Ma Sói đã đóng.');
    const top = leaders(g.votes.values());
    let news = '🤷 Không ai bị treo cổ hôm nay.';
    if (top.length === 1 && top[0] !== 'skip') {
      const p = this.#player(g, top[0]);
      p.alive = false;
      news = `⚖️ Dân làng treo cổ ${tag(p.id)}. Vai: **${label(p.role)}**.`;
    }
    if (await this.#won(g, news)) return;
    if (this.#games.get(g.channelId) !== g) return;
    g.intro = `${news}\n\n`;
    await this.#nightfall(g);
  }

  async #won(g, news) {
    const alive = this.#alive(g);
    const wolves = alive.filter(isWolf).length;
    if (wolves && wolves < alive.length - wolves) return false;
    // Cả làng cùng chết trong một đêm thì không phe nào thắng.
    if (!alive.length) {
      await this.#finish(g, `${news}\n\nKhông còn ai sống sót, ván này hoà.`);
      return true;
    }
    const winners = g.players.filter((p) => isWolf(p) === !!wolves);
    this.#drop(g);
    for (const p of winners) this.store.addCoins(g.guildId, p.id, WOLF_COINS);
    await this.#finish(g, `${news}\n\n${wolves ? '🐺 **Phe Sói thắng!**' : '🎉 **Dân làng thắng!**'} Mỗi người phe thắng nhận **${formatCoins(WOLF_COINS)}** ${COIN}.`);
    return true;
  }

  async #finish(g, text) {
    if (g.key) this.#close(g);
    this.#drop(g);
    const roles = g.players[0]?.role ? `\n\n**Vai của mọi người**\n${g.players.map((p) => `${tag(p.id)}: ${label(p.role)}${p.alive ? '' : ' 💀'}`).join('\n')}` : '';
    await this.post(g.channelId, { embeds: [this.#embed('🐺 Ma Sói', text + roles, 0x8e44ad)], ...silent });
  }

  // --- Nút bấm và menu
  async handle(i) {
    const [gameId, key, action] = i.customId.slice(WOLF_PREFIX.length).split(':');
    const g = this.#games.get(i.channelId);
    const whisper = (content, components = []) => i.reply({ content, components, flags: MessageFlags.Ephemeral, ...silent });
    if (!g || g.id !== gameId || g.key !== key) return whisper('Lượt này đã kết thúc.');
    const me = this.#player(g, i.user.id);
    if (g.phase === 'lobby') return this.#inLobby(g, i, action, me, whisper);
    if (!me) return whisper('Bạn không ở trong ván này.');
    if (!me.alive) return whisper(`Bạn đã chết. Vai của bạn là **${label(me.role)}**.`);
    g.busy = true;
    if (action === 'vote') return this.#vote(g, i, me, whisper);
    if (action === 'act') return this.#menuFor(g, me, whisper);
    return this.#act(g, i, me, action, whisper);
  }

  async #inLobby(g, i, action, me, whisper) {
    if (action === 'join') {
      if (me) return whisper('Bạn đã ở trong phòng rồi.');
      if (g.players.length >= MAX_PLAYERS) return whisper('Phòng đã đầy.');
      g.players.push({ id: i.user.id, name: i.member?.displayName ?? i.user.username ?? i.user.id, alive: true });
      return i.update(this.#lobby(g));
    }
    if (!me) return whisper('Bạn chưa vào phòng.');
    if (action === 'leave') {
      g.players = g.players.filter((p) => p !== me);
      if (!g.players.length) {
        await Promise.all([i.deferUpdate(), this.#finish(g, 'Phòng đã đóng vì không còn ai.')]);
        return;
      }
      if (g.host === me.id) g.host = g.players[0].id;
      return i.update(this.#lobby(g));
    }
    if (g.host !== me.id) return whisper(`Chỉ ${tag(g.host)} được bắt đầu ván.`);
    if (g.players.length < MIN_PLAYERS) return whisper(`Cần ít nhất ${MIN_PLAYERS} người, đang có ${g.players.length}.`);
    // Khoá phòng trước khi chờ Discord, để không ai vào thêm hay bấm Bắt đầu lần nữa.
    const begun = this.#begin(g);
    await Promise.all([i.deferUpdate(), begun.catch((e) => this.#crash(g, e))]);
  }

  #targets(g, me) {
    if (me.role === 'soi') return this.#alive(g).filter((p) => !isWolf(p));
    if (me.role === 'tientri') return this.#alive(g).filter((p) => p !== me);
    return this.#alive(g).filter((p) => p.id !== g.guarded); // bảo vệ
  }

  #menuFor(g, me, whisper) {
    const intro = `Bạn là **${label(me.role)}**. ${ROLES[me.role].about}`;
    if (g.phase === 'witch') {
      if (me.role !== 'phuthuy') return whisper(`${intro}\nĐang là lượt của Phù Thủy.`);
      const options = [{ label: 'Không dùng bình', value: 'skip' }];
      if (g.heal && g.victim) options.push({ label: `Cứu ${this.#player(g, g.victim).name}`.slice(0, 100), value: 'heal' });
      if (g.poison) options.push(...this.#alive(g).filter((p) => p !== me).map((p) => ({ label: `Đầu độc ${p.name}`.slice(0, 100), value: p.id })));
      return whisper(`${intro}\n${g.heal ? (g.victim ? `Đêm nay sói cắn ${tag(g.victim)}.` : 'Đêm nay sói không cắn ai.') : 'Bạn đã hết bình cứu nên không biết ai bị cắn.'}`,
        this.#menu(g, 'witch', 'Chọn cách dùng bình', options));
    }
    if (me.role === 'dan') return whisper(`${intro}\nNgủ ngon nhé.`);
    if (me.role === 'phuthuy') return whisper(`${intro}\nBạn sẽ được gọi sau khi sói chọn xong.`);
    if (me.role === 'tientri' && g.seen) return whisper(`${intro}\nĐêm nay bạn đã soi rồi.`);
    let extra = '';
    if (me.role === 'soi') {
      const pack = this.#alive(g).filter((p) => isWolf(p) && p !== me);
      if (pack.length) extra = `\nĐồng bọn: ${pack.map((p) => tag(p.id) + (g.kills.has(p.id) ? ` (chọn ${tag(g.kills.get(p.id))})` : '')).join(', ')}.`;
    }
    const ask = { soi: 'Chọn người để cắn', tientri: 'Chọn người để soi', baove: 'Chọn người để bảo vệ' }[me.role];
    return whisper(intro + extra, this.#menu(g, me.role, ask, this.#people(this.#targets(g, me))));
  }

  async #act(g, i, me, action, whisper) {
    const choice = i.values?.[0];
    const done = (content) => i.update({ content, components: [], ...silent });
    if (action === 'witch') {
      if (me.role !== 'phuthuy' || g.phase !== 'witch') return whisper('Không phải lượt của bạn.');
      const target = this.#player(g, choice);
      const valid = choice === 'skip' || (choice === 'heal' && g.heal && g.victim) || (g.poison && target?.alive && target !== me);
      if (!valid) return whisper('Lựa chọn này không còn dùng được.');
      this.#close(g); // chỉ nhận một lựa chọn
      const text = choice === 'skip' ? 'Bạn không dùng bình nào.' : choice === 'heal' ? 'Bạn đã dùng bình cứu.' : `Bạn đã đầu độc ${tag(choice)}.`;
      await Promise.all([done(text), this.#dawn(g, choice).catch((e) => this.#crash(g, e))]);
      return;
    }
    if (g.phase !== 'night' || me.role !== action) return whisper('Không phải lượt của bạn.');
    const target = this.#targets(g, me).find((p) => p.id === choice);
    if (!target) return whisper('Không chọn được người này.');
    let text;
    if (action === 'soi') {
      g.kills.set(me.id, choice);
      text = `Bạn chọn cắn ${tag(choice)}. Sói chọn khác nhau thì lấy theo số đông.`;
    } else if (action === 'tientri') {
      if (g.seen) return whisper('Đêm nay bạn đã soi rồi.');
      g.seen = choice;
      text = `🔮 ${tag(choice)} ${isWolf(target) ? '**là Ma Sói**' : '**không phải Ma Sói**'}.`;
    } else {
      g.shield = choice;
      text = `Bạn bảo vệ ${tag(choice)} đêm nay.`;
    }
    const next = this.#nightReady(g) ? this.#endNight(g).catch((e) => this.#crash(g, e)) : null;
    await Promise.all([done(text), next]);
  }

  async #vote(g, i, me, whisper) {
    const choice = i.values?.[0];
    if (choice !== 'skip' && !this.#player(g, choice)?.alive) return whisper('Không bỏ phiếu cho người này được.');
    g.votes.set(me.id, choice);
    const board = this.#dayBoard(g);
    if (g.votes.size < this.#alive(g).length) return i.update(board);
    // Hiện đủ phiếu nhưng gỡ menu, rồi mới chốt.
    const next = this.#endDay(g).catch((e) => this.#crash(g, e));
    await Promise.all([i.update({ ...board, components: [] }), next]);
  }
}
