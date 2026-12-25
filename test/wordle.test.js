import test from 'node:test';
import assert from 'node:assert/strict';
import { handleGames } from '../src/bot.js';
import { START_COINS } from '../src/economy.js';
import { EN_T, VI } from '../src/lang.js';
import { Dictionary, loadWords } from '../src/dictionary.js';
import { ROOM_DAILY, ROOM_HELP_COINS, ROOM_TRIES, ROOM_WAIT_MS, ROOM_WIN_COINS, WORDLE_COINS, Wordle, loadAnswers, paint, plain } from '../src/wordle.js';
import { ids, say, setup as bot } from './hb-helpers.js';

const DAY = 24 * 3600_000;
function setup() {
  const d = bot();
  d.wordle = new Wordle({ ...d, answers: { vi: ['học sinh'], en: ['apple'] } });
  return d;
}
/** Bấm nút hoặc gửi ô nhập như Discord. */
async function act(d, kind, customId, word, user = 'a') {
  const out = {};
  await handleGames({
    inGuild: () => true, guildId: 'g', channelId: 'c', user: { id: user }, customId, commandName: kind === 'command' ? 'wordle' : undefined,
    isChatInputCommand: () => kind === 'command', isButton: () => kind === 'button', isStringSelectMenu: () => false, isModalSubmit: () => kind === 'modal',
    fields: { getTextInputValue: (n) => { assert.equal(n, 'word'); return word; } },
    reply: async (m) => { assert.ok(m.flags || customId === 'wd:new'); out.view = m; }, update: async (m) => { out.view = m; },
    showModal: async (m) => { out.modal = m.toJSON(); }, followUp: async (m) => { assert.equal(m.flags, undefined); out.shared = m; },
  }, d);
  out.text = out.view?.content ?? out.view?.embeds[0].data.description;
  return out;
}
const day = '2026-12-25';

