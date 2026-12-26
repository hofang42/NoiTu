import test from 'node:test';
import assert from 'node:assert/strict';
import { Countdown, TICK_MS } from '../src/countdown.js';
import { BauCua } from '../src/baucua.js';
import { card } from '../src/card.js';
import { EN_T, VI } from '../src/lang.js';

function setup(t = VI) {
  const clock = { t: 1_000_000 };
  const timers = [];
  const sent = [];
  let gate = null;
  let fail = false;
  let n = 0;
  const waits = [];
  const counter = new Countdown({ now: () => clock.t, setTimer: (fn, ms) => { timers.push(fn); waits.push(ms); assert.ok(ms > 0 && ms <= TICK_MS); } });
  const raw = {
    post: async (c, view) => { sent.push(['post', view]); return `m${++n}`; },
    edit: async (c, id, view) => { sent.push([id, view]); if (gate) await gate; if (fail) throw new Error('gone'); },
  };
  const d = { clock, timers, sent, waits, ...counter.wrap(raw, () => t), hold: (p) => { gate = p; }, fail: (x) => { fail = x; } };
  d.tick = async (ms = waits.at(-1)) => { clock.t += ms; const list = timers.splice(0); await Promise.all(list.map((f) => f())); };
  return d;
}
const view = (d, seconds, text = 'Lắc') => ({ content: `${text} <t:${Math.ceil((d.clock.t + seconds * 1000) / 1000)}:R>.` });
const last = (d) => JSON.stringify(d.sent.at(-1)[1]);

test('đếm ngược: số giây giảm dần, hết giờ thì ngừng sửa', async () => {
  const d = setup();
  await d.post('c', view(d, 10));
  assert.match(last(d), /Lắc sau \*\*10 giây\*\*\./);
  for (let i = 0; i < 12; i++) await d.tick();
  const shown = d.sent.map(([, v]) => Number(/\*\*(\d+)/.exec(v.content)[1]));
  assert.deepEqual(shown.slice(-5), [5, 4, 3, 2, 1]); // những giây cuối đếm từng số
  assert.deepEqual(shown.slice(0, 3), [10, 8, 6]);
  assert.ok(shown.length <= 8);
  assert.equal(d.timers.length, 0);
});
test('đếm ngược: tin thường và mốc xa giữ nguyên, server tiếng Anh thì hiện tiếng Anh', async () => {
  const d = setup(EN_T);
  const plain = { content: 'xin chào' };
  await d.post('c', plain);
  assert.equal(d.sent[0][1], plain);
  const far = view(d, 300);
  await d.post('c', far);
  assert.equal(d.sent[1][1], far);
  assert.equal(d.timers.length, 0);
  await d.post('c', view(d, 5));
  assert.match(last(d), /in \*\*5s\*\*/);
});
test('đếm ngược: bảng mới thay bảng cũ, không bị nhịp đang gửi dở đè lên', async () => {
  const d = setup();
  const id = await d.post('c', view(d, 30, 'cũ'));
  let open;
  d.hold(new Promise((r) => { open = r; }));
  const ticking = d.tick();
  const done = d.edit('c', id, { content: 'kết quả' });
  await new Promise(setImmediate);
  assert.match(last(d), /cũ/); // nhịp cũ chưa xong thì chờ
  open();
  await Promise.all([ticking, done]);
  assert.match(last(d), /kết quả/);
  await d.tick();
  assert.match(last(d), /kết quả/);
  assert.equal(d.timers.length, 0);
});
test('đếm ngược: nhiều bảng trong một kênh chia nhau nhịp, tin bị xoá thì thôi', async () => {
  const d = setup();
  await d.post('c', view(d, 60, 'một'));
  await d.post('c', view(d, 60, 'hai'));
  assert.equal(d.timers.length, 1);
  await d.tick(); await d.tick(); await d.tick(); await d.tick();
  assert.deepEqual(d.sent.slice(2).map(([id]) => id).sort(), ['m1', 'm1', 'm2', 'm2']);
  d.fail(true);
  for (let i = 0; i < 8; i++) await d.tick();
  assert.equal(d.timers.length, 0);
  assert.equal(d.sent.length, 10);
});
test('đếm ngược: khung và nút thật của các trò vẫn nguyên sau khi đổi số', async () => {
  const d = setup();
  const board = new BauCua({ store: {}, now: () => d.clock.t }).board(d.clock.t + 30_000);
  await d.post('c', board);
  const got = d.sent.at(-1)[1];
  assert.match(got.embeds[0].description, /⏳ Lắc sau \*\*30 giây\*\*\./);
  assert.deepEqual(got.components, JSON.parse(JSON.stringify(board.components)));
  const boxed = card(1, [view(d, 12).content]);
  await d.post('c', boxed);
  assert.equal(d.sent.at(-1)[1].flags, boxed.flags);
  assert.match(last(d), /sau \*\*12 giây\*\*/);
});
test('đếm ngược: bot khởi động lại giữa ván cược thì vẽ lại bảng để đếm tiếp', () => {
  const edits = [];
  const rounds = [{ channel_id: 'c', guild_id: 'g', message_id: 'm', ends_at: 20_000 }, { channel_id: 'd', guild_id: 'g', message_id: 'n', ends_at: 5_000 }];
  new BauCua({ store: { bcRounds: () => rounds, lang: () => 'vi' }, now: () => 10_000, setTimer: () => 1, clearTimer: () => {},
    edit: async (...args) => { edits.push(args); } }).resume();
  assert.deepEqual(edits.map(([c, m]) => [c, m]), [['c', 'm']]); // ván đã hết giờ thì để lúc trả thưởng tự khoá bảng
  assert.match(edits[0][2].embeds[0].data.description, /<t:20:R>/);
});
test('đếm ngược: giây cuối mà kênh có hai bảng, hoặc Discord chậm, thì giữ nhịp 2 giây', async () => {
  const two = setup();
  await two.post('c', view(two, 5));
  await two.post('c', view(two, 5));
  await two.tick();
  assert.equal(two.waits.at(-1), TICK_MS);
  const slow = setup();
  const id = await slow.post('c', view(slow, 5));
  let open;
  slow.hold(new Promise((r) => { open = r; }));
  const ticking = slow.tick();
  await new Promise(setImmediate);
  slow.clock.t += 900;
  open();
  await ticking;
  assert.equal(slow.sent.at(-1)[0], id);
  assert.equal(slow.waits.at(-1), TICK_MS);
});
