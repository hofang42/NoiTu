import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/store.js';
import { Dictionary } from '../src/dictionary.js';
import { Game } from '../src/game.js';
import { BauCua, REVEAL_MS, SHAKE_MS, betReply } from '../src/baucua.js';
import { ANIMALS, START_COINS, WORD_COINS, WIN_COINS, ROUND_MS, parseAmount, payout } from '../src/economy.js';

const idx = (id) => ANIMALS.findIndex((a) => a.id === id);

/** Ván bầu cua với đồng hồ giả, hẹn giờ giả và tin nhắn giả. */
function setup({ store = new Store(':memory:'), dice = ['cua', 'nai', 'bau'] } = {}) {
  const clock = { t: 1_000_000 };
  const timers = [];
  const posts = [];
  const edits = [];
  const sleeps = [];
  let n = 0;
  let rolls = 0;
  const bc = new BauCua({
    store,
    post: async (ch, msg) => { posts.push(msg); return `m${++n}`; },
    edit: async (ch, id, msg) => { edits.push([id, msg]); },
    roll: () => idx(dice[rolls++ % 3]),
    now: () => clock.t,
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimer: () => {},
    sleep: async (ms) => { sleeps.push(ms); },
  });
  const bet = (user, animal, text, messageId = 'm1') => bc.bet({ channelId: 'c', messageId, userId: user, animal, text });
  return { store, bc, clock, timers, posts, edits, sleeps, bet };
}

test('đọc số xu', () => {
  for (const [t, v] of [['1000', 1000], ['1.000', 1000], ['1,000', 1000], ['1k', 1000], ['2.5k', 2500], [' 250 000 ', 250000],
    ['abc', null], ['-5', null], ['1.5', null], ['', null], ['1.2345k', null]]) assert.equal(parseAmount(t), v, t);
});

test('trả thưởng: hoàn gốc + tiền cược × số lần trúng', () => {
  assert.deepEqual([0, 1, 2, 3].map((k) => payout(1000, k)), [0, 2000, 3000, 4000]);
});

test('ví: phát ban đầu, cộng khi nối đúng và khi thắng', async () => {
  const store = new Store(':memory:');
  const words = { vi: { all: ['mẩy may', 'may rủi', 'rủi ro'], starts: ['mẩy may'] }, en: { all: [], starts: [] } };
  const game = new Game({ store, dict: new Dictionary({ words, store, online: async () => false }) });
  assert.equal(store.coins('g', 'a'), START_COINS);
  game.start('c', 'g', 'vi');
  assert.equal((await game.play({ channelId: 'c', userId: 'a', text: 'may rủi' })).result, 'ok');
  assert.equal((await game.play({ channelId: 'c', userId: 'b', text: 'rủi ro' })).result, 'win');
  assert.equal(store.coins('g', 'a'), START_COINS + WORD_COINS);
  assert.equal(store.coins('g', 'b'), START_COINS + WORD_COINS + WIN_COINS);
  assert.deepEqual(store.richest('g').map((r) => r.user_id), ['b', 'a']);
  // ví tách theo server
  assert.equal(store.coins('g2', 'b'), START_COINS);
});

test('mỗi kênh chỉ một ván, hết giờ thì lắc và trả thưởng', async () => {
  const { store, bc, clock, timers, posts, edits, sleeps, bet } = setup();
  assert.equal(await bc.open('c', 'g'), true);
  assert.equal(await bc.open('c', 'g'), false);
  assert.equal(timers[0].ms, ROUND_MS);
  assert.equal(store.bcRound('c').message_id, 'm1');

  assert.deepEqual(bet('a', 'cua', '1k'), { total: 1000, coins: START_COINS - 1000 });
  assert.deepEqual(bet('a', 'cua', '500'), { total: 1500, coins: START_COINS - 1500 });
  assert.equal(bet('a', 'tom', '2000').total, 2000);
  assert.equal(bet('b', 'ga', '100').total, 100);

  clock.t += ROUND_MS;
  timers[0].fn();
  await new Promise((r) => setImmediate(r));
  // cua ra 1 lần: 1500 → 3000; tôm, gà trượt
  assert.equal(store.coins('g', 'a'), START_COINS - 1500 - 2000 + 3000);
  assert.equal(store.coins('g', 'b'), START_COINS - 100);
  assert.equal(store.bcRound('c'), undefined);
  assert.equal(edits[0][0], 'm1');
  assert.ok(edits[0][1].components.every((row) => row.components.every((b) => b.data.disabled)));
  // xóc dĩa rồi lật từng con trên cùng một tin
  assert.equal(posts[1].content, '🎲 🎲 🎲'); // 3 bát đang xóc
  assert.match(posts[1].embeds[0].data.description, /Đang xóc dĩa/);
  assert.deepEqual(edits.slice(1).map(([id]) => id), ['m2', 'm2', 'm2']);
  assert.deepEqual(edits.slice(1).map(([, m]) => m.content), ['🦀 🎲 🎲', '🦀 🦌 🎲', '🦀 🦌 🍐']);
  assert.ok(edits.slice(1, 3).every(([, m]) => !m.embeds[0].data.title)); // chưa lộ tổng kết
  assert.deepEqual(sleeps, [SHAKE_MS, REVEAL_MS, REVEAL_MS]);
  const result = edits.at(-1)[1];
  const text = result.embeds[0].data.description;
  assert.match(text, /<@a> đã cược \*\*cua 1\.500\*\* 🪙 và \*\*thắng 1\.500\*\*/);
  assert.match(text, /<@a> đã cược \*\*tôm 2\.000\*\* 🪙 và \*\*thua 2\.000\*\*/);
  assert.match(text, /<@b> đã cược \*\*gà 100\*\* 🪙 và \*\*thua 100\*\*/);
  assert.equal(result.content, '🦀 🦌 🍐');
  assert.deepEqual(result.allowedMentions, { parse: [] });
  // lắc thêm lần nữa thì không trả hai lần
  assert.equal(await bc.settle('c'), null);
  assert.equal(store.coins('g', 'a'), START_COINS - 500);
  // mở được ván mới
  assert.equal(await bc.open('c', 'g'), true);
});

