import test from 'node:test';
import assert from 'node:assert/strict';
import { AVERAGE, GOODS, HIDDEN, PEEK, SIZES, startPrice } from '../src/auction.js';
import { betModal, betReply } from '../src/baucua.js';
import { handleEconomy } from '../src/bot.js';
import { EN_T, VI } from '../src/lang.js';
import { Pot } from '../src/pot.js';
import { DUCKS, RACE, Race } from '../src/race.js';
import { LiveBoard } from '../src/live.js';
import { ids, press as tap, say, setup, words } from './hb-helpers.js';

/** Bấm nút, `update` là bảng vừa được vẽ lại (nếu có). */
async function press(d, user, id) {
  const before = d.edits.length;
  const out = await tap(d, user, id);
  return d.edits.length > before ? { ...out, update: d.edits.at(-1)[1] } : out;
}
const START = 10_000;
const coins = (d, u) => d.store.coins('g', u);
const held = (d) => d.store.db.prepare('SELECT COALESCE(SUM(amount), 0) AS n FROM pots').get().n;
const tick = (d) => d.timers.findLast(Boolean)();

// --- Đua vịt
test('đua vịt: tổng cơ hội là 100%, cược con nào cũng lỗ nhẹ về lâu dài', () => {
  assert.equal(DUCKS.reduce((n, x) => n + x.chance, 0), 100);
  for (const x of DUCKS) {
    const back = x.chance * x.odds;
    assert.ok(back >= 92 && back <= 95, `${x.id}: ${back}`);
  }
  // Duyệt đủ 100 số: con thắng đúng tỉ lệ, và mỗi cuộc chỉ một con về nhất.
  const wins = {};
  for (let n = 0; n < 100; n++) {
    let first = true;
    const race = new Race({ store: null, roll: (max) => { if (first) { first = false; return n; } return Math.floor(Math.random() * max); } });
    const legs = race.throwAll();
    assert.equal(legs.at(-1).filter((p) => p === 0).length, 1);
    legs.forEach((leg, i) => leg.forEach((p, k) => {
      assert.ok(p <= (legs[i - 1]?.[k] ?? 8) && p >= 0);
      if (i < legs.length - 1) assert.ok(p > 0);
    }));
    const paid = DUCKS.filter((x) => race.prize({ animal: x.id, amount: 1000 }, legs));
    assert.equal(paid.length, 1);
    assert.equal(race.prize({ animal: paid[0].id, amount: 1000 }, legs), Math.round(paid[0].odds * 1000));
    wins[paid[0].id] = (wins[paid[0].id] ?? 0) + 1;
  }
  assert.deepEqual(wins, Object.fromEntries(DUCKS.map((x) => [x.id, x.chance])));
});
test('đua vịt: mở, cược qua nút và ô nhập, trả thưởng, chạy lại sau khi bot tắt', async () => {
  const d = setup();
  await say(d, 'a', 'hbrace');
  assert.match((await say(d, 'b', 'hbduavit')).replies[0], /đang có cuộc đua/);
  const board = d.posts[0];
  assert.deepEqual(ids(board), DUCKS.map((x) => RACE.button + x.id));
  const base = { inGuild: () => true, isChatInputCommand: () => false, channelId: 'c', guildId: 'g', user: { id: 'a' }, message: { id: 'm1' } };
  let modal;
  await handleEconomy({ ...base, isButton: () => true, isModalSubmit: () => false, customId: 'rc:bau', showModal: async (m) => { modal = m.toJSON(); } }, d);
  assert.match(modal.title, /Vịt Bầu/);
  let said;
  await handleEconomy({ ...base, isButton: () => false, isModalSubmit: () => true, customId: modal.custom_id, fields: { getTextInputValue: () => '1k' }, reply: async (m) => { said = m.content; } }, d);
  assert.match(said, /Đã cược \*\*1\.000/);
  assert.equal(coins(d, 'a'), START - 1000);
  const again = new Race(d); // như bot vừa khởi động lại
  again.resume();
  await tick(d);
  await new Promise(setImmediate);
  assert.equal(coins(d, 'a'), START - 1000 + 3100); // số ngẫu nhiên 0 là Vịt Bầu
  assert.match(d.edits.at(-1)[1].embeds[0].data.description, /Vịt Bầu.*về nhất/);
  assert.match(d.edits.at(-1)[1].embeds[0].data.description, /thắng 2\.100/);
  assert.equal(d.store.bcRound('c', 'race'), undefined);
  for (const t of [VI, EN_T]) assert.ok(betModal('caosu', 'm', 123_456_789, t, RACE).toJSON().title.length <= 45);
  assert.match(betReply('bau', { error: 'closed' }, VI, RACE), /hbrace/);
});

