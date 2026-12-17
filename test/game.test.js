import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/store.js';
import { Dictionary, loadWords } from '../src/dictionary.js';
import { Game } from '../src/game.js';

const WORDS = {
  vi: { all: ['mẩy may', 'may rủi', 'may mắn', 'rủi ro', 'hoà bình', 'bình hoà', 'hoà nhã'], starts: ['mẩy may'] },
  en: { all: ['apple', 'eagle', 'egg', 'ape'], starts: ['apple'] },
};
function setup(online = async () => false, path = ':memory:') {
  const store = new Store(path);
  const dict = new Dictionary({ words: WORDS, store, online });
  return { store, dict, game: new Game({ store, dict }) };
}
const play = (game, user, text, ch = 'c') => game.play({ channelId: ch, userId: user, text });

test('nối đúng được tick, điểm +1', async () => {
  const { game, store } = setup();
  assert.equal(game.start('c', 'g', 'vi').word, 'mẩy may');
  assert.equal((await play(game, 'a', 'May rủi')).result, 'ok');
  assert.equal(store.game('c').current, 'may rủi');
  assert.deepEqual(store.top('g', 'vi').map((r) => [r.user_id, r.points]), [['a', 1]]);
});
test('các trường hợp sai', async () => {
  const { game } = setup();
  game.start('c', 'g', 'vi');
  assert.deepEqual(await play(game, 'a', 'rủi ro'), { result: 'bad', reason: 'link' });
  assert.deepEqual(await play(game, 'a', 'may ruir'), { result: 'bad', reason: 'unknown' });
  await play(game, 'a', 'may rủi');
  assert.deepEqual(await play(game, 'a', 'rủi ro'), { result: 'bad', reason: 'twice' });
});
test('từ đã dùng bị từ chối, kể cả khác cách bỏ dấu', async () => {
  const { game, store } = setup();
  store.startRound('c', 'g', 'vi', 'hoà bình');
  assert.equal((await play(game, 'a', 'bình hoà')).result, 'ok');
  assert.deepEqual(await play(game, 'b', 'hòa bình'), { result: 'bad', reason: 'used' });
});
test('tin thường hoặc kênh không có ván thì bỏ qua', async () => {
  const { game } = setup();
  assert.equal(await play(game, 'a', 'may rủi'), null);
  game.start('c', 'g', 'vi');
  assert.equal(await play(game, 'a', 'chào cả nhà nhé'), null);
});
test('hết đường: thắng, ván mới, không giữ từ đã dùng', async () => {
  const { game, store } = setup();
  game.start('c', 'g', 'vi');
  await play(game, 'a', 'may rủi');
  const r = await play(game, 'b', 'rủi ro');
  assert.equal(r.result, 'win');
  assert.equal(r.next, 'mẩy may');
  assert.equal((await play(game, 'b', 'may rủi')).result, 'ok');
  assert.equal(store.top('g', 'vi')[0].points, 2);
});
test('tiếng anh, tối thiểu 3 chữ', async () => {
  const { game } = setup(async () => true);
  game.start('c', 'g', 'en');
  assert.deepEqual(await play(game, 'a', 'em'), { result: 'bad', reason: 'short' });
  assert.equal((await play(game, 'a', 'eagle')).result, 'ok');
});
test('tra online: nhớ kết quả, lỗi thì không nhớ', async () => {
  let calls = 0, answer = null;
  const { game } = setup(async () => { calls++; return answer; });
  game.start('c', 'g', 'vi');
  assert.equal((await play(game, 'a', 'may đo')).result, 'unsure');
  answer = false;
  assert.equal((await play(game, 'a', 'may đo')).result, 'bad');
  assert.equal((await play(game, 'a', 'may đo')).result, 'bad');
  assert.equal(calls, 2);
});
test('hai người nhắn cùng lúc được xử lý theo thứ tự', async () => {
  const { game } = setup(async () => { await new Promise((r) => setTimeout(r, 20)); return true; });
  game.start('c', 'g', 'vi');
  const [x, y] = await Promise.all([play(game, 'a', 'may rìu'), play(game, 'b', 'may rủi')]);
  // "rìu" không còn từ nối nên a thắng; ván mới lại từ "mẩy may" nên b nối được
  assert.equal(x.result, 'win');
  assert.equal(y.result, 'ok');
});
test('dừng ván khi đang tra online thì bỏ qua lượt đó', async () => {
  const { game, store } = setup(async () => { game.stop('c'); return true; });
  game.start('c', 'g', 'vi');
  assert.equal(await play(game, 'a', 'may đo'), null);
  assert.deepEqual(store.top('g', 'vi'), []);
});
test('từ tự thêm chỉ áp dụng trong server đó', async () => {
  const { game, dict } = setup();
  dict.add('g', 'vi', 'may đo');
  game.start('c', 'g', 'vi'); game.start('d', 'h', 'vi');
  assert.notEqual((await play(game, 'a', 'may đo')).result, 'bad');
  assert.equal((await play(game, 'a', 'may đo', 'd')).result, 'bad');
});
test('khởi động lại vẫn giữ ván và điểm', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'noitu-'));
  const p = join(dir, 'x.db');
  const a = setup(undefined, p);
  a.game.start('c', 'g', 'vi');
  await play(a.game, 'a', 'may rủi');
  a.store.close();
  const b = setup(undefined, p);
  assert.equal(b.store.game('c').current, 'may rủi');
  assert.deepEqual(await play(b.game, 'a', 'rủi ro'), { result: 'bad', reason: 'twice' });
  assert.equal(b.store.top('g', 'vi')[0].points, 1);
  b.store.close();
  rmSync(dir, { recursive: true });
});
test('từ điển thật nạp được và có từ mở đầu', async () => {
  const store = new Store(':memory:');
  const dict = new Dictionary({ words: loadWords(), store, online: async () => false });
  for (const [lang, w] of [['vi', 'may rủi'], ['vi', 'học sinh'], ['en', 'apple']]) assert.equal(await dict.check('g', lang, w), true, w);
  for (const lang of ['vi', 'en']) for (let i = 0; i < 50; i++) assert.ok(dict.hasNext('g', lang, dict.randomStart(lang), () => false));
});
test('20 người nhắn cùng lúc: chỉ người đầu tiên được tính', async () => {
  for (const text of ['may rủi', 'may đo']) {
    // "may đo" phải tra online, người gửi trước lại được trả lời chậm
    const { game, dict, store } = setup(async () => { await new Promise((r) => setTimeout(r, 20)); return true; });
    dict.add('g', 'vi', 'đo đạc');
    game.start('c', 'g', 'vi');
    const turns = await Promise.all(Array.from({ length: 20 }, (_, i) => play(game, `u${i}`, i % 2 ? 'may mắn' : text)));
    assert.equal(turns[0].result, 'ok');
    assert.ok(turns.slice(1).every((t) => t.result === 'bad'));
    assert.deepEqual(store.top('g', 'vi').map((r) => [r.user_id, r.points]), [['u0', 1]]);
  }
});
