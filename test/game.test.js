import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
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

test('lọc họ riêng trong danh sách offline và cache, giữ từ có nghĩa thông thường', async () => {
  const store = new Store(':memory:');
  const words = loadWords();
  const dict = new Dictionary({
    words, store, online: async () => assert.fail('Danh sách đã đủ để kết luận'),
  });
  for (const word of ['albee', 'chumley']) {
    assert.ok(!words.en.all.includes(word));
    store.saveOnline('en', word, true);
    assert.equal(await dict.check('g', 'en', word), false);
  }
  assert.equal(dict.hasNext('g', 'en', 'solo', (word) => word !== 'albee'), false);
  for (const word of ['rose', 'smith']) assert.equal(await dict.check('g', 'en', word), true);
  dict.add('g', 'en', 'albee');
  assert.equal(await dict.check('g', 'en', 'albee'), true);
  store.close();
});

test('tránh xử thắng sớm, lưu đường nối online và nguồn cho lượt kế tiếp', async () => {
  const { game, store, dict } = setup();
  const url = 'https://vi.wiktionary.org/wiki/ro%20r%C3%B3';
  dict.online.findNext = async (lang, first, blocked) => {
    assert.equal(lang, 'vi');
    assert.equal(first, 'ro');
    assert.ok(blocked('rủi ro'));
    return { word: 'ro ró', url };
  };
  store.startRound('c', 'g', 'vi', 'may rủi');
  assert.equal((await play(game, 'a', 'rủi ro')).result, 'ok');
  assert.equal(store.onlineSource('vi', 'ro ró'), url);
  assert.equal(await dict.check('g', 'vi', 'ro ró'), true);
});

test('lỗi kiểm tra đường nối không làm mất lượt, cộng xu hoặc đếm đuôi hai lần', async () => {
  const { game, store, dict } = setup();
  store.startRound('c', 'g', 'en', 'apple');
  const coins = store.coins('g', 'a');
  dict.online.findNext = async () => null;
  assert.partialDeepStrictEqual(await play(game, 'a', 'egg'), { result: 'unsure', reason: 'next' });
  assert.equal(store.coins('g', 'a'), coins);
  assert.equal(store.game('c').current, 'apple');
  assert.equal(store.tailCount('c', 'en', 'egg'), 0);
  dict.online.findNext = async () => false;
  assert.equal((await play(game, 'a', 'egg')).result, 'win');
  assert.equal(store.top('g', 'en')[0].points, 1);
});