// --- Thổi bóng bay
async function balloon(n, stake = '1000') {
  const d = setup();
  assert.deepEqual((await say(d, 'p0', `hbballoon ${stake}`)).replies, []);
  const [join, start] = ids(d.posts[0]);
  for (let i = 1; i < n; i++) await press(d, `p${i}`, join);
  return { d, join, start };
}
const turnOf = (msg) => /👉 <@(\w+)>/.exec(words(msg))[1];

test('bóng bay: người làm nổ mất tiền, người khác chia theo số hơi, không sinh thêm xu', async () => {
  const { d, join, start } = await balloon(3);
  assert.equal(held(d), 3000);
  assert.match((await press(d, 'p1', join)).whisper.content, /đã ở trong phòng/);
  assert.match((await press(d, 'p1', start)).whisper.content, /Chỉ <@p0>/);
  d.dice.queue = [0.9, 0.9, 0.5]; // giữ nguyên thứ tự, nổ ở hơi 4 + 1 + 7 = 12
  let msg = (await press(d, 'p0', start)).update;
  assert.match((await press(d, 'p4', join)).whisper.content, /đã bắt đầu/);
  assert.equal(turnOf(msg), 'p0');
  assert.match((await press(d, 'p1', ids(msg)[0])).whisper.content, /Chưa tới lượt/);
  assert.match((await press(d, 'p9', ids(msg)[0])).whisper.content, /không ở trong ván/);
  const stale = ids(msg)[1];
  msg = (await press(d, 'p0', stale)).update; // 3
  assert.match((await press(d, 'p0', stale)).whisper.content, /Chưa tới lượt/);
  msg = (await press(d, 'p1', ids(msg)[0])).update; // 4
  await tick(d); // p2 treo máy: tự thổi 1 hơi, tổng 5
  msg = d.edits.at(-1)[1];
  assert.match(words(msg), /<@p2> vừa thổi 1 hơi/);
  msg = (await press(d, 'p0', ids(msg)[1])).update; // 8
  msg = (await press(d, 'p1', ids(msg)[1])).update; // 11
  msg = (await press(d, 'p2', ids(msg)[0])).update; // 12: nổ
  assert.match(words(msg), /BÙM[^]*<@p2>[^]*\*\*12\*\*/);
  assert.equal(coins(d, 'p2'), START - 1000);
  assert.equal(coins(d, 'p0'), START + 570); // 950 × 6/10
  assert.equal(coins(d, 'p1'), START + 380);
  assert.equal(held(d), 0);
  assert.match((await press(d, 'p0', stale)).whisper.content, /đã kết thúc/);
});
test('bóng bay: ván nào cũng kết thúc và tổng xu không tăng, 2 đến 10 người', async () => {
  for (let n = 2; n <= 10; n++) {
    const { d, start } = await balloon(n, '333');
    d.dice.next = Math.random;
    let msg = (await press(d, 'p0', start)).update;
    for (let i = 0; i < 100 && ids(msg).length; i++) {
      assert.ok(words(msg).length < 4000);
      msg = (await press(d, turnOf(msg), ids(msg)[Math.random() < 0.5 ? 0 : 1])).update;
    }
    assert.deepEqual(ids(msg), []);
    const sum = Array.from({ length: n }, (_, i) => coins(d, `p${i}`)).reduce((a, b) => a + b);
    assert.ok(sum < n * START && sum >= n * START - 40, `${n}: ${sum}`);
    assert.equal(held(d), 0);
  }
});
test('bóng bay: thiếu người, thiếu xu, sai mức góp, gửi lỗi đều không mất xu', async () => {
  const { d, join } = await balloon(1);
  d.store.addCoins('g', 'poor', -START + 10);
  assert.match((await press(d, 'poor', join)).whisper.content, /chỉ còn 10/);
  assert.match((await say(d, 'b', 'hbballoon')).replies[0], /đang có ván/);
  await tick(d);
  assert.match(words(d.edits.at(-1)[1]), /trả lại xu/);
  assert.equal(coins(d, 'p0'), START);
  assert.equal(d.progress.today('g', 'p0', 'bongbong', d.clock.t), 0);
  for (const bad of ['99', '5001', 'x', '-5']) assert.match((await say(d, 'a', `hbballoon ${bad}`)).replies[0], /Mỗi người góp từ/);
  d.balloon.post = async () => { throw new Error('gone'); };
  await assert.rejects(say(d, 'a', 'hbballoon'), /gone/);
  assert.equal(coins(d, 'a'), START);
  assert.equal(held(d), 0);
});
test('bóng bay: hết lượt trong ngày thì không vào được, tin bị xoá thì đăng bảng mới', async () => {
  const { d, join, start } = await balloon(2);
  assert.equal(d.progress.today('g', 'p0', 'bongbong', d.clock.t), 0); // phòng chờ chưa tính
  d.progress.bump('g', 'x', 'bongbong', d.clock.t, 39_500);
  assert.match((await press(d, 'x', join)).whisper.content, /còn góp được 500/);
  await press(d, 'p0', start);
  assert.equal(d.progress.today('g', 'p0', 'bongbong', d.clock.t), 1000);
  const gone = setup();
  gone.balloon.edit = async () => { throw new Error('gone'); };
  await say(gone, 'a', 'hbballoon');
  await press(gone, 'b', ids(gone.posts[0])[0]);
  assert.equal(gone.posts.length, 2);
  assert.match(words(gone.posts[1]), /<@a>, <@b>/);
});

