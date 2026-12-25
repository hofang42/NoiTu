import test from 'node:test';
import assert from 'node:assert/strict';
import { START_COINS } from '../src/economy.js';
import { TRIVIA_DAILY, TRIVIA_KINDS, Trivia, loadTrivia } from '../src/trivia.js';
import { ids, press, say, setup as bot } from './hb-helpers.js';

const bank = Array.from({ length: 20 }, (_, i) => ({ kind: i % 2 ? 'emoji' : 'general', ask: `q${i}`, right: `r${i}`, wrong: [`x${i}`, `y${i}`, `z${i}`] }));
function setup() {
  const d = bot();
  d.trivia = new Trivia({ ...d, bank });
  return d;
}
const last = (d) => d.posts.findLast((p) => p.components?.length);
/** Nút của đáp án đúng hoặc sai trong câu đang hỏi. */
const button = (d, right = true) => {
  const lines = last(d).embeds[0].data.description.split('\n').filter((l) => /^\*\*[A-D]\./.test(l));
  return ids(last(d))[lines.findIndex((l) => / r\d+$/.test(l) === right)];
};
const next = (d) => d.timers.at(-1)();

test('đố vui: bộ câu hỏi hợp lệ', () => {
  const list = loadTrivia();
  assert.ok(list.length >= 150);
  assert.equal(new Set(list.map((q) => q.ask)).size, list.length);
  for (const q of list) {
    assert.ok(TRIVIA_KINDS.includes(q.kind), q.ask);
    assert.equal(new Set([q.right, ...q.wrong].map((x) => x?.trim().toLowerCase())).size, 4, q.ask);
    assert.ok([q.ask, q.right, ...q.wrong].every((x) => x && x === x.trim()), q.ask);
    if (q.kind === 'proverb') assert.match(q.ask, /…/);
  }
});
test('đố vui: chọn một lần, hết giờ mới lộ đáp án, trả xu và thưởng người thắng', async () => {
  const d = setup();
  await say(d, 'a', 'hbtrivia');
  assert.match((await say(d, 'b', 'hbtrivia')).replies[0], /đang đố vui/);
  assert.doesNotMatch(JSON.stringify(last(d).components), /r\d/);
  for (let n = 1; n <= 5; n++) {
    assert.match(last(d).embeds[0].data.title, new RegExp(`Câu ${n}/5`));
    assert.match((await press(d, 'a', button(d))).whisper.content, /Đã chọn/);
    assert.match((await press(d, 'a', button(d, false))).whisper.content, /không đổi được/);
    await press(d, 'b', button(d, n > 1));
    const old = button(d);
    d.clock.t += 15_000;
    await next(d);
    assert.match((await press(d, 'c', old)).whisper.content, /hết giờ/);
    const shown = d.edits.at(-1)[1];
    assert.match(shown.embeds[0].data.description, n > 1 ? /✅ r\d+[\s\S]*⚡ <@a> \+200, <@b> \+150/ : /⚡ <@a> \+200$/);
    assert.ok(shown.components[0].components.every((b) => b.data.disabled));
    if (n < 5) await next(d);
  }
  assert.match(d.posts.at(-1).content, /1\. <@a>: 5 câu, 1\.000[\s\S]*2\. <@b>: 4 câu, 600[\s\S]*<@a> thắng trận/);
  assert.equal(d.store.coins('g', 'a'), START_COINS + 1_000 + 500);
  assert.equal(d.trivia.active('c'), false);
});
test('đố vui: hai câu liền không ai trả lời thì tự dừng, không có thưởng thắng trận', async () => {
  const d = setup();
  await say(d, 'a', 'hbtrivia 10');
  await next(d); await next(d); await next(d);
  assert.equal(d.trivia.active('c'), false);
  assert.match(d.posts.at(-1).content, /Không ai trả lời đúng/);
});
test('đố vui: chọn loại, dừng, tham số sai', async () => {
  const d = setup();
  for (const bad of ['hbtrivia 0', 'hbtrivia 16', 'hbtrivia abc', 'hbtrivia 5 5']) assert.match((await say(d, 'a', bad)).replies[0], /Các loại/);
  await say(d, 'a', 'hbtrivia 3 emoji');
  assert.match(last(d).embeds[0].data.title, /Đuổi hình.*1\/3/);
  assert.match((await say(d, 'b', 'hbtrivia stop')).replies[0], /Chỉ người mở/);
  const stale = button(d);
  await say(d, 'a', 'hbtrivia stop');
  assert.match(d.edits.at(-1)[1].embeds[0].data.description, /✅[\s\S]*Đã dừng/);
  assert.match((await press(d, 'a', stale)).whisper.content, /hết giờ/);
  assert.match((await say(d, 'a', 'hbtrivia stop')).replies[0], /không có trận/);
  assert.equal(d.timers.at(-1), null);
});
test('đố vui: quá hạn mức trong ngày thì vẫn chơi nhưng không có xu', async () => {
  const d = setup();
  d.progress.bump('g', 'a', 'dovui', d.clock.t, TRIVIA_DAILY);
  await say(d, 'a', 'hbtrivia 1');
  await press(d, 'a', button(d));
  await next(d);
  assert.equal(d.store.coins('g', 'a'), START_COINS);
  assert.match(d.posts.at(-1).content, /<@a>: 1 câu, 0/);
});
test('đố vui: hỏi hết bộ câu hỏi mới lặp lại', async () => {
  const d = setup();
  const seen = [];
  for (let i = 0; i < bank.length; i++) { await d.trivia.start('c', 'g', { rounds: 1 }); seen.push(last(d).embeds[0].data.description.split('\n')[0]); await next(d); }
  assert.equal(new Set(seen).size, bank.length);
});
test('đố vui: mất mạng lúc lộ đáp án thì trận vẫn chạy tiếp', async () => {
  const d = setup();
  await d.trivia.start('c', 'g', { rounds: 3 });
  await press(d, 'a', button(d));
  const { post } = d.trivia;
  d.trivia.edit = async () => { throw new Error('gone'); };
  d.trivia.post = async () => { throw new Error('gone'); };
  await next(d);
  d.trivia.post = post;
  await next(d);
  assert.match(last(d).embeds[0].data.title, /2\/3/);
});
test('đố vui: khung tiếng Anh', async () => {
  const d = setup();
  d.store.setLang('g', 'en');
  await say(d, 'a', 'hbtrivia 1');
  const picked = await press(d, 'a', button(d));
  await next(d);
  assert.doesNotMatch(JSON.stringify([d.posts, d.edits, picked]), /[ăâđêôơưạảấầẩậắằẵặẹẻẽếềểệỉịọỏốồổộớờởợụủứừửữựỳỵ]/i);
});
test('đố vui: Discord gửi câu hỏi chậm thì vẫn đủ giờ trả lời', async () => {
  const d = setup();
  const { post } = d.trivia;
  d.trivia.post = async (...a) => { d.clock.t += 14_000; return post(...a); };
  await d.trivia.start('c', 'g', { owner: 'a' });
  d.clock.t += 10_000;
  const [first] = d.posts[0].components[0].toJSON().components;
  assert.match(d.trivia.pick(first.custom_id, 'c', 'a', (s, ...x) => (Array.isArray(s) ? String.raw({ raw: s }, ...x) : s)), /Đã chọn/);
});
