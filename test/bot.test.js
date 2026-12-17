import test from 'node:test';
import assert from 'node:assert/strict';
import { PermissionFlagsBits } from 'discord.js';
import { Store } from '../src/store.js';
import { Dictionary } from '../src/dictionary.js';
import { Game } from '../src/game.js';
import { command, handleCommand, handleMessage } from '../src/bot.js';

function setup() {
  const store = new Store(':memory:');
  const words = { vi: { all: ['mẩy may', 'may rủi', 'rủi ro'], starts: ['mẩy may'] }, en: { all: ['apple', 'eagle'], starts: ['apple'] } };
  const dict = new Dictionary({ words, store, online: async () => false });
  return { store, dict, game: new Game({ store, dict }) };
}
async function cmd(deps, sub, opts = {}, admin = true) {
  let reply;
  await handleCommand({
    isChatInputCommand: () => true, inGuild: () => true, commandName: 'noitu', channelId: 'c', guildId: 'g',
    memberPermissions: { has: (p) => admin && p === PermissionFlagsBits.ManageChannels },
    options: { getSubcommand: () => sub, getString: (n) => opts[n] ?? null },
    reply: async (r) => { reply = r.content ?? r; },
  }, deps);
  return reply;
}
async function say(deps, user, content, bot = false) {
  const out = { reactions: [], sent: [] };
  await handleMessage({
    author: { id: user, bot }, inGuild: () => true, channelId: 'c', content,
    react: async (e) => out.reactions.push(e), channel: { send: async (m) => out.sent.push(m.content) },
  }, deps.game);
  return out;
}

test('định nghĩa lệnh hợp lệ', () => {
  assert.deepEqual(command.toJSON().options.map((o) => o.name), ['batdau', 'dung', 'tu', 'bxh', 'themtu']);
});
test('chơi trọn một ván', async () => {
  const d = setup();
  assert.match(await cmd(d, 'batdau', { ngonngu: 'vi' }), /mẩy may/);
  assert.deepEqual(await say(d, 'a', 'may ruir'), { reactions: ['❌'], sent: [] });
  assert.deepEqual(await say(d, 'a', 'may rủi'), { reactions: ['✅'], sent: [] });
  assert.deepEqual(await say(d, 'b', 'rủi ro', true), { reactions: [], sent: [] });
  const win = await say(d, 'b', 'rủi ro');
  assert.deepEqual(win.reactions, ['✅']);
  assert.match(win.sent[0], /<@b> thắng[\s\S]*mẩy may/);
  assert.match(await cmd(d, 'bxh'), /<@a>: 1 điểm/);
  assert.match(await cmd(d, 'batdau', { ngonngu: 'en' }), /đang có ván/);
  await cmd(d, 'dung');
  assert.match(await cmd(d, 'tu'), /chưa có ván/);
});
test('lệnh quản lý cần quyền', async () => {
  const d = setup();
  assert.match(await cmd(d, 'batdau', { ngonngu: 'vi' }, false), /cần quyền/);
  assert.equal(d.store.game('c'), undefined);
});
test('thêm từ rồi nối được ngay', async () => {
  const d = setup();
  await cmd(d, 'batdau', { ngonngu: 'vi' });
  assert.deepEqual((await say(d, 'a', 'may đo')).reactions, ['❌']);
  assert.match(await cmd(d, 'themtu', { tu: 'một' }), /2 tiếng/);
  await cmd(d, 'themtu', { tu: 'May đo' });
  assert.deepEqual((await say(d, 'a', 'may đo')).reactions, ['✅']);
});
test('thả reaction lỗi vẫn báo người thắng và từ mới', async () => {
  const d = setup();
  await cmd(d, 'batdau', { ngonngu: 'vi' });
  await say(d, 'a', 'may rủi');
  const sent = [];
  await handleMessage({
    author: { id: 'b', bot: false }, inGuild: () => true, channelId: 'c', content: 'rủi ro',
    react: async () => { throw new Error('Unknown Message'); }, channel: { send: async (m) => sent.push(m.content) },
  }, d.game);
  assert.match(sent[0], /Ván mới/);
});
