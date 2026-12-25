import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { economyCommands, handleEconomy } from '../src/bot.js';
import { BauCua } from '../src/baucua.js';
import { START_COINS, TOTAL_ODDS, TX_ROUND_MS } from '../src/economy.js';
import { DICE_FALLBACK, loadDice } from '../src/emoji.js';
import { EN_T } from '../src/lang.js';
import { Store } from '../src/store.js';
import { TaiXiu } from '../src/taixiu.js';
import { say, setup as bot } from './hb-helpers.js';

function setup(dice = [1, 4, 1]) {
  const d = { store: new Store(':memory:'), clock: { t: 1_000_000 }, timers: [], posts: [], edits: [] };
  let rolls = 0;
  d.io = {
    store: d.store, now: () => d.clock.t, sleep: async () => {}, clearTimer: () => {},
    post: async (c, m) => { d.posts.push(m); return `m${d.posts.length}`; }, edit: async (c, id, m) => { d.edits.push(m); },
    roll: () => dice[rolls++ % 3] - 1, setTimer: (fn, ms) => d.timers.push({ fn, ms }),
  };
  d.taixiu = new TaiXiu(d.io);
  d.baucua = new BauCua({ ...d.io, roll: () => 0 });
  d.bet = (user, animal, text) => d.taixiu.bet({ channelId: 'c', messageId: 'm1', userId: user, animal, text });
  return d;
}
const ROLLS = [1, 2, 3, 4, 5, 6].flatMap((a) => [1, 2, 3, 4, 5, 6].flatMap((b) => [1, 2, 3, 4, 5, 6].map((c) => [a, b, c])));
const PICKS = ['tai', 'xiu', 'chan', 'le', ...Object.keys(TOTAL_ODDS)];

