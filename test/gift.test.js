import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/store.js';
import { GIFT_DAILY, GIFT_MIN, START_COINS, vnDay } from '../src/economy.js';
import { economyCommands, handleEconomy } from '../src/bot.js';

// 2026-12-18 10:00 giờ Việt Nam
const NOW = Date.UTC(2026, 11, 18, 3);

test('ngày tính theo giờ Việt Nam', () => {
  assert.equal(vnDay(Date.UTC(2026, 11, 17, 16, 59)), '2026-12-17'); // 23:59 VN
  assert.equal(vnDay(Date.UTC(2026, 11, 17, 17, 0)), '2026-12-18'); // 0:00 VN
});

test('cho xu: trừ người cho, cộng người nhận', () => {
  const s = new Store(':memory:');
  assert.deepEqual(s.gift({ guildId: 'g', from: 'a', to: 'b', amount: 3000, now: NOW }),
    { coins: START_COINS - 3000, toCoins: START_COINS + 3000, sentLeft: GIFT_DAILY - 3000 });
  assert.deepEqual(s.giftedToday('g', 'a', NOW), { sent: 3000, received: 0 });
  assert.deepEqual(s.giftedToday('g', 'b', NOW), { sent: 0, received: 3000 });
  assert.equal(s.giftedToday('khac', 'a', NOW).sent, 0); // server khác tính riêng
});

test('cho xu sai bị từ chối và không đổi ví', () => {
  const s = new Store(':memory:');
  const g = (from, to, amount, now = NOW) => s.gift({ guildId: 'g', from, to, amount, now });
  assert.equal(g('a', 'a', 1000).error, 'self');
  assert.equal(g('a', 'b', GIFT_MIN - 1).error, 'range');
  assert.deepEqual(g('a', 'b', START_COINS + 1), { error: 'poor', coins: START_COINS });
  assert.equal(s.coins('g', 'a'), START_COINS);
  assert.equal(s.coins('g', 'b'), START_COINS);
});

test('mỗi ngày cho tối đa 100.000, sang ngày mới tính lại', () => {
  const s = new Store(':memory:');
  s.addCoins('g', 'a', 1_000_000);
  const g = (to, amount, now = NOW) => s.gift({ guildId: 'g', from: 'a', to, amount, now });
  assert.equal(GIFT_DAILY, 100_000);
  assert.deepEqual(g('b', GIFT_DAILY + 1), { error: 'sendCap', left: GIFT_DAILY });
  assert.equal(g('b', 60_000).sentLeft, 40_000);
  assert.deepEqual(g('c', 40_001), { error: 'sendCap', left: 40_000 });
  assert.equal(g('c', 40_000).sentLeft, 0);
  assert.equal(g('d', 100).error, 'sendCap');
  assert.equal(g('d', 100, NOW + 24 * 3600_000).sentLeft, GIFT_DAILY - 100);
});

test('mỗi ngày nhận tối đa 100.000 dù từ nhiều người', () => {
  const s = new Store(':memory:');
  for (const u of ['a', 'b', 'c']) s.addCoins('g', u, 100_000);
  const g = (from, amount) => s.gift({ guildId: 'g', from, to: 'z', amount, now: NOW });
  assert.equal(g('a', 70_000).toCoins, START_COINS + 70_000);
  assert.deepEqual(g('b', 30_001), { error: 'recvCap', left: 30_000 });
  assert.equal(s.coins('g', 'b'), START_COINS + 100_000);
  g('b', 30_000);
  assert.deepEqual(g('c', 100), { error: 'recvCap', left: 0 });
});

// --- lệnh /give
function run(store, name, { target = { id: 'b', bot: false }, so = '5k' } = {}) {
  const out = { replies: [] };
  const i = {
    inGuild: () => true, channelId: 'c', guildId: 'g', user: { id: 'a' }, commandName: name,
    isChatInputCommand: () => true, isButton: () => false, isModalSubmit: () => false,
    options: { getUser: (n) => { assert.equal(n, 'user'); return target; }, getString: (n) => { assert.equal(n, 'amount'); return so; } },
    reply: async (r) => { out.replies.push(r); },
  };
  return handleEconomy(i, { store, baucua: { now: () => NOW } }).then(() => out.replies[0]);
}

test('lệnh /give có ô người nhận và số xu', () => {
  const cmd = economyCommands.find((c) => c.name === 'give').toJSON();
  assert.deepEqual(cmd.options.map((o) => [o.name, o.required]), [['user', true], ['amount', true]]);
});

test('/give thành công báo công khai, không ping', async () => {
  const store = new Store(':memory:');
  const r = await run(store, 'give');
  for (const part of ['<@a>', '<@b>', '**5.000** 🪙']) assert.ok(r.content.includes(part), r.content);
  assert.equal(r.flags, undefined);
  assert.deepEqual(r.allowedMentions, { parse: [] });
  assert.equal(store.coins('g', 'b'), START_COINS + 5000);
});

test('/give bị từ chối thì chỉ người gõ thấy', async () => {
  const store = new Store(':memory:');
  const cases = [
    [{ target: { id: 'x', bot: true } }, /bot/],
    [{ target: { id: 'a', bot: false } }, /chính mình/],
    [{ so: 'abc' }, /không hợp lệ/],
    [{ so: '50' }, /ít nhất 100/],
    [{ so: '20k' }, /chỉ còn 10\.000/],
    [{ so: '100001' }, /còn cho được 100\.000/],
  ];
  for (const [opts, re] of cases) {
    const r = await run(store, 'give', opts);
    assert.match(r.content, re);
    assert.ok(r.flags, r.content);
  }
  assert.equal(store.coins('g', 'a'), START_COINS);
});

test('/cash hiện hạn mức còn lại hôm nay', async () => {
  const store = new Store(':memory:');
  await run(store, 'give', { so: '2k' });
  const r = await run(store, 'cash');
  assert.match(r.content, /8\.000/);
  assert.match(r.content, /còn cho được \*\*98\.000\*\*.*nhận được \*\*100\.000\*\*/s);
});
test('câu cho xu: đủ người cho, người nhận, số xu, hết bộ mới lặp lại', async () => {
  const { GIFT_BIG, GIFT_LINES, giftLine } = await import('../src/gift.js');
  const { EN_T, VI } = await import('../src/lang.js');
  for (const [size, amount] of [['small', 500], ['normal', 5_000], ['big', GIFT_BIG]]) {
    for (const t of [VI, EN_T]) {
      const lines = Array.from({ length: GIFT_LINES[size].length * 3 }, () => giftLine(t, `${size}${t.lang}`, 'a', 'b', amount));
      assert.equal(new Set(lines).size, GIFT_LINES[size].length);
      lines.forEach((line, i) => {
        for (const part of ['<@a>', '<@b>', `**${t.coins(amount)}** 🪙`]) assert.equal(line.split(part).length, 2, line);
        assert.notEqual(line, lines[i - 1]);
      });
    }
  }
});
