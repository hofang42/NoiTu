import test from 'node:test';
import assert from 'node:assert/strict';
import { PermissionFlagsBits } from 'discord.js';
import { Store } from '../src/store.js';
import { Dictionary } from '../src/dictionary.js';
import { Game } from '../src/game.js';
import { command, handleCommand, handleMessage, handleQuestion } from '../src/bot.js';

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
  const out = { reactions: [], sent: [], replies: [] };
  await handleMessage({
    id: crypto.randomUUID(),
    author: { id: user, bot }, inGuild: () => true, channelId: 'c', guildId: 'g', content,
    react: async (e) => out.reactions.push(e), channel: { send: async (m) => out.sent.push(m.content) },
    reply: async (m) => out.replies.push(m.content),
  }, deps.game);
  return out;
}

test('định nghĩa lệnh hợp lệ', () => {
  assert.deepEqual(command.toJSON().options.map((o) => o.name), ['batdau', 'dung', 'tu', 'bxh', 'themtu', 'xoatu', 'dsthem']);
});
test('chơi trọn một ván', async () => {
  const d = setup();
  assert.match(await cmd(d, 'batdau', { ngonngu: 'vi' }), /mẩy may/);
  assert.deepEqual(await say(d, 'a', 'may ruir'), { reactions: ['❌'], sent: [], replies: ['Không tìm thấy **may ruir** trong từ điển.'] });
  assert.deepEqual(await say(d, 'a', 'may rủi'), { reactions: ['✅', '❓'], sent: [], replies: [] });
  assert.deepEqual(await say(d, 'b', 'rủi ro', true), { reactions: [], sent: [], replies: [] });
  const win = await say(d, 'b', 'rủi ro');
  assert.deepEqual(win.reactions, ['✅', '❓']);
  assert.match(win.sent[0], /<@b> thắng[\s\S]*mẩy may/);
  assert.match(await cmd(d, 'bxh'), /<@a>: 1 điểm/);
  assert.match(await cmd(d, 'batdau', { ngonngu: 'en' }), /đang có ván/);
  await cmd(d, 'dung');
  assert.match(await cmd(d, 'tu'), /chưa có ván/);
});
test('ai cũng mở và dừng ván được, chỉ thêm từ mới cần quyền', async () => {
  const d = setup();
  assert.match(await cmd(d, 'batdau', { ngonngu: 'vi' }, false), /Bắt đầu/);
  assert.match(await cmd(d, 'themtu', { tu: 'may đo' }, false), /cần quyền/);
  assert.equal(d.store.isCustom('g', 'vi', 'may đo'), false);
  assert.match(await cmd(d, 'dung', {}, false), /Đã dừng/);
  assert.equal(d.store.game('c'), undefined);
});
test('thêm từ rồi nối được ngay', async () => {
  const d = setup();
  await cmd(d, 'batdau', { ngonngu: 'vi' });
  assert.deepEqual((await say(d, 'a', 'may đo')).reactions, ['❌']);
  assert.match(await cmd(d, 'themtu', { tu: 'một' }), /2 tiếng/);
  await cmd(d, 'themtu', { tu: 'May đo' });
  assert.deepEqual((await say(d, 'a', 'may đo')).reactions, ['✅', '❓']);
});
test('thả reaction lỗi vẫn báo người thắng và từ mới', async () => {
  const d = setup();
  await cmd(d, 'batdau', { ngonngu: 'vi' });
  await say(d, 'a', 'may rủi');
  const sent = [];
  await handleMessage({
    id: crypto.randomUUID(),
    author: { id: 'b', bot: false }, inGuild: () => true, channelId: 'c', content: 'rủi ro',
    react: async () => { throw new Error('Unknown Message'); }, channel: { send: async (m) => sent.push(m.content) },
  }, d.game);
  assert.match(sent[0], /Ván mới/);
});
test('thả emoji động theo kết quả, thắng dùng chung tick', async () => {
  const d = setup();
  await cmd(d, 'batdau', { ngonngu: 'vi' });
  const seen = [];
  for (const [id, content] of [['a', 'may xyz'], ['a', 'may rủi'], ['b', 'rủi ro']]) {
    await handleMessage({
      id: crypto.randomUUID(),
      author: { id, bot: false }, inGuild: () => true, channelId: 'c', content,
      react: async (e) => seen.push(e), channel: { send: async () => {} }, reply: async () => {},
    }, d.game, { ok: '1', bad: '2', unsure: '3' });
  }
  assert.deepEqual(seen, ['2', '1', '❓', '1', '❓']);
});
test('sai thì trả lời đúng lý do, theo ngôn ngữ của kênh', async () => {
  const d = setup();
  d.store.startRound('c', 'g', 'vi', 'mẩy may');
  d.store.accept(d.store.game('c'), 'may rủi', 'x');
  d.store.accept(d.store.game('c'), 'rủi may', 'a');
  assert.deepEqual((await say(d, 'b', 'may rủi')).replies,
    ['Từ này đã được sử dụng trong 50 lượt gần đây. Bạn có thể dùng lại sau **49** lượt nữa.']);
  assert.deepEqual((await say(d, 'b', 'rủi ro')).replies, ['Từ phải bắt đầu bằng **may**.']);
  assert.match((await say(d, 'a', 'may rủi')).replies[0], /chờ người khác/);
  d.store.startRound('c', 'g', 'en', 'apple');
  assert.deepEqual((await say(d, 'b', 'dog')).replies, ['The word must start with **E**.']);
  assert.match((await say(d, 'b', 'e')).replies[0], /at least 2 letters/);
  d.dict.online = async () => null;
  const unsure = await say(d, 'b', 'elephant');
  assert.deepEqual(unsure.reactions, ['⚠️']);
  assert.match(unsure.replies[0], /try again later/);
});
test('emoji động lỗi thì thả emoji thường', async () => {
  const d = setup();
  await cmd(d, 'batdau', { ngonngu: 'vi' });
  const seen = [];
  await handleMessage({
    id: crypto.randomUUID(),
    author: { id: 'a', bot: false }, inGuild: () => true, channelId: 'c', content: 'may rủi',
    react: async (e) => { seen.push(e); if (e.startsWith('<')) throw new Error('Unknown Emoji'); },
    reply: async () => {},
  }, d.game, { ok: '<a:noitu_ok:1>', bad: 'x', unsure: 'x' });
  assert.deepEqual(seen, ['<a:noitu_ok:1>', '✅', '❓']);
});