test('ra 3 con giống nhau trả 3 lần', async () => {
  const { store, bc, bet } = setup({ dice: ['ca', 'ca', 'ca'] });
  await bc.open('c', 'g');
  bet('a', 'ca', '1000');
  await bc.settle('c');
  assert.equal(store.coins('g', 'a'), START_COINS + 3000);
});

test('cược sai bị từ chối và không mất xu', async () => {
  const { store, bc, clock, bet } = setup();
  assert.equal(bet('a', 'cua', '1000').error, 'closed'); // chưa có ván
  await bc.open('c', 'g');
  assert.equal(bet('a', 'cua', 'abc').error, 'format');
  assert.equal(bet('a', 'cua', '99').error, 'range');
  assert.equal(bet('a', 'cua', '250001').error, 'range');
  assert.equal(bet('a', 'rong', '1000').error, 'closed');
  assert.equal(bet('a', 'cua', '1000', 'm-cu').error, 'closed'); // nút của ván cũ
  assert.equal(bet('a', 'cua', '10001').error, 'poor');
  assert.equal(bet('a', 'cua', '6000').total, 6000);
  assert.deepEqual(bet('a', 'tom', '5000'), { error: 'poor', coins: 4000 }); // ô nhập thứ hai vượt số dư
  store.addCoins('g', 'a', 1_000_000);
  assert.equal(bet('a', 'cua', '244001').error, 'max');
  clock.t += ROUND_MS; // nộp đúng lúc hết giờ
  assert.equal(bet('a', 'tom', '1000').error, 'closed');
  assert.equal(store.coins('g', 'a'), START_COINS - 6000 + 1_000_000);
  assert.match(betReply('tom', { error: 'poor', coins: 4000 }), /4\.000/);
  assert.match(betReply('cua', { total: 6000, coins: 4000 }), /Đã cược \*\*6\.000\*\* 🪙 vào \*\*Cua\*\*/);
});

test('không ai cược thì báo, không lỗi', async () => {
  const { bc, edits } = setup();
  await bc.open('c', 'g');
  await bc.settle('c');
  assert.match(edits.at(-1)[1].embeds[0].data.description, /không có ai cược/);
});

test('mỗi ô có bát xóc riêng, lật ô nào ra con của ô đó', () => {
  const emoji = (id) => `<a:baucua_${id}:1>`;
  const bc = new BauCua({ store: new Store(':memory:'), post: async () => {}, edit: async () => {}, emoji });
  assert.equal(bc.result(['cua', 'ga', 'ca'], [], 0).content, '<a:baucua_xoc1:1> <a:baucua_xoc2:1> <a:baucua_xoc3:1>');
  assert.equal(bc.result(['cua', 'ga', 'ca'], [], 2).content, '<a:baucua_cua:1> <a:baucua_ga:1> <a:baucua_xoc3:1>');
});

test('không sửa được tin đang xóc thì vẫn đăng tổng kết', async () => {
  const { bc, posts, bet } = setup();
  bc.edit = async () => { throw new Error('gone'); };
  await bc.open('c', 'g');
  bet('a', 'cua', '1000');
  await bc.settle('c');
  assert.equal(posts.length, 3); // bảng, bát đang xóc, tổng kết
  assert.equal(posts[2].content, '🦀 🦌 🍐');
  assert.match(posts[2].embeds[0].data.description, /thắng 1\.000/);
});

test('bot tắt lúc bảng chưa kịp đăng thì huỷ ván lặng lẽ', async () => {
  const { store, bc, posts } = setup();
  store.bcOpen('c', 'g', 1);
  assert.ok(await bc.settle('c'));
  assert.equal(posts.length, 0);
  assert.equal(store.bcRound('c'), undefined);
});
test('không đăng được bảng thì huỷ ván', async () => {
  const store = new Store(':memory:');
  const bc = new BauCua({ store, post: async () => { throw new Error('no perm'); }, edit: async () => {} });
  await assert.rejects(bc.open('c', 'g'), /no perm/);
  assert.equal(store.bcRound('c'), undefined);
});

test('bot khởi động lại giữa ván: tiếp tục ván và trả thưởng một lần', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bc-'));
  try {
    const path = join(dir, 'db.sqlite');
    const first = setup({ store: new Store(path) });
    await first.bc.open('c', 'g');
    first.bet('a', 'cua', '1000');
    first.store.close();

    const second = setup({ store: new Store(path) });
    second.clock.t = first.clock.t + 10_000;
    second.bc.resume();
    assert.equal(second.timers[0].ms, ROUND_MS - 10_000);
    second.clock.t += ROUND_MS;
    second.timers[0].fn();
    await new Promise((r) => setImmediate(r));
    assert.equal(second.store.coins('g', 'a'), START_COINS + 1000);
    second.bc.resume();
    assert.equal(second.timers.length, 1);
    second.store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