test('tài xỉu: không cửa nào có lãi về lâu dài, bốn cửa chính hoà vốn', () => {
  const { taixiu } = setup();
  for (const pick of PICKS) {
    const back = ROLLS.reduce((sum, dice) => sum + taixiu.prize({ animal: pick, amount: 100 }, dice), 0) / ROLLS.length / 100;
    if (Number(pick)) assert.ok(back > 0.8 && back < 1, `${pick}: ${back}`);
    else assert.equal(back, 1, pick);
  }
});
test('tài xỉu: xúc xắc thật ra đủ mặt 1 đến 6', () => {
  const real = new TaiXiu({ store: new Store(':memory:') });
  assert.deepEqual([...new Set(Array.from({ length: 1000 }, () => real.throwOne()))].sort(), [1, 2, 3, 4, 5, 6]);
});
test('tài xỉu: trọn một ván, trả thưởng một lần', async () => {
  const d = setup();
  await d.taixiu.open('c', 'g');
  assert.equal(d.timers[0].ms, TX_ROUND_MS);
  assert.equal(await d.taixiu.open('c', 'g'), false);
  for (const [user, pick] of [['a', 'xiu'], ['a', '6'], ['b', 'tai'], ['b', 'le']]) assert.equal(d.bet(user, pick, '1k').total, 1000);
  for (const bad of ['2', '19', 'cua', 'constructor', '']) assert.equal(d.bet('a', bad, '1k').error, 'closed');
  await d.taixiu.settle('c');
  assert.equal(d.store.coins('g', 'a'), START_COINS + 1000 + 18_000);
  assert.equal(d.store.coins('g', 'b'), START_COINS - 2000);
  assert.equal(await d.taixiu.settle('c'), null);
  assert.ok(d.edits[0].components.every((r) => r.components.every((b) => b.data.disabled)));
  assert.equal(d.posts[1].content, '🎲 🎲 🎲');
  assert.match(d.posts[1].embeds[0].data.description, /Tài xỉu: đang lắc/);
  assert.equal(d.edits.at(-1).content, '1️⃣ 4️⃣ 1️⃣');
  const text = d.edits.at(-1).embeds[0].data.description;
  assert.match(text, /^1 \+ 4 \+ 1 = \*\*6\*\* · \*\*Xỉu\*\* · \*\*Chẵn\*\*\n/);
  assert.match(text, /<@a> đã cược \*\*Số 6: 1\.000\*\* 🪙 và \*\*thắng 18\.000/);
  assert.match(text, /<@b> đã cược \*\*Tài: 1\.000\*\* 🪙 và \*\*thua 1\.000/);
});
test('tài xỉu và bầu cua mở cùng kênh không lẫn cược', async () => {
  const d = setup();
  await d.taixiu.open('c', 'g');
  assert.equal(await d.baucua.open('c', 'g'), true);
  d.bet('a', 'xiu', '1k');
  await d.baucua.settle('c');
  assert.equal(d.store.coins('g', 'a'), START_COINS - 1000);
  assert.equal(d.store.bcRounds('tx').length, 1);
  const again = new TaiXiu(d.io); // bot khởi động lại giữa ván
  again.resume();
  d.timers.at(-1).fn();
  await new Promise((r) => setImmediate(r));
  assert.equal(d.store.coins('g', 'a'), START_COINS + 1000);
});
test('tài xỉu: đông người cược thì tổng kết vẫn vừa một tin', async () => {
  const d = setup();
  await d.taixiu.open('c', 'g');
  for (let i = 0; i < 40; i++) for (const p of PICKS.slice(0, 5)) d.bet(`10000000000000000${i}`, p, '100');
  d.bet('cuoi', '6', '100');
  await d.taixiu.settle('c');
  const text = d.edits.at(-1).embeds[0].data.description;
  assert.match(text, /<@cuoi>.*thắng/); // cược cuối cùng nhưng thắng
  assert.ok(text.length <= 4096, `${text.length}`);
  const [, more] = /… và (\d+) cược nữa$/.exec(text);
  assert.equal((text.match(/đã cược/g).length) + Number(more), 201);
});
test('tài xỉu: lệnh /, nút và ô nhập xu', async () => {
  const d = setup();
  const run = async (kind, extra) => {
    const out = {};
    await handleEconomy({
      inGuild: () => true, channelId: 'c', guildId: 'g', user: { id: 'a' },
      isChatInputCommand: () => kind === 'command', isButton: () => kind === 'button', isModalSubmit: () => kind === 'modal',
      reply: async (r) => { out.reply = r; return { resource: { message: { id: 'b1' } } }; },
      editReply: async () => {}, followUp: async () => ({ id: 'f1' }), webhook: { editMessage: async (id, m) => { d.final = m; } },
      showModal: async (m) => { out.modal = m.toJSON(); }, ...extra,
    }, d);
    return out;
  };
  const { reply } = await run('command', { commandName: 'taixiu' });
  const buttons = reply.components.map((r) => r.toJSON().components);
  assert.deepEqual(buttons.map((r) => r.length), [4, 4, 4, 4, 4]);
  assert.deepEqual(buttons.flat().map((b) => b.custom_id.slice(3)).sort(), [...PICKS].sort());
  assert.match((await run('command', { commandName: 'taixiu' })).reply.content, /đang có ván tài xỉu/);
  const { modal } = await run('button', { customId: 'tx:11', message: { id: 'b1' } });
  assert.equal(modal.custom_id, 'txbet:11:b1');
  assert.equal(modal.title, 'Cược vào Số 11');
  assert.match((await run('modal', { customId: modal.custom_id, fields: { getTextInputValue: () => '2k' } })).reply.content, /Đã cược \*\*2\.000\*\* 🪙 vào \*\*Số 11\*\*/);
  assert.match((await run('button', { customId: 'tx:11', message: { id: 'cu' } })).reply.content, /`\/taixiu`/);
  await d.taixiu.settle('c');
  assert.match(d.final.embeds[0].data.description, /thua 2\.000/);
  assert.ok(economyCommands.some((c) => c.name === 'taixiu'));
});
test('tài xỉu: gõ hbtx, và bảng tiếng Anh', async () => {
  const d = bot();
  assert.deepEqual((await say(d, 'a', 'hbtx')).replies, []);
  assert.match((await say(d, 'a', 'hb taixiu')).replies[0], /đang có ván tài xỉu/);
  assert.deepEqual((await say(d, 'a', 'hbbc')).replies, []);
  const s = setup();
  s.store.setLang('g', 'en');
  await s.taixiu.open('c', 'g');
  s.bet('a', 'tai', '1k');
  s.bet('a', '6', '1k');
  await s.taixiu.settle('c');
  const all = JSON.stringify([s.posts, s.edits, s.taixiu.board(1, true, EN_T)]);
  assert.doesNotMatch(all, /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i);
  assert.match(all, /Number 6/);
});
test('hình xúc xắc đều có file', async () => {
  const dice = await loadDice({ fetch: async () => [], create: async ({ name, attachment }) => {
    assert.ok(existsSync(attachment), attachment);
    return { toString: () => `<:${name}:1>` };
  } });
  assert.deepEqual(Object.keys(dice), Object.keys(DICE_FALLBACK));
  assert.equal(dice[6], '<:taixiu_6:1>');
});