test('mở lại ván trong lúc tìm đường thì bỏ qua lượt cũ', async () => {
  const { game, store, dict } = setup();
  store.startRound('c', 'g', 'en', 'apple');
  dict.online.findNext = async () => {
    game.stop('c');
    game.start('c', 'g', 'vi');
    return false;
  };
  const results = await Promise.all([play(game, 'a', 'egg'), play(game, 'b', 'may rủi')]);
  assert.deepEqual(results, [null, null]);
  assert.equal(store.game('c').lang, 'vi');
  assert.deepEqual(store.top('g', 'en'), []);
  assert.deepEqual(store.top('g', 'vi'), []);
});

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
  assert.partialDeepStrictEqual(await play(game, 'a', 'rủi ro'), { result: 'bad', reason: 'link' });
  assert.partialDeepStrictEqual(await play(game, 'a', 'may ruir'), { result: 'bad', reason: 'unknown' });
  await play(game, 'a', 'may rủi');
  assert.partialDeepStrictEqual(await play(game, 'a', 'rủi ro'), { result: 'bad', reason: 'twice' });
});
test('từ đã dùng bị từ chối, kể cả khác cách bỏ dấu', async () => {
  const { game, store } = setup();
  store.startRound('c', 'g', 'vi', 'hoà bình');
  assert.equal((await play(game, 'a', 'bình hoà')).result, 'ok');
  assert.partialDeepStrictEqual(await play(game, 'b', 'hòa bình'), { result: 'bad', reason: 'used' });
});
test('tin thường hoặc kênh không có ván thì bỏ qua', async () => {
  const { game } = setup();
  assert.equal(await play(game, 'a', 'may rủi'), null);
  game.start('c', 'g', 'vi');
  assert.equal(await play(game, 'a', 'chào cả nhà nhé'), null);
});
test('hết đường: thắng, ván mới, từ vừa dùng vẫn bị khoá', async () => {
  const { game, store } = setup();
  game.start('c', 'g', 'vi');
  await play(game, 'a', 'may rủi');
  const r = await play(game, 'b', 'rủi ro');
  assert.equal(r.result, 'win');
  assert.equal(r.next, 'mẩy may');
  assert.equal((await play(game, 'b', 'may rủi')).reason, 'used');
  assert.equal(store.top('g', 'vi')[0].points, 1);
});
test('tiếng anh, tối thiểu 2 chữ', async () => {
  const { game } = setup(async () => true);
  game.start('c', 'g', 'en');
  assert.partialDeepStrictEqual(await play(game, 'a', 'e'), { result: 'bad', reason: 'short' });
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
  assert.partialDeepStrictEqual(await play(b.game, 'a', 'rủi ro'), { result: 'bad', reason: 'twice' });
  assert.equal(b.store.top('g', 'vi')[0].points, 1);
  b.store.close();
  rmSync(dir, { recursive: true });
});
test('từ điển thật nạp được và có từ mở đầu', async () => {
  const store = new Store(':memory:');
  const dict = new Dictionary({ words: loadWords(), store, online: async () => false });
  for (const [lang, w] of [['vi', 'may rủi'], ['vi', 'học sinh'], ['en', 'apple'], ['en', 'on'], ['en', 'is'], ['en', 'to']]) assert.equal(await dict.check('g', lang, w), true, w);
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
test('từ đã dùng mở khoá sau đúng 50 lượt, qua cả ván mới', () => {
  const { store } = setup();
  store.startRound('c', 'g', 'vi', 'mẩy may');
  store.accept(store.game('c'), 'may rủi', 'a');
  assert.equal(store.turnsToWait('c', 'may rủi'), 50);
  for (let i = 1; i <= 49; i++) store.accept(store.game('c'), `từ ${i}`, 'a');
  assert.equal(store.turnsToWait('c', 'may rủi'), 1);
  assert.equal(store.turnsToWait('d', 'may rủi'), 0);
  store.startRound('c', 'g', 'vi', 'hoà bình');
  assert.equal(store.turnsToWait('c', 'may rủi'), 0);
  store.accept(store.game('c'), 'may rủi', 'a');
  assert.equal(store.turnsToWait('c', 'may rủi'), 50);
});
test('mở ván mới tránh từ vừa dùng', () => {
  const { game, store, dict } = setup();
  dict.langs.vi.starts = ['mẩy may', 'bình hoà'];
  store.startRound('c', 'g', 'vi', 'mẩy may');
  for (let i = 0; i < 5; i++) {
    store.removeGame('c');
    store.startRound('c', 'g', 'vi', 'mẩy may');
    assert.equal(game.start('c', 'g', 'vi').word, 'bình hoà');
  }
});
test('mở được database cũ chưa có cột turn', () => {
  const dir = mkdtempSync(join(tmpdir(), 'noitu-'));
  const p = join(dir, 'old.db');
  const old = new DatabaseSync(p);
  old.exec(`CREATE TABLE online (lang TEXT, word TEXT, found INTEGER, at INTEGER, PRIMARY KEY (lang, word)) WITHOUT ROWID;
    INSERT INTO online VALUES ('en', 'october', 0, ${Date.now()}), ('en', 'yandere', 1, 0), ('vi', 'may xyz', 0, ${Date.now()})`);
  old.exec("CREATE TABLE used (channel_id TEXT NOT NULL, word TEXT NOT NULL, PRIMARY KEY (channel_id, word)) WITHOUT ROWID; INSERT INTO used VALUES ('c', 'may rủi')");
  old.close();
  const store = new Store(p);
  assert.equal(store.onlineResult('en', 'october'), undefined);
  assert.equal(store.onlineResult('en', 'yandere'), undefined);
  assert.equal(store.onlineResult('vi', 'may xyz'), false);
  store.saveOnline('en', 'october', true, 'https://en.wiktionary.org/wiki/October#English');
  assert.equal(store.onlineSource('en', 'October'), 'https://en.wiktionary.org/wiki/October#English');
  assert.equal(store.turnsToWait('c', 'may rủi'), 50);
  store.startRound('c', 'g', 'vi', 'mẩy may');
  assert.equal(store.turnsToWait('c', 'may rủi'), 49);
  store.saveTurnSource('message', 'en', 'october', 'online');
  store.close();
  const reopened = new Store(p);
  assert.equal(reopened.onlineResult('en', 'october'), true);
  assert.equal(reopened.turnSource('message').word, 'october');
  reopened.close();
  rmSync(dir, { recursive: true });
});
test('tiếng anh: chữ cuối xuất hiện lần thứ 10 thì thắng, ván mới đếm lại', async () => {
  const { game, store } = setup(async () => true);
  store.startRound('c', 'g', 'en', 'apple');
  for (let i = 2; i <= 9; i++) {
    const r = await play(game, `u${i}`, `e${'x'.repeat(i)}e`);
    assert.partialDeepStrictEqual(r, { result: 'ok', count: i });
  }
  // sai thì không tăng
  assert.partialDeepStrictEqual(await play(game, 'z', 'dog'), { result: 'bad', reason: 'link' });
  assert.equal(store.tailCount('c', 'en', 'apple'), 9);
  assert.partialDeepStrictEqual(await play(game, 'z', 'eagle'), { result: 'win', byCount: true, count: 10 });
  assert.equal(store.tailCount('c', 'en', store.game('c').current), 1);
  store.removeGame('c');
  assert.equal(store.tailCount('c', 'en', 'apple'), 0);
});
test('tiếng anh: mỗi chữ cuối đếm riêng, không cần liên tiếp', async () => {
  const { game, store, dict } = setup(async () => true);
  dict.add('g', 'en', 'ocean'); // để ván không hết từ sớm
  store.startRound('c', 'g', 'en', 'hello');
  assert.equal((await play(game, 'a', 'orange')).count, 1);
  assert.equal((await play(game, 'b', 'ego')).count, 2);
  assert.equal((await play(game, 'a', 'onto')).count, 3);
});
test('tiếng việt không đếm đuôi', async () => {
  const { game } = setup();
  game.start('c', 'g', 'vi');
  assert.equal((await play(game, 'a', 'may rủi')).count, undefined);
  assert.equal((await play(game, 'b', 'may mắn')).count, undefined);
});