test('reaction gửi nghĩa và trích dẫn bằng một reply dưới từ đúng', async () => {
  const d = setup();
  const url = 'https://en.wiktionary.org/wiki/October#English';
  d.dict.online = async (_lang, _word, onSource) => { onSource(url); return true; };
  d.store.startRound('c', 'g', 'en', 'solo');
  await d.dict.check('g', 'en', 'october');
  d.dict.online = async () => assert.fail('Không cần tra lại khi đã lưu nguồn');
  const apiUrl = 'https://api.dictionaryapi.dev/api/v2/entries/en/october';
  d.dict.online.definitions = async (lang, word, preferred) => {
    assert.deepEqual([lang, word, preferred], ['en', 'october', url]);
    return [
      { url, definitions: ['The tenth month of the Gregorian calendar.', 'A type of ale.'] },
      { url: apiUrl, definitions: ['the tenth month of the Gregorian calendar'] },
    ];
  };
  d.dict.add('g', 'en', 'river');
  const replies = [];
  await handleMessage({
    id: 'oct', author: { id: 'a', bot: false }, inGuild: () => true, channelId: 'c', guildId: 'g', content: 'October',
    react: async () => {},
  }, d.game);
  const reaction = { emoji: { name: '❓' }, message: { id: 'oct', reply: async (payload) => replies.push(payload) } };
  const user = {};
  await handleQuestion(reaction, { ...user, bot: true }, d);
  await handleQuestion({ ...reaction, message: { id: 'other' } }, user, d);
  assert.equal(replies.length, 0);
  await Promise.all([handleQuestion(reaction, user, d), handleQuestion(reaction, user, d)]);
  await handleQuestion(reaction, user, d);
  assert.equal(replies.length, 1);
  assert.match(replies[0].content, /The tenth month/);
  assert.equal(replies[0].content.match(/tenth month/gi).length, 1);
  assert.ok(replies[0].content.includes(`[Wiktionary EN](<${url}>) · [DictionaryAPI](<${apiUrl}>)`));
  assert.match(replies[0].content, /A type of ale/);
  assert.equal(replies[0].allowedMentions.repliedUser, false);
});
test('xem và xoá từ đã thêm', async () => {
  const d = setup();
  assert.match(await cmd(d, 'dsthem', {}, false), /chưa thêm/);
  await cmd(d, 'batdau', { ngonngu: 'vi' });
  for (const tu of ['may đo', 'hoà nhã']) await cmd(d, 'themtu', { tu });
  assert.match(await cmd(d, 'dsthem', {}, false), /\(2\)\*\*\nhoà nhã, may đo$/);
  assert.match(await cmd(d, 'xoatu', { tu: 'may đo' }, false), /cần quyền/);
  assert.match(await cmd(d, 'xoatu', { tu: 'may đo', ngonngu: 'en' }), /không có trong danh sách/);
  assert.match(await cmd(d, 'xoatu', { tu: ' May  đo ' }), /Đã xoá \*\*may đo/);
  assert.match(await cmd(d, 'xoatu', { tu: 'hòa nhã' }), /Đã xoá/);
  assert.match(await cmd(d, 'xoatu', { tu: 'may rủi' }), /không có trong danh sách/);
  assert.deepEqual((await say(d, 'a', 'may đo')).reactions, ['❌']);
});
test('danh sách quá dài thì rút gọn cho vừa một tin', async () => {
  const d = setup();
  for (let i = 0; i < 500; i++) d.dict.add('g', 'vi', `từ số${i}`);
  const reply = await cmd(d, 'dsthem');
  assert.ok(reply.length <= 2000);
  const hidden = Number(reply.match(/và (\d+) từ nữa$/)[1]);
  assert.equal(reply.split('\n')[1].split(', ').length + hidden, 500);
});
test('kênh tiếng anh thả số sau tick, sai thì không thả số, đủ 10 thì báo thắng', async () => {
  const d = setup();
  d.dict.online = async () => true;
  d.dict.add('g', 'en', 'earth'); // để ván không hết từ sớm
  d.store.startRound('c', 'g', 'en', 'apple');
  assert.deepEqual((await say(d, 'a', 'eagle')).reactions, ['✅', '2️⃣', '❓']);
  assert.deepEqual((await say(d, 'b', 'dog')).reactions, ['❌']);
  for (let i = 3; i <= 8; i++) await say(d, `u${i}`, `e${'x'.repeat(i)}e`);
  const ninth = await say(d, 'y', 'eye');
  assert.deepEqual(ninth.reactions, ['✅', '9️⃣', '❓']);
  assert.match(ninth.sent[0], /\*\*E\*\*: 9\/10/);
  const win = await say(d, 'z', 'ease');
  assert.deepEqual(win.reactions, ['✅', '🔟', '❓']);
  assert.equal(win.sent.length, 1);
  assert.match(win.sent[0], /10th word ending in \*\*E\*\*\. <@z> wins![\s\S]*New round: \*\*/);
});
test('dừng ván ngay sau khi thắng thì không báo ván mới', async () => {
  const d = setup();
  await cmd(d, 'batdau', { ngonngu: 'vi' });
  await say(d, 'a', 'may rủi');
  const sent = [];
  await handleMessage({
    id: crypto.randomUUID(),
    author: { id: 'b', bot: false }, inGuild: () => true, channelId: 'c', content: 'rủi ro',
    react: async () => { d.game.stop('c'); }, channel: { send: async (m) => sent.push(m.content) },
  }, d.game);
  assert.match(sent[0], /<@b> thắng!$/);
});

