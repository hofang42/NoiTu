/** Bot giả lập cho test: không cần Discord, thời gian và may rủi điều khiển được. */
import { PermissionFlagsBits } from 'discord.js';
import assert from 'node:assert/strict';
import { Store } from '../src/store.js';
import { Dictionary } from '../src/dictionary.js';
import { Game } from '../src/game.js';
import { handleChat, handleGames } from '../src/bot.js';
import { Fishing } from '../src/fishing.js';
import { AutoHunt } from '../src/auto.js';
import { Hunting } from '../src/hunting.js';
import { Progress } from '../src/progress.js';
import { VuaTiengViet } from '../src/vtv.js';
import { Trivia } from '../src/trivia.js';
import { Auction } from '../src/auction.js';
import { Balloon } from '../src/balloon.js';
import { Pot } from '../src/pot.js';
import { Race } from '../src/race.js';
import { Wordle } from '../src/wordle.js';
import { Wild } from '../src/wild.js';
import { Werewolf } from '../src/werewolf.js';

export function setup() {
  const store = new Store(':memory:');
  const words = { vi: { all: ['mẩy may', 'may rủi', 'rủi ro', 'học sinh', 'sinh học'], starts: ['học sinh'] }, en: { all: ['apple', 'eagle'], starts: ['apple'] } };
  const dict = new Dictionary({ words, store, online: async () => false });
  const clock = { t: Date.UTC(2026, 11, 25, 3) };
  const posts = [];
  const edits = [];
  const timers = [];
  /** `dice.queue` là các số ngẫu nhiên sắp ra, hết thì luôn ra `dice.value`. */
  const dice = { value: 0, queue: [], next() { return this.queue.length ? this.queue.shift() : this.value; } };
  const io = {
    store, dict, progress: new Progress(store), now: () => clock.t, random: () => dice.next(),
    post: async (c, m) => { posts.push(m); return `m${posts.length}`; }, edit: async (c, id, m) => { edits.push([id, m]); },
    setTimer: (fn) => { timers.push(fn); return timers.length - 1; }, clearTimer: (i) => { if (i !== undefined) timers[i] = null; },
  };
  Object.assign(io, { pot: new Pot(io), roll: (n) => Math.floor(dice.next() * n), sleep: async () => {} });
  const opened = [];
  const table = () => { const opened = []; return { open: async (c) => !opened.includes(c) && !!opened.push(c) }; };
  io.hunting = new Hunting(io);
  io.auto = new AutoHunt(io);
  return { ...io, dice, fishing: new Fishing(io), clock, posts, edits, timers, opened, game: new Game({ store, dict }), vtv: new VuaTiengViet(io), wild: new Wild(io), trivia: new Trivia(io), wordle: new Wordle(io),
    race: new Race(io), auction: new Auction(io), balloon: new Balloon(io),
    werewolf: new Werewolf(io), baucua: { open: async (c) => !opened.includes(c) && !!opened.push(c) }, taixiu: table() };
}
export async function say(d, user, content, { admin = false, mentions = [] } = {}) {
  const out = { reactions: [], replies: [] };
  await handleChat({
    id: crypto.randomUUID(), author: { id: user, bot: false, username: user }, inGuild: () => true, channelId: 'c', guildId: 'g', content,
    member: { displayName: user, permissions: { has: (p) => admin && [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageGuild].includes(p) } },
    mentions: { users: new Map(mentions.map((id) => [id, { id, bot: false }])) },
    react: async (e) => out.reactions.push(e), channel: { send: async () => {} },
    reply: async (m) => {
      const text = m.content ?? m.embeds?.[0].data.description ?? words(m);
      assert.deepEqual(m.allowedMentions.parse, []);
      assert.ok(text.length > 0 && text.length <= 2000, `tin dài ${text.length} ký tự`);
      out.replies.push(text);
      out.last = m;
      return { edit: async (e) => { out.edited = e; } };
    },
  }, d);
  return out;
}
/** Chữ trong tin kiểu mới (Components V2). */
export const words = (m) => {
  const read = (c) => [c.content, ...(c.components ?? []).flatMap(read)].filter(Boolean);
  return m.components.flatMap((c) => read(c.toJSON())).join('\n');
};
export async function press(d, user, customId, values) {
  const out = {};
  await handleGames({
    customId, values, inGuild: () => true, isButton: () => !values, isRepliable: () => true, isStringSelectMenu: () => !!values,
    channelId: 'c', guildId: 'g', user: { id: user, username: user }, member: { displayName: user },
    reply: async (m) => { if (m.flags & 64) out.whisper = m; else { assert.match(customId, /^run:/); out.said = m; } }, update: async (m) => { out.update = m; }, deferUpdate: async () => {}, editReply: async (m) => { out.edited = m; },
  }, d);
  return out;
}
export const ids = (msg) => {
  const read = (c) => (c.components ? c.components.flatMap(read) : c.custom_id ? [c.custom_id] : []);
  return msg.components.flatMap((r) => read(r.toJSON()));
};

// --- Ma Sói
/** Mở ván `n` người. random = 0 xáo bài cố định nên vai đọc từ câu trả lời riêng của từng người. */
export async function wolves(n, random = () => 0) {
  const d = setup();
  d.werewolf.random = random;
  await say(d, 'p0', 'hbmasoi');
  const [join, , start] = ids(d.posts[0]);
  for (let i = 1; i < n; i++) await press(d, `p${i}`, join);
  d.start = start;
  return d;
}
export const board = (d) => d.posts.at(-1);
export const roleNames = { 'Ma Sói': 'soi', 'Tiên Tri': 'tientri', 'Bảo Vệ': 'baove', 'Phù Thủy': 'phuthuy', 'Thợ Săn': 'thosan', 'Dân Làng': 'dan' };
export async function readRoles(d, n) {
  const roles = {};
  for (let i = 0; i < n; i++) {
    const { whisper } = await press(d, `p${i}`, ids(board(d))[0]);
    roles[`p${i}`] = roleNames[/Bạn là \*\*\S+ (.+?)\*\*/.exec(whisper.content)[1]];
  }
  return roles;
}
export const who = (roles, role) => Object.keys(roles).filter((p) => roles[p] === role);
export async function act(d, user, value) {
  const { whisper } = await press(d, user, ids(board(d))[0]);
  return press(d, user, ids(whisper)[0], [value]);
}
export const text = (msg) => msg.embeds[0].data.description;
