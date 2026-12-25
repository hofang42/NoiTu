/** Bot giả lập cho test: không cần Discord, thời gian và may rủi điều khiển được. */
import { PermissionFlagsBits } from 'discord.js';
import assert from 'node:assert/strict';
import { Store } from '../src/store.js';
import { Dictionary } from '../src/dictionary.js';
import { Game } from '../src/game.js';
import { handleChat, handleGames } from '../src/bot.js';
import { VuaTiengViet } from '../src/vtv.js';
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
  const io = {
    store, dict, now: () => clock.t, random: () => 0,
    post: async (c, m) => { posts.push(m); return `m${posts.length}`; }, edit: async (c, id, m) => { edits.push([id, m]); },
    setTimer: (fn) => { timers.push(fn); return timers.length - 1; }, clearTimer: (i) => { if (i !== undefined) timers[i] = null; },
  };
  const opened = [];
  return { ...io, clock, posts, edits, timers, opened, game: new Game({ store, dict }), vtv: new VuaTiengViet(io), wild: new Wild(io),
    werewolf: new Werewolf(io), baucua: { open: async (c) => !opened.includes(c) && !!opened.push(c) } };
}
export async function say(d, user, content, { admin = false, mentions = [] } = {}) {
  const out = { reactions: [], replies: [] };
  await handleChat({
    id: crypto.randomUUID(), author: { id: user, bot: false, username: user }, inGuild: () => true, channelId: 'c', guildId: 'g', content,
    member: { displayName: user, permissions: { has: (p) => admin && p === PermissionFlagsBits.ManageChannels } },
    mentions: { users: new Map(mentions.map((id) => [id, { id, bot: false }])) },
    react: async (e) => out.reactions.push(e), channel: { send: async () => {} },
    reply: async (m) => { assert.deepEqual(m.allowedMentions.parse, []); out.replies.push(m.content ?? m.embeds[0].data.description); },
  }, d);
  return out;
}
export async function press(d, user, customId, values) {
  const out = {};
  await handleGames({
    customId, values, inGuild: () => true, isButton: () => !values, isStringSelectMenu: () => !!values,
    channelId: 'c', guildId: 'g', user: { id: user, username: user }, member: { displayName: user },
    reply: async (m) => { assert.ok(m.flags); out.whisper = m; }, update: async (m) => { out.update = m; }, deferUpdate: async () => {},
  }, d);
  return out;
}
export const ids = (msg) => msg.components.flatMap((r) => r.toJSON().components.map((c) => c.custom_id));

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
export const roleNames = { 'Ma Sói': 'soi', 'Tiên Tri': 'tientri', 'Bảo Vệ': 'baove', 'Phù Thủy': 'phuthuy', 'Dân Làng': 'dan' };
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