// --- bầu cua
import { economyCommands, handleEconomy } from '../src/bot.js';
import { BauCua } from '../src/baucua.js';

function economy() {
  const store = new Store(':memory:');
  const clock = { t: 1_000_000 };
  const timers = [];
  const posts = [];
  const baucua = new BauCua({ store, post: async (c, m) => { posts.push(m); return 'r1'; }, edit: async () => {},
    roll: () => 4, now: () => clock.t, setTimer: (fn) => timers.push(fn), clearTimer: () => {}, sleep: async () => {} });
  return { store, baucua, clock, timers, posts };
}
function interaction(kind, extra) {
  const out = { replies: [] };
  const i = {
    inGuild: () => true, channelId: 'c', guildId: 'g', user: { id: 'a' },
    isChatInputCommand: () => kind === 'command', isButton: () => kind === 'button', isModalSubmit: () => kind === 'modal',
    reply: async (r) => { out.replies.push(r); return { resource: { message: { id: 'b1' } } }; },
    editReply: async (r) => { out.edited = r; },
    followUp: async (r) => { out.followUps = [...(out.followUps ?? []), r]; return { id: 'f1' }; },
    webhook: { editMessage: async (id, r) => { out.followEdits = [...(out.followEdits ?? []), [id, r]]; } },
    showModal: async (m) => { out.modal = m; },
    ...extra,
  };
  return { i, out };
}
const run = async (d, kind, extra) => { const { i, out } = interaction(kind, extra); await handleEconomy(i, d); return out; };

