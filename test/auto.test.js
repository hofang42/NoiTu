import test from 'node:test';
import assert from 'node:assert/strict';
import { AutoHunt, TRAITS, parseMinutes } from '../src/auto.js';
import { START_COINS } from '../src/economy.js';
import { BEASTS, BEAST_PRICES, HUNT_ODDS, autoHours, autoPrice, autoRate, upgradeCost } from '../src/loot.js';
import { ids, press, say, setup } from './hb-helpers.js';

const HOUR = 3600_000;
const zoo = (d, u = 'a') => [...d.store.items('g', u).values()].reduce((n, x) => n + x, 0);

test('robot: đọc số giờ', () => {
  for (const [text, want] of [['2h', 120], ['4', 240], ['30m', 30], ['1h30', 90], ['1h30m', 90], ['90phút', 90], ['2giờ', 120], ['0', 0], ['x', null], ['1d', null], ['', null], ['-1h', null], ['99999h', null]]) assert.equal(parseMinutes(text), want, text);
});
test('robot: trả xu, đi săn, nhắc đúng một lần, nhận thú', async () => {
  const d = setup();
  const sent = await say(d, 'a', 'hbauto 4h');
  assert.match(sent.replies[0], /đang đi săn[^]*0% · đã bắt khoảng 0\/32 con/);
  assert.equal(d.store.coins('g', 'a'), START_COINS - 32 * 40);
  d.clock.t += 2 * HOUR;
  assert.match((await say(d, 'a', 'hbauto 1h')).replies[0], /chờ nó về[^]*▰▰▰▰▰▱▱▱▱▱ 50% · đã bắt khoảng 16\/32/);
  assert.equal(d.store.coins('g', 'a'), START_COINS - 32 * 40);
  assert.equal(zoo(d), 0);
  d.clock.t += 2 * HOUR;
  await d.timers.at(-1)();
  const [note] = d.posts;
  assert.match(note.content, /<@a> ơi, robot săn về rồi, mang theo \*\*32\*\*/);
  assert.deepEqual(note.allowedMentions, { users: ['a'] });
  d.auto.resume(); // bot khởi động lại
  assert.equal(d.posts.length, 1);
  const got = await press(d, 'a', ids(note)[0]);
  assert.match(got.update.content, /^<@a> · 🤖 \*\*Robot đã về\*\* với 32 con/);
  assert.equal(zoo(d), 32);
  assert.match((await press(d, 'a', ids(note)[0])).update.content, /Robot săn thú/); // bấm lần nữa không nhận thêm
  assert.equal(zoo(d), 32);
});
test('robot: nút có chủ, người khác bấm không mất xu', async () => {
  const d = setup();
  const home = (await say(d, 'a', 'hbauto')).last;
  const go = ids(home)[1];
  assert.equal(go, 'run:bay:a:240m =1280');
  const other = await press(d, 'b', go);
  assert.match(other.said.content, /^<@b> · 🤖 \*\*Robot săn thú/);
  assert.equal(d.store.coins('g', 'b'), START_COINS);
  assert.ok(ids(other.said).every((x) => x.startsWith('run:bay:b:')));
  assert.match((await press(d, 'a', go)).update.content, /đang đi săn/);
  assert.match((await press(d, 'a', go)).update.content, /chờ nó về/);
  assert.equal(d.store.coins('g', 'a'), START_COINS - 1280);
});
test('robot: thiếu xu, giờ sai, quá giờ tối đa', async () => {
  const d = setup();
  d.store.addCoins('g', 'a', 1000 - START_COINS);
  assert.match((await say(d, 'a', 'hbauto max')).replies[0], /tốn \*\*1\.280\*\*[^]*còn 1\.000/);
  assert.match((await say(d, 'a', 'hbauto 5m')).replies[0], /ít nhất 15 phút/);
  assert.match((await say(d, 'a', 'hbauto abc')).replies[0], /Gõ số giờ/);
  assert.equal(d.store.coins('g', 'a'), 1000);
  d.store.addCoins('g', 'a', 5000);
  assert.match((await say(d, 'a', 'hbauto 99h')).replies[0], /\/32 con/);
  assert.equal(d.store.coins('g', 'a'), 6000 - 1280);
});
test('robot: nâng bằng tinh hoa, chuyến đang đi không đổi', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbauto up speed')).replies[0], /cần \*\*40\*\* tinh hoa/);
  d.progress.addStat('g', 'a', 'tinhhoa', 1e6);
  await say(d, 'a', 'hbauto 1h');
  assert.match((await say(d, 'a', 'hbauto up speed')).replies[0], /cấp 2\*\*: 10 con mỗi giờ\. Tính từ chuyến sau[^]*\/8 con/);
  for (const x of TRAITS) for (let i = 0; i < 12; i++) await say(d, 'a', `hbauto up ${x.typed[0]}`);
  assert.deepEqual(TRAITS.map((x) => d.auto.level('g', 'a', x)), [10, 9, 10, 10]);
  const cost = (max) => Array.from({ length: max - 1 }, (_, i) => upgradeCost(i + 1)).reduce((a, b) => a + b);
  assert.equal(d.progress.stat('g', 'a', 'tinhhoa'), 1e6 - 3 * cost(10) - cost(9));
  d.clock.t += HOUR;
  await say(d, 'a', 'hbauto');
  assert.match((await say(d, 'a', 'hbauto')).replies[0], /cấp 10: 26 con[^]*tối đa 12 giờ[^]*22 xu/);
});
test('robot: bẫy cũ được trả thú và giữ cấp', async () => {
  const d = setup();
  d.progress.setStat('g', 'a', 'bay', 3);
  d.progress.setStat('g', 'a', 'baydat', d.clock.t);
  d.clock.t += 2 * HOUR;
  const { replies } = await say(d, 'a', 'hbtrap');
  assert.match(replies[0], /Bẫy cũ còn 10 con[^]*Tốc độ\*\* cấp 3: 12 con[^]*Thời gian\*\* cấp 3[^]*Giá\*\* cấp 1/);
  assert.equal(zoo(d), 10);
  await say(d, 'a', 'hbtrap');
  assert.equal(zoo(d), 10);
  d.progress.setStat('g', 'b', 'baydat', d.clock.t);
  d.clock.t += HOUR;
  assert.match((await say(d, 'b', 'hbauto 1h')).replies[0], /Bẫy cũ còn 3 con[^]*đang đi săn/); // vừa trả bẫy vừa đi luôn
});
test('robot: tắt nhắc, khởi động lại vẫn nhắc, đội thú lên cấp', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbauto notify off')).replies[0], /không nhắc/);
  await say(d, 'a', 'hbauto 1h');
  d.clock.t += HOUR;
  await d.timers.at(-1)();
  assert.equal(d.posts.length, 0);
  d.progress.addItem('g', 'b', BEASTS[0].id);
  d.hunting.setTeam('g', 'b', ['ga']);
  await say(d, 'b', 'hbauto 4h');
  d.clock.t += 5 * HOUR;
  const again = new AutoHunt(d);
  again.resume();
  await d.timers.at(-1)();
  assert.match(d.posts[0].content, /<@b>/);
  assert.match(again.run('g', 'b', 'c').text, /Gà lên cấp 2/);
});
test('robot: luôn có lời nhưng chậm hơn tự săn', () => {
  const worth = HUNT_ODDS.reduce((n, w, i) => n + w * BEAST_PRICES[i], 0) / HUNT_ODDS.reduce((a, b) => a + b);
  assert.ok(autoPrice(1) < worth / 2 && autoPrice(10) > 0);
  assert.ok(autoRate(10) * (worth - autoPrice(10)) < 120 * worth / 4);
  assert.equal(autoHours(9), 12);
});
test('robot: bấm đúp hoặc bấm bảng cũ không mua nhầm mức đắt hơn', async () => {
  const d = setup();
  d.progress.addStat('g', 'a', 'tinhhoa', 200);
  const all = ids((await say(d, 'a', 'hbauto')).last);
  const up = all.find((x) => x.includes('up speed'));
  assert.match((await press(d, 'a', up)).update.content, /cấp 2/);
  assert.match((await press(d, 'a', up)).update.content, /đang ở cấp 2/);
  assert.equal(d.progress.stat('g', 'a', 'tinhhoa'), 160);
  assert.match((await press(d, 'a', all[1])).update.content, /giá cũng khác/);
  assert.equal(d.store.coins('g', 'a'), START_COINS);
});
test('robot: về rồi mà gõ số giờ thì vừa nhận thú vừa đi tiếp; số trơn quá lớn thì hỏi lại; đồng hồ lùi không lỗi', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbauto 30')).replies[0], /Gõ số giờ/);
  assert.equal(d.store.coins('g', 'a'), START_COINS);
  await say(d, 'a', 'hbauto 1h');
  d.clock.t -= 5000;
  assert.match((await say(d, 'a', 'hbauto')).replies[0], / 0% · đã bắt khoảng 0\/8/);
  d.clock.t += HOUR + 5000;
  const before = d.store.coins('g', 'a');
  const { replies } = await say(d, 'a', 'hbauto 2h');
  assert.match(replies[0], /Robot đã về\*\* với 8 con[^]*đang đi săn[^]*\/16 con/);
  assert.equal(zoo(d), 8);
  assert.ok(d.store.coins('g', 'a') >= before - 640);
  d.clock.t += 2 * HOUR;
  assert.match((await say(d, 'a', 'hbauto abc')).replies[0], /với 16 con[^]*Gõ số giờ/);
});
