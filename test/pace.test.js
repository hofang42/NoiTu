import test from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../src/pace.js';
import { TaiXiu } from '../src/taixiu.js';
import { Store } from '../src/store.js';

test('tắt bot giữa lúc mở xúc xắc: lật nốt ngay, tin cuối có tổng kết', async () => {
  const store = new Store(':memory:');
  const pace = new Pace();
  const edits = [];
  let fire;
  const game = new TaiXiu({ store, post: async () => 'm', edit: async (c, id, m) => { edits.push(m); }, setTimer: (fn) => { fire = fn; }, clearTimer: () => {}, sleep: pace.sleep, track: pace.track });
  await game.open('c', 'g');
  store.bcBet({ channelId: 'c', messageId: 'm', userId: 'a', animal: 'tai', amount: 1000, now: 0, kind: 'tx' });
  fire();
  await new Promise(setImmediate);
  const started = Date.now();
  await pace.finish();
  assert.ok(Date.now() - started < 1000);
  assert.match(edits.at(-1).embeds[0].data.title, /Tổng kết/);
  assert.match(edits.at(-1).embeds[0].data.description, /<@a>/);
});
test('tắt bot: Discord không trả lời thì vẫn tắt đúng hạn', async () => {
  const pace = new Pace();
  await pace.finish(); // không có ván nào
  pace.track(new Promise(() => {}));
  pace.track(Promise.reject(new Error('gone'))).catch(() => {});
  const started = Date.now();
  await pace.finish(50);
  assert.ok(Date.now() - started < 1000);
});