test('đoán từ: tô màu đúng khi chữ lặp', () => {
  assert.equal(plain(' Học  Sinh '), 'hocsinh');
  assert.equal(plain('Đường phố'), 'duongpho');
  assert.equal(paint('hocsinh', 'hocsinh').join(''), '🟩'.repeat(7));
  assert.equal(paint('eagle', 'apple').join(''), '⬛🟨⬛🟩🟩');
  assert.equal(paint('ppppp', 'apple').join(''), '⬛🟩🟩⬛⬛');
  assert.equal(paint('llama', 'level').join(''), '🟩🟨⬛⬛⬛');
});
test('đoán từ: danh sách đáp án hợp lệ, có trong từ điển, không trùng', () => {
  const dict = new Dictionary({ words: loadWords(), store: {}, online: async () => false });
  const { vi, en } = loadAnswers();
  assert.ok(vi.length > 300 && en.length > 300);
  for (const w of vi) { assert.ok(dict.has('vi', w), w); assert.match(plain(w), /^[a-z]{6,8}$/, w); }
  for (const w of en) { assert.ok(dict.has('en', w), w); assert.match(w, /^[a-z]{5}$/, w); }
  for (const list of [vi, en]) assert.equal(new Set(list.map(plain)).size, list.length);
});
test('đoán từ: mỗi server một thứ tự, đi hết danh sách mới lặp, khởi động lại không đổi', () => {
  const d = bot();
  const first = d.wordle.answerOf('g', 'vi');
  assert.equal(new Wordle(d).answerOf('g', 'vi'), first);
  const a = []; const b = [];
  for (let i = 0; i < 40; i++) { a.push(d.wordle.answerOf('g', 'vi')); b.push(d.wordle.answerOf('g2', 'vi')); d.clock.t += DAY; }
  assert.equal(new Set(a).size, 40);
  assert.notDeepEqual(a, b);
  assert.notEqual(new Wordle(bot()).seed, d.wordle.seed);
});
test('đoán từ: chơi trọn ván, riêng tư, thưởng một lần', async () => {
  const d = setup();
  const invite = await say(d, 'a', 'hbwordle daily');
  assert.deepEqual(ids(invite.last), ['wd:play']);
  assert.match((await act(d, 'button', 'wd:play')).text, /7 chữ cái[\s\S]*Còn \*\*6\*\* lượt/);
  const { modal } = await act(d, 'button', `wd:guess:${day}`);
  assert.equal(modal.custom_id, `wd:word:${day}`);
  assert.ok(modal.components[0].components[0].label.length <= 45);
  const send = (w, user) => act(d, 'modal', `wd:word:${day}`, w, user);
  assert.match((await send('may rủi')).text, /cần đúng 7 chữ cái[\s\S]*/);
  assert.match((await send('abc defg')).text, /không có trong từ điển/);
  const wrong = await send('sinh học');
  assert.equal(wrong.shared, undefined);
  assert.match(wrong.text, /🇸 🇮 🇳 🇭 🇭 🇴 🇨\n(?:🟨 ){5}🟨 🟨[\s\S]*Còn \*\*5\*\*/);
  assert.match((await send('SINH hoc')).text, /đã được đoán/);
  const won = await send('hoc sinh');
  assert.match(won.text, /Đúng rồi! Từ hôm nay là \*\*học sinh\*\*/);
  assert.deepEqual(won.view.components, []);
  assert.match(won.shared.content, /25\/12\*\* · <@a> \*\*2\/6\*\* · \+2\.000/);
  assert.doesNotMatch(won.shared.content, /học|hoc|🇭/i);
  assert.equal(d.store.coins('g', 'a'), START_COINS + WORDLE_COINS[1]);
  const again = await send('sinh hoc');
  assert.equal(again.shared, undefined);
  assert.equal(d.store.coins('g', 'a'), START_COINS + WORDLE_COINS[1]);
  assert.match((await act(d, 'command')).text, /Từ mới có lúc 0 giờ/);
  assert.match((await act(d, 'button', 'wd:play', '', 'b')).text, /Còn \*\*6\*\*/);
});
test('đoán từ: chuỗi ngày thắng, bỏ ngày thì đếm lại, bảng hôm qua tự đổi', async () => {
  const d = setup();
  const win = () => d.wordle.guess('g', 'a', 'vi', 'học sinh');
  assert.deepEqual([win().streak, (d.clock.t += DAY, win().coins)], [1, WORDLE_COINS[0] + 100]);
  d.clock.t += DAY;
  assert.match((await act(d, 'modal', `wd:word:${day}`, 'học sinh')).text, /sang ngày mới/);
  assert.equal(d.wordle.today('g', 'a', 'vi').guesses.length, 0);
  d.clock.t += DAY;
  assert.equal(win().streak, 1);
});
test('đoán từ: hết 6 lượt thì lộ đáp án, đổi ngôn ngữ giữa chừng không có ván thứ hai', () => {
  const d = setup();
  for (const w of ['eagle']) assert.equal(d.wordle.guess('g', 'a', 'en', w).error, undefined);
  assert.equal(d.wordle.today('g', 'a', 'vi').lang, 'en');
  d.dict.langs.en.keys = new Set(['aaaaa', 'bbbbb', 'ccccc', 'ddddd', 'fffff', 'eagle']);
  let r;
  for (const w of ['aaaaa', 'bbbbb', 'ccccc', 'ddddd', 'fffff']) r = d.wordle.guess('g', 'a', 'en', w);
  assert.equal(r.coins, 0);
  assert.equal(d.wordle.guess('g', 'a', 'en', 'apple').error, 'over');
  assert.match(d.wordle.view('g', 'a', VI).embeds[0].data.description, /Hết lượt. Từ hôm nay là \*\*apple/);
  const shown = JSON.stringify([d.wordle.view('g', 'a', EN_T), d.wordle.view('g', 'z', EN_T), d.wordle.invite(EN_T), d.wordle.share('a', r, EN_T)]);
  assert.doesNotMatch(shown, /[ăâđêôơưạảấầẩậắằẵặẹẻẽếềểệỉịọỏốồổộớờởợụủứừửữựỳỵ]/i);
  assert.match(shown, /X\/6/);
});
test('đoán từ: đoán đúng sát 0 giờ vẫn được thưởng', () => {
  const d = setup();
  const times = [d.clock.t, d.clock.t + DAY];
  d.wordle.now = () => (times.length > 1 ? times.shift() : times[0]);
  assert.equal(d.wordle.guess('g', 'a', 'vi', 'học sinh').coins, WORDLE_COINS[0]);
  assert.equal(d.store.coins('g', 'a'), START_COINS + WORDLE_COINS[0]);
});
test('bảng chung: nhiều người cùng đoán, khởi động lại vẫn tiếp, thưởng cả người góp lượt', async () => {
  const d = setup();
  const opened = await say(d, 'a', 'hbwordle');
  const [button] = ids(opened.last);
  assert.match(button, /^wd:room:/);
  const { modal } = await act(d, 'button', button, '', 'b');
  const send = (word, user) => act(d, 'modal', modal.custom_id, word, user);
  const first = await send('sinh học', 'a');
  assert.match(first.text, /<@a>[\s\S]*còn \*\*7\*\*/);
  assert.equal(first.view.flags, undefined);
  assert.match((await send('học sinh', 'a')).text, /Nhường người khác/);
  assert.ok((await send('sinh học', 'b')).view.flags);
  d.wordle = new Wordle({ ...d, answers: { vi: ['học sinh'], en: ['apple'] } });
  assert.deepEqual(ids((await say(d, 'c', 'hbwordle')).last), [button]);
  const won = await send('hoc sinh', 'b');
  assert.match(won.text, /<@b> đoán ra rồi! Đáp án là \*\*học sinh\*\*/);
  assert.deepEqual(ids(won.view), ['wd:new']);
  assert.equal(d.store.coins('g', 'b'), START_COINS + ROOM_WIN_COINS);
  assert.equal(d.store.coins('g', 'a'), START_COINS + ROOM_HELP_COINS);
  assert.match((await send('hoc sinh', 'c')).text, /đã xong/);
  assert.match((await act(d, 'button', button)).text, /đã xong/);
  assert.notDeepEqual(ids((await act(d, 'button', 'wd:new')).view), [button]);
});
test('bảng chung: chơi một mình được, hết lượt, giới hạn thưởng, dừng, không trùng từ của ngày', async () => {
  const d = setup();
  d.wordle.answers.vi = ['học sinh', 'may rủi'];
  assert.notEqual(d.wordle.openRoom('c', 'g', 'a').answer, d.wordle.answerOf('g', 'vi'));
  assert.match((await say(d, 'b', 'hbwordle stop')).replies[0], /Chỉ người mở/);
  assert.match((await say(d, 'a', 'hbwordle stop')).replies[0], /Đáp án là/);
  assert.match((await say(d, 'a', 'hbwordle stop')).replies[0], /không có ván/);
  d.wordle.answers.vi = ['học sinh'];
  for (let i = 0; i < ROOM_DAILY + 1; i++) d.wordle.guessRoom('c', d.wordle.openRoom('c', 'g', 'a').id, 'a', 'học sinh');
  assert.equal(d.store.coins('g', 'a'), START_COINS + ROOM_DAILY * ROOM_WIN_COINS);
  d.store.setLang('g', 'en');
  const words = [...'bcdfghij'].map((c) => c.repeat(5));
  d.dict.langs.en.keys = new Set(words);
  const room = d.wordle.openRoom('c', 'g', 'a');
  let r;
  for (const word of words) { r = d.wordle.guessRoom('c', room.id, 'a', word); assert.equal(r.error, undefined); d.clock.t += ROOM_WAIT_MS; }
  assert.equal(words.length, ROOM_TRIES);
  assert.ok(r.over && !r.won && !r.paid.length);
  assert.equal(d.wordle.room('c'), null);
  assert.match(d.wordle.roomView(r.room, EN_T, r).embeds[0].data.description, /Out of guesses. The answer is \*\*apple/);
});