test('lệnh bầu cua hợp lệ', () => {
  assert.deepEqual(economyCommands.map((c) => c.toJSON().name), ['baucua', 'vi', 'bxhxu', 'choxu']);
});
test('mở ván, bấm nút, nhập xu, hết giờ trả thưởng', async () => {
  const d = economy();
  const { i: openI, out: open } = interaction('command', { commandName: 'baucua' });
  await handleEconomy(openI, d);
  assert.equal(open.replies[0].components.length, 2);
  assert.equal(d.store.bcRound('c').message_id, 'b1');
  assert.match((await run(d, 'command', { commandName: 'baucua' })).replies[0].content, /đang có ván/);

  const click = await run(d, 'button', { customId: 'bc:cua', message: { id: 'b1' } });
  assert.equal(click.modal.data.custom_id, 'bcbet:cua:b1');
  assert.match(click.modal.data.title, /Cua/);
  const bet = await run(d, 'modal', { customId: 'bcbet:cua:b1', fields: { getTextInputValue: () => '2k' } });
  assert.match(bet.replies[0].content, /Đã cược \*\*2\.000\*\*/);
  assert.ok(bet.replies[0].flags); // chỉ người cược thấy

  // nút của bảng cũ
  assert.match((await run(d, 'button', { customId: 'bc:cua', message: { id: 'old' } })).replies[0].content, /đã kết thúc/);
  assert.match((await run(d, 'command', { commandName: 'vi' })).replies[0].content, /8\.000/);

  d.timers[0]();
  await new Promise((r) => setImmediate(r));
  // kết quả đi qua chính lệnh /baucua, không cần quyền gửi tin trong kênh
  assert.ok(open.edited.components[0].components.every((b) => b.data.disabled));
  assert.match(open.followUps[0].embeds[0].data.description, /Đang xóc dĩa/);
  assert.equal(open.followEdits.length, 3);
  assert.ok(open.followEdits.every(([id]) => id === 'f1'));
  assert.match(open.followEdits.at(-1)[1].embeds[0].data.description, /thắng 6\.000/);
  assert.equal(d.posts.length, 0);
  // roll luôn ra con thứ 5 (cua) ×3: 2000 × 4
  assert.equal(d.store.coins('g', 'a'), 8000 + 8000);
  assert.match((await run(d, 'button', { customId: 'bc:cua', message: { id: 'b1' } })).replies[0].content, /đã kết thúc/);
  const top = (await run(d, 'command', { commandName: 'bxhxu' })).replies[0];
  assert.match(top.content, /1\. <@a>: 16\.000/);
  assert.deepEqual(top.allowedMentions, { parse: [] });
});
test('hết giờ mà timer chưa chạy thì nút không mở ô nhập', async () => {
  const d = economy();
  await run(d, 'command', { commandName: 'baucua' });
  d.clock.t += 30_000;
  const click = await run(d, 'button', { customId: 'bc:tom', message: { id: 'b1' } });
  assert.equal(click.modal, undefined);
  assert.match(click.replies[0].content, /đã kết thúc/);
});
