import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OWN_MEANINGS, handleGames } from '../src/bot.js';
import { START_COINS } from '../src/economy.js';
import { TILE_KEYS, loadTiles } from '../src/emoji.js';
import { EN_T, VI } from '../src/lang.js';
import { Dictionary, loadWords } from '../src/dictionary.js';
import { ROOM_DAILY, ROOM_HELP_COINS, ROOM_WAIT_MS, ROOM_WIN_COINS, WORDLE_COINS, Wordle, loadAnswers, paint, plain, roomTries } from '../src/wordle.js';
import { ids, say, setup as bot, words as read } from './hb-helpers.js';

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
    reply: async (m) => { assert.ok(m.flags & 64 || customId.startsWith('wd:new')); out.view = m; }, update: async (m) => { out.view = m; },
    showModal: async (m) => { out.modal = m.toJSON(); }, followUp: async (m) => { assert.equal(m.flags, undefined); out.shared = m; },
  }, d);
  out.text = out.view && (out.view.content ?? read(out.view));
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
  const { vi, en, long } = loadAnswers();
  assert.ok(vi.length > 300 && en.length > 300);
  for (const w of vi) { assert.ok(dict.has('vi', w), w); assert.match(plain(w), /^[a-z]{6,8}$/, w); }
  for (const w of en) { assert.ok(dict.has('en', w), w); assert.match(w, /^[a-z]{5}$/, w); }
  for (const w of long) { assert.ok(dict.has('en', w), w); assert.match(w, /^[a-z]{6,7}$/, w); }
  for (const n of [6, 7]) assert.ok(long.filter((w) => w.length === n).length > 250);
  for (const list of [vi, en, long]) assert.equal(new Set(list.map(plain)).size, list.length);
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
  assert.deepEqual(ids(won.view), ['wd:mean:vi:học sinh']);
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
  assert.match(read(d.wordle.view('g', 'a', VI)), /Hết lượt. Từ hôm nay là \*\*apple/);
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
  assert.match(first.text, /<@a>[\s\S]*còn \*\*6\*\*/);
  assert.equal(first.view.flags & 64, 0);
  assert.match((await send('học sinh', 'a')).text, /Nhường người khác/);
  assert.ok((await send('sinh học', 'b')).view.flags);
  d.wordle = new Wordle({ ...d, answers: { vi: ['học sinh'], en: ['apple'] } });
  assert.deepEqual(ids((await say(d, 'c', 'hbwordle')).last), [button]);
  const won = await send('hoc sinh', 'b');
  assert.match(won.text, /<@b> đoán ra rồi! Đáp án là \*\*học sinh\*\*/);
  assert.deepEqual(ids(won.view), ['wd:new:vi', 'wd:mean:vi:học sinh']);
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
  const words = [...'bcdfgh'].map((c) => c.repeat(5));
  d.dict.langs.en.keys = new Set(words);
  const room = d.wordle.openRoom('c', 'g', 'a');
  let r;
  for (const word of words) { r = d.wordle.guessRoom('c', room.id, 'a', word); assert.equal(r.error, undefined); d.clock.t += ROOM_WAIT_MS; }
  assert.equal(words.length, roomTries('en', 5));
  assert.ok(r.over && !r.won && !r.paid.length);
  assert.equal(d.wordle.room('c'), null);
  assert.match(read(d.wordle.roomView(r.room, EN_T, r)), /Out of guesses. The answer is \*\*apple/);
});
test('bảng chung: chọn tiếng cho từng ván, ván mới giữ tiếng đó', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbwordle en')).replies[0], /Từ tiếng Anh có \*\*5/);
  assert.equal(d.store.lang('g'), 'vi');
  assert.match((await say(d, 'b', 'hbwordle vi')).replies[0], /đang chơi dở ván \*\*English/);
  assert.equal(d.wordle.room('c').lang, 'en');
  assert.match((await say(d, 'b', 'hbwordle')).replies[0], /Từ tiếng Anh/);
  const done = await act(d, 'modal', `wd:rword:${d.wordle.room('c').id}`, 'apple');
  assert.deepEqual(ids(done.view), ['wd:new:en', 'wd:mean:en:apple']);
  assert.match((await act(d, 'button', 'wd:new:en')).text, /Từ tiếng Anh/);
  d.wordle.closeRoom('c');
  d.store.setLang('g', 'en');
  assert.match((await say(d, 'a', 'hbwordle vi')).replies[0], /Vietnamese/);
  assert.equal(d.wordle.room('c').lang, 'vi');
  d.wordle.closeRoom('c');
  assert.match((await act(d, 'button', 'wd:new')).text, /5/);
});
test('bảng đoán: chữ nằm trong ô màu, bàn phím giữ màu tốt nhất, thiếu ô thì dùng emoji thường', async () => {
  const made = [];
  const manager = (fail) => ({ fetch: async () => [], create: async ({ name, attachment }) => {
    if (name === fail) throw new Error('x');
    assert.ok(readFileSync(attachment).length < 256 * 1024);
    made.push(name);
    return { toString: () => `<:${name}:1234567890123456789>` };
  } });
  assert.equal(await loadTiles(manager('wd_ga')), null);
  made.length = 0;
  const pics = await loadTiles(manager());
  assert.equal(made.length, TILE_KEYS.length);
  const d = setup();
  d.wordle.tiles = () => pics;
  const short = (s) => s.replace(/<:wd_(\w+):\d+>/g, '[$1]');
  const { id } = d.wordle.openRoom('c', 'g', 'a');
  const r = d.wordle.guessRoom('c', id, 'a', 'sinh học');
  const text = short(read(d.wordle.roomView(r.room, VI, r)));
  assert.match(text, /\n\[ys\]\[yi\]\[yn\]\[yh\]\[yh\]\[yo\]\[yc\]  <@a>\n(?:\[empty\]{7}|(?:\[empty\])+)\n/);
  assert.equal(text.match(/\[empty\]/g).length, 7 * (roomTries('vi', 7) - 1));
  assert.match(text, /\[kq\]\[kw\][\s\S]*\[ys\]\[kd\]/);
  assert.doesNotMatch(text, /🇸|Chữ không có/);
  d.clock.t += ROOM_WAIT_MS;
  const won = d.wordle.guessRoom('c', id, 'a', 'học sinh');
  const last = short(read(d.wordle.roomView(won.room, VI, won)));
  assert.match(last, /\[gh\]\[go\]\[gc\]\[gs\]\[gi\]\[gn\]\[gh\]/);
  assert.doesNotMatch(last, /empty|\[k/);
  // Bảng dài nhất: 8 chữ, 7 lượt, tên người chơi 19 số, vẫn dưới giới hạn 4000 ký tự của Discord.
  const guesses = Array.from({ length: roomTries('vi', 7) - 1 }, () => ({ user: '1234567890123456789', word: 'abcdefgh' }));
  const full = { lang: 'vi', answer: 'ijklmnop', guesses, id: 'x' };
  assert.ok(read(d.wordle.roomView(full, VI)).length <= 4000);
  const mine = d.wordle.guess('g', 'b', 'vi', 'sinh học');
  assert.match(short(read(d.wordle.view('g', 'b', VI, '', mine.game))), /\[ys\][\s\S]*\[empty\][\s\S]*\[kq\]/);
});
test('bảng đoán: tin kiểu cũ thì đăng bảng mới thay vì sửa', async () => {
  const d = setup();
  const { id } = d.wordle.openRoom('c', 'g', 'a');
  const sent = [];
  const submit = (customId, isV2) => d.wordle.handle({
    guildId: 'g', channelId: 'c', user: { id: 'a' }, customId, isChatInputCommand: () => false, message: { flags: { has: () => isV2 } },
    fields: { getTextInputValue: () => 'sinh học' }, reply: async (m) => sent.push(['reply', m.flags & 64]), update: async () => sent.push(['update']),
  });
  await submit(`wd:rword:${id}`, false);
  await submit(`wd:word:${day}`, false);
  await submit(`wd:guess:2026-12-24`, true);
  assert.deepEqual(sent, [['reply', 0], ['reply', 64], ['update']]);
});
test('từ điển: từ thông dụng từng thiếu nay đã có, không lẫn tên riêng', () => {
  const words = loadWords();
  const dict = new Dictionary({ words, store: {}, online: async () => false });
  for (const w of ['tuôn trào', 'dâng trào', 'phun trào', 'sân trường', 'tầng thượng', 'bằng lái', 'lớp trưởng', 'thú cưng']) assert.ok(dict.has('vi', w), w);
  for (const w of ['đồng nai', 'hà giang', 'lạng sơn', 'xác xuất']) assert.ok(!dict.has('vi', w), w);
  const read = (f) => readFileSync(`data/${f}`, 'utf8').split(/\r?\n/).filter(Boolean).map((w) => w.replace('*', ''));
  const extra = read('vi-extra.txt');
  const base = new Set(read('vi.txt'));
  assert.ok(extra.length > 7000);
  assert.equal(new Set(extra).size, extra.length);
  for (const w of extra) { assert.match(w, /^\p{Ll}+ \p{Ll}+$/u); assert.ok(!base.has(w), w); }
  const known = new Set(extra);
  for (const w of [...words.vi.starts, ...words.vi.puzzles]) assert.ok(!known.has(w), w);
});
test('đoán từ: nhận từ server tự thêm, từ tra được trên mạng; mạng chậm thì nói rõ', async () => {
  const d = setup();
  const { id } = d.wordle.openRoom('c', 'g', 'a');
  const send = (w, user) => act(d, 'modal', `wd:rword:${id}`, w, user);
  const asked = [];
  let answer = false;
  d.dict.online = async (lang, word) => { asked.push(word); return answer; };
  assert.match((await send('tuôn sao')).text, /không có trong từ điển/);
  assert.deepEqual(asked, ['tuôn sao']);
  for (const w of ['tuonsao', 'tuôn', 'aa bb']) await send(w); // thiếu dấu cách hoặc sai số chữ thì không tra
  assert.equal(asked.length, 1);
  answer = null;
  assert.match((await send('tuôn sáo')).text, /Chưa tra được/);
  answer = true;
  assert.match((await send('tuôn sáo')).text, /còn \*\*6\*\*/);
  assert.equal(d.wordle.room('c').guesses.length, 1);
  d.store.addCustom('g', 'vi', 'gió lung');
  answer = false;
  await send('giolung', 'b');
  assert.equal(d.wordle.room('c').guesses.length, 2);
  // Từ của ngày cũng vậy, và server khác không dùng chung từ tự thêm.
  assert.equal(d.wordle.guess('g', 'x', 'vi', 'gió lung').error, undefined);
  assert.equal(d.wordle.guess('g2', 'x', 'vi', 'gió lung').error, 'unknown');
  d.dict.online = () => new Promise(() => {});
  const began = Date.now();
  assert.match((await act(d, 'modal', `wd:word:${day}`, 'sao tuôn')).text, /Chưa tra được/);
  assert.ok(Date.now() - began < 2_500);
});
test('bảng chung tiếng Anh: chọn 5, 6, 7 chữ cái, số lượt theo độ dài', async () => {
  const d = setup();
  Object.assign(d.wordle.answers, { en: ['apple', 'eagle'], long: ['banana', 'penguin'] });
  for (const [cmd, letters, tries] of [['en 5', 5, 6], ['en 6', 6, 6], ['7 en', 7, 7], ['7', 7, 7]]) {
    const board = (await say(d, 'a', `hbwordle ${cmd}`)).replies[0];
    assert.match(board, new RegExp(`Từ tiếng Anh có \\*\\*${letters} chữ cái[^]*còn \\*\\*${tries}\\*\\* lượt`));
    d.wordle.closeRoom('c');
  }
  for (const bad of ['en 8', 'en 4', 'vi 7']) assert.match((await say(d, 'a', `hbwordle ${bad}`)).replies[0], /5, 6 hoặc 7/);
  assert.equal(d.wordle.room('c'), null);
  const seen = new Set();
  for (const x of [0, 0.4, 0.9]) { d.wordle.random = () => x; seen.add(d.wordle.openRoom('c', 'g', 'a', 'en').answer.length); d.wordle.closeRoom('c'); }
  assert.deepEqual([...seen], [5, 6, 7]);
  // Ván mở từ bản cũ đã đoán 7 lượt: vẫn hiện được và kết thúc ở lượt kế tiếp.
  const room = d.wordle.openRoom('c', 'g', 'a', 'en', 5);
  const old = Array.from({ length: 7 }, (_, i) => ({ user: 'a', word: String.fromCharCode(98 + i).repeat(5), at: 0 }));
  d.store.db.prepare('UPDATE wordle_rooms SET guesses = ?').run(JSON.stringify(old));
  assert.match(read(d.wordle.roomView(d.wordle.room('c'), VI)), /còn \*\*1\*\* lượt/);
  const r = d.wordle.guessRoom('c', room.id, 'b', room.answer === 'apple' ? 'eagle' : 'apple');
  assert.ok(r.over && !r.won);
});
test('xem nghĩa đáp án: chỉ có nút khi ván đã xong, người đầu bấm thì cả kênh thấy, từ của ngày thì riêng tư', async () => {
  const d = setup();
  let calls = 0;
  let entries = [];
  d.dict.online.definitions = async (lang, word) => { calls++; assert.deepEqual([lang, word], ['vi', 'học sinh']); return entries; };
  const { id } = d.wordle.openRoom('c', 'g', 'a');
  assert.ok(!ids(d.wordle.roomView(d.wordle.room('c'), VI)).some((x) => x.includes('mean')));
  const done = (await act(d, 'modal', `wd:rword:${id}`, 'học sinh')).view;
  assert.deepEqual(ids(done), ['wd:new:vi', 'wd:mean:vi:học sinh']);
  const ask = async (user = 'a', message = 'm1', hidden = false) => {
    const seen = {};
    const flags = { has: (f) => hidden && f === 64 };
    await handleGames({ inGuild: () => true, guildId: 'g', channelId: 'c', user: { id: user }, message: { id: message, flags }, customId: 'wd:mean:vi:học sinh', isChatInputCommand: () => false, isButton: () => true,
      deferReply: async (m) => { seen.flags = m.flags; }, editReply: async (m) => { seen.content = m.content; } }, d);
    d.seen = seen.flags;
    return seen.content;
  };
  assert.match(await ask(), /Chưa lấy được[^]*vi\.wiktionary/); // lỗi mạng thì lần sau vẫn tra lại
  assert.equal(d.seen, undefined); // cả kênh thấy
  d.store.setLang('e', 'en');
  assert.match(await ask('e'), /No definition[^]*vi\.wiktionary/);
  entries = [{ url: 'https://vi.wiktionary.org/wiki/x', definitions: ['Trẻ em học tập ở nhà trường.'] }];
  for (const u of ['a', 'b', 'c']) {
    assert.match(await ask(u), /\*\*học sinh\*\*\n- Trẻ em học tập/);
    assert.equal(d.seen, 64); // tin này đã có người bấm
  }
  assert.equal(calls, 3);
  await ask('e', 'm2'); // tin chung thì theo ngôn ngữ của server, không theo người bấm
  assert.equal(d.seen, undefined);
  assert.equal(calls, 3);
  await ask('a', 'm3', true);
  assert.equal(d.seen, 64); // từ của ngày: người khác có thể chưa đoán
  // Từ của ngày: xong mới có nút, tin khoe ra kênh thì không vì sẽ lộ đáp án.
  const win = await act(d, 'modal', `wd:word:${day}`, 'học sinh', 'z');
  assert.deepEqual(ids(win.view), ['wd:mean:vi:học sinh']);
  assert.deepEqual(ids(win.shared), ['wd:play']);
});
test('bảng chung tiếng Việt: 7 lượt cho mọi độ dài, lượt cuối vẫn thắng được', () => {
  for (const [answer, letters] of [['may rủi', 6], ['học sinh', 7], ['sinh viên', 8]]) {
    for (const last of [answer, null]) {
      const d = setup();
      d.wordle.answers.vi = [answer];
      const words = [...'bcdfghk'].map((c) => c.repeat(letters));
      for (const w of words) d.store.addCustom('g', 'vi', w);
      const { id } = d.wordle.openRoom('c', 'g', 'a');
      const play = (w) => { d.clock.t += ROOM_WAIT_MS; return d.wordle.guessRoom('c', id, 'a', w); };
      for (const w of words.slice(0, 6)) { const r = play(w); assert.equal(r.error, undefined); assert.ok(!r.over); }
      const r = play(last ?? words[6]);
      assert.equal(r.over, true);
      assert.equal(r.won, Boolean(last));
    }
  }
});
test('nghĩa viết tay: đúng dạng, đều là đáp án, hiện ngay mà không tra mạng', async () => {
  const answers = new Set(loadAnswers().vi);
  assert.equal(OWN_MEANINGS.size, 39);
  for (const [word, text] of OWN_MEANINGS) {
    assert.ok(answers.has(word), word);
    assert.match(text, /^\p{Lu}.{15,200}\.$/u, word);
  }
  const d = setup();
  let calls = 0;
  d.dict.online.definitions = async () => { calls++; return [{ url: 'https://en.wiktionary.org/wiki/x', definitions: ['musician'] }]; };
  const ask = async (word, user) => {
    let content;
    await handleGames({ inGuild: () => true, guildId: 'g', channelId: 'c', user: { id: user }, message: { id: word, flags: { has: () => false } }, customId: `wd:mean:vi:${word}`, isChatInputCommand: () => false, isButton: () => true,
      deferReply: async () => {}, editReply: async (m) => { content = m.content; } }, d);
    return content;
  };
  assert.match(await ask('hoa sen', 'a'), /^\*\*hoa sen\*\*\n- Hoa của cây sen/);
  assert.equal(calls, 0);
});