// --- Đấu giá
test('đấu giá: bảng tỉ lệ đủ 1.000, biết nhiều đến đâu cũng không lời chắc', () => {
  assert.equal(GOODS.reduce((n, g) => n + g.weight, 0), 1000);
  assert.deepEqual(GOODS.map((g) => g.value), GOODS.map((g) => g.value).sort((a, b) => a - b));
  for (const { scale } of Object.values(SIZES)) {
    // Chơi khéo nhất có thể: cả nhóm chia nhau soi đèn, thấy lời mới mua đúng giá khởi điểm.
    const cost = startPrice(0, scale);
    const best = (known, left) => Math.max(0, known + left * AVERAGE * scale - cost,
      left ? GOODS.reduce((n, g) => n + g.weight / 1000 * best(known + g.value * scale, left - 1), 0) - PEEK * scale : 0);
    assert.equal(best(0, HIDDEN), 0);
  }
});
test('đấu giá: trả giá, bị vượt thì được hoàn, gõ búa rồi mở kho', async () => {
  const d = setup();
  d.dice.queue = [0, 0.6, 0.9, 0, 0];
  assert.deepEqual((await say(d, 'a', 'hbauction')).replies, []);
  assert.match((await say(d, 'b', 'hbdaugia')).replies[0], /đang có phiên/);
  const board = d.posts[0];
  assert.equal(words(board).match(/Trùm kín/g).length, HIDDEN);
  const [first, second, , peek] = ids(board);
  const price = Number(first.split(':').at(-1));
  let msg = (await press(d, 'a', first)).update;
  assert.equal(coins(d, 'a'), START - price);
  assert.match((await press(d, 'a', ids(msg)[1])).whisper.content, /cao nhất rồi/);
  assert.match((await press(d, 'b', first)).whisper.content, /Giá đã lên/); // nút trên bảng cũ
  assert.equal(coins(d, 'b'), START);
  msg = (await press(d, 'b', second)).update; // mức cũ nhưng vẫn cao hơn giá hiện tại
  assert.equal(coins(d, 'a'), START);
  const paid = START - coins(d, 'b');
  assert.equal(held(d), paid);
  assert.ok(paid > price);
  const saw = (await press(d, 'a', peek)).whisper.content;
  assert.equal(saw.split('\n').length, 2);
  await press(d, 'a', peek);
  await press(d, 'a', peek);
  assert.equal((await press(d, 'a', peek)).whisper.content.split('\n').length, 1 + HIDDEN); // xem lại miễn phí
  assert.equal(coins(d, 'a'), START - 3 * PEEK);
  d.clock.t += 22_000;
  await tick(d);
  assert.match(words(d.edits.at(-1)[1]), /Lần thứ nhất/);
  // Trả giá sát giờ thì hô lại từ đầu và có thêm thời gian.
  msg = (await press(d, 'a', ids(d.edits.at(-1)[1])[0])).update;
  assert.doesNotMatch(words(msg), /Lần thứ/);
  assert.equal(coins(d, 'b'), START);
  const spent = START - 3 * PEEK - coins(d, 'a');
  for (let i = 0; i < 2; i++) await tick(d);
  assert.match(words(d.edits.at(-1)[1]), /Lần thứ hai/);
  const seen = d.edits.length;
  await tick(d);
  const total = [0, 0.6, 0.9, 0, 0].reduce((n, x) => { let k = x * 1000; return n + GOODS.find((g) => (k -= g.weight) < 0).value; }, 0);
  assert.equal(coins(d, 'a'), START - 3 * PEEK - spent + total);
  assert.equal(held(d), 0);
  const shown = d.edits.slice(seen).map(([, m]) => (words(m).match(/Trùm kín/g) ?? []).length);
  assert.deepEqual(shown, [3, 2, 1, 0]);
  assert.match(words(d.edits.at(-1)[1]), /(lời|lỗ) \*\*/);
  assert.match((await press(d, 'b', first)).whisper.content, /đã kết thúc/);
});
test('đấu giá: không ai trả, không đủ xu, sai cỡ kho, gửi lỗi', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbauction abc')).replies[0], /hbauction big/);
  assert.match((await say(d, 'a', 'hbauction constructor')).replies[0], /hbauction big/);
  await say(d, 'a', 'hbauction huge');
  assert.match((await press(d, 'a', ids(d.posts[0])[0])).whisper.content, /chỉ còn 10\.000/);
  assert.equal(coins(d, 'a'), START);
  for (let i = 0; i < 3; i++) await tick(d);
  assert.match(words(d.edits.at(-1)[1]), /Không ai trả giá/);
  assert.doesNotMatch(words(d.edits.at(-1)[1]), /Trùm kín/);
  d.auction.post = async () => { throw new Error('gone'); };
  await assert.rejects(say(d, 'a', 'hbauction'), /gone/);
  d.auction.post = d.post;
  assert.deepEqual((await say(d, 'a', 'hbauction big')).replies, []);
});

test('bảng: vẽ lần lượt, bảng cuối luôn là trạng thái mới nhất, báo nhận lỗi vẫn vẽ', async () => {
  let state = 0;
  const shown = [];
  const gates = [];
  const live = new LiveBoard({ channelId: 'c', render: () => state, post: async () => 'm', edit: (c, id, v) => new Promise((r) => { gates.push(() => { shown.push(v); r(); }); }) });
  await live.open();
  state = 1;
  const first = live.draw();
  await new Promise(setImmediate);
  state = 2;
  live.draw();
  state = 3;
  const last = live.answer({ deferUpdate: async () => { throw new Error('hết hạn'); } });
  gates.shift()();
  await new Promise(setImmediate);
  gates.shift()();
  await Promise.all([first, last]);
  assert.deepEqual(shown, [1, 3]);
});
test('bot tắt giữa ván: mọi xu đang giữ được trả lại đúng một lần', async () => {
  const { d } = await balloon(2);
  await say(d, 'p0', 'hbauction');
  const at = ids(d.posts.at(-1));
  await press(d, 'p1', at[0]);
  await press(d, 'p1', at[3]);
  assert.ok(coins(d, 'p1') < START - 1000);
  const pot = new Pot(d);
  pot.refundAll();
  pot.refundAll();
  for (const u of ['p0', 'p1']) assert.equal(coins(d, u), START);
});
test('tiếng Anh: ba trò tiêu xu không sót tiếng Việt', async () => {
  const d = setup();
  d.store.setLang('g', 'en');
  for (const c of ['hbrace', 'hbrace', 'hbauction x', 'hbauction', 'hbauction', 'hbballoon 9', 'hbballoon', 'hbballoon']) await say(d, 'a', c);
  const [, auction, lobby] = d.posts;
  const out = [await press(d, 'b', ids(auction)[0]), await press(d, 'b', ids(auction)[3]), await press(d, 'b', ids(auction)[1]), await press(d, 'b', ids(lobby)[0])];
  let msg = (await press(d, 'a', ids(lobby)[1])).update;
  for (let i = 0; i < 60 && ids(msg).length; i++) { msg = (await press(d, turnOf(msg), ids(msg)[0])).update; out.push(msg); }
  for (let i = 0; i < 12; i++) { const fn = d.timers.findLast(Boolean); if (!fn) break; await fn(); await new Promise(setImmediate); d.timers[d.timers.indexOf(fn)] = null; }
  assert.match(JSON.stringify(d.edits), /Sold to/);
  assert.match(JSON.stringify(d.edits), /wins and pays/);
  assert.doesNotMatch(JSON.stringify([d.posts, d.edits, out]), /[ăâđêôơưạảấầậếềệốồộớờợứừựỉịọỏụủ]/i);
});
