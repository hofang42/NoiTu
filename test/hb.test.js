import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCommand } from '../src/bot.js';
import { START_COINS } from '../src/economy.js';
import { BEASTS, FISH, FISH_ODDS, FISH_PRICES, HUNT_ODDS, PLACES, RODS, WILD_ODDS, draw, withLuck } from '../src/loot.js';
import { parseCommand } from '../src/prefix.js';
import { fight, petStats } from '../src/hunting.js';
import { claimQuests, questsOf } from '../src/quests.js';
import { scramble, vtvReward } from '../src/vtv.js';
import { WILD_GAP_MS, WILD_REST_MS } from '../src/wild.js';
import { ids, press, say, setup } from './hb-helpers.js';

const DAY = 24 * 3600_000;

test('tách lệnh hb', () => {
  assert.deepEqual(parseCommand('hbdaily'), { name: 'daily', args: [] });
  assert.deepEqual(parseCommand('HB  Daily'), { name: 'daily', args: [] });
  assert.deepEqual(parseCommand('hbcho <@12> 5k'), { name: 'cho', args: ['<@12>', '5k'] });
  assert.equal(parseCommand('hb').name, 'help');
  assert.equal(parseCommand('hb gìđó').name, 'unknown');
  for (const t of ['hbo', 'hello', 'may rủi', 'daily', '', 'hbdailyy']) assert.equal(parseCommand(t), null);
});
test('lệnh hb không bị chấm nối từ, tin thường vẫn được chấm', async () => {
  const d = setup();
  d.game.start('c', 'g', 'en');
  const r = await say(d, 'a', 'hbdaily');
  assert.deepEqual(r.reactions, []);
  assert.match(r.replies[0], /\+1\.000/);
  assert.deepEqual((await say(d, 'a', 'hbo')).reactions, ['❌']);
  assert.equal((await say(d, 'a', 'eagle')).reactions[0], '✅');
});
test('cho xu bằng hbcho', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbcho <@12> 2k', { mentions: ['12'] })).replies[0], /^(?=.*<@a>)(?=.*<@12>).*\*\*2\.000\*\*/);
  assert.equal(d.store.coins('g', '12'), START_COINS + 2000);
  assert.match((await say(d, 'a', 'hbcho <@12> 1 000', { mentions: ['12'] })).replies[0], /1\.000/);
  assert.match((await say(d, 'a', 'hbcho 2k')).replies[0], /mẫu/);
  assert.match((await say(d, 'a', 'hbcho <@99> 2k')).replies[0], /Không cho người này/);
});
test('hbbc mở bầu cua, các lệnh xem chạy được', async () => {
  const d = setup();
  assert.deepEqual((await say(d, 'a', 'hbbc')).replies, []);
  assert.match((await say(d, 'a', 'hbbc')).replies[0], /đang có ván/);
  for (const c of ['hbhelp', 'hbvi', 'hbtop', 'hbcan', 'hbtui', 'hbthu', 'hbban', 'hbban thu', 'hbban xyz', 'hb abc', 'hbnv', 'hbdi', 'hbdi xyz', 'hbdi sau', 'hbmua', 'hbmua than', 'hbmoi', 'hbmoi giun', 'hbso', 'hbkyluc', 'hbmo', 'hbhien',
    'hbbay', 'hbbay', 'hbbay nang', 'hbdoi', 'hbdoi ga', 'hbdoi `x`', 'hbdau', 'hbdau abc', 'hbtop thu', 'hbvtv 99', 'hbvtv dung']) {
    const { replies } = await say(d, 'a', c);
    assert.ok(replies[0].length > 0 && replies[0].length < 2000, c);
  }
});

test('không chơi chung kênh với nối từ', async () => {
  const d = setup();
  d.game.start('c', 'g', 'en');
  assert.match((await say(d, 'a', 'hbvtv')).replies[0], /nối từ/);
  assert.match((await say(d, 'a', 'hbmasoi')).replies[0], /nối từ/);
  d.game.stop('c');
  await say(d, 'a', 'hbvtv');
  let reply;
  await handleCommand({ isChatInputCommand: () => true, inGuild: () => true, commandName: 'noitu', channelId: 'c', guildId: 'g',
    options: { getSubcommand: () => 'start', getString: () => 'vi' }, reply: async (r) => { reply = r.content; } }, d);
  assert.match(reply, /đang chơi Vua/);
  assert.equal(d.store.game('c'), undefined);
});
test('không gửi được câu thì không khoá kênh', async () => {
  const d = setup();
  d.vtv.post = d.werewolf.post = async () => { throw new Error('thiếu quyền'); };
  await assert.rejects(d.vtv.start('c', 'g'));
  await assert.rejects(d.werewolf.open('c', 'g', { id: 'a', name: 'a' }));
  assert.equal(d.vtv.active('c') || d.werewolf.active('c'), false);
});

test('điểm danh: chuỗi, thẻ giữ chuỗi, vắng lâu thì còn một nửa', () => {
  const d = setup();
  const claim = (days = 1) => { d.clock.t += days * DAY; return d.progress.claimDaily('g', 'a', d.clock.t); };
  assert.deepEqual([claim(0).reward, claim(0).error], [1000, 'claimed']);
  for (let i = 2; i <= 7; i++) assert.equal(claim().streak, i);
  assert.equal(d.progress.stat('g', 'a', 'freeze'), 1);
  assert.equal(d.progress.stat('g', 'a', 'box'), 7);
  let r = claim(2); // vắng 1 ngày, dùng thẻ
  assert.deepEqual([r.streak, r.used, r.halved, r.freezes, r.reward], [8, 1, false, 0, 4000]);
  r = claim(2); // vắng 1 ngày, hết thẻ
  assert.deepEqual([r.streak, r.used, r.halved], [4, 0, true]);
  assert.equal(claim(100).streak, 2);
});
test('điểm danh cho biết còn bao lâu và lần tới nhận bao nhiêu', async () => {
  const d = setup(); // 10 giờ sáng ở Việt Nam
  assert.match((await say(d, 'a', 'hbdaily')).replies[0], /\+1\.000[^]*sau \*\*14 giờ 0 phút\*\*[^]*\*\*1\.500\*\*/);
  d.clock.t += 13.5 * 3600_000;
  assert.match((await say(d, 'a', 'hbdaily')).replies[0], /đã điểm danh rồi[^]*sau \*\*30 phút\*\*[^]*\*\*1\.500\*\*/);
  d.clock.t += 30 * 60_000 - 1;
  assert.match((await say(d, 'a', 'hbdaily')).replies[0], /sau \*\*1 phút\*\*/);
  d.clock.t += 1;
  assert.match((await say(d, 'a', 'hbdaily')).replies[0], /\+1\.500[^]*sau \*\*24 giờ 0 phút\*\*[^]*\*\*2\.000\*\*/);
});
test('nhiệm vụ ngày: thưởng một lần, sang ngày làm lại', () => {
  const d = setup();
  const now = d.clock.t;
  const quests = questsOf('g', now);
  assert.equal(new Set(quests.map((q) => q.key)).size, 3);
  assert.deepEqual(questsOf('g', now), quests);
  d.progress.bump('g', 'a', quests[0].key, now, quests[0].goal);
  assert.equal(claimQuests(d.progress, 'g', 'a', now).gained, 800);
  assert.equal(claimQuests(d.progress, 'g', 'a', now).gained, 0);
  for (const q of quests) d.progress.bump('g', 'a', q.key, now, q.goal);
  const r = claimQuests(d.progress, 'g', 'a', now);
  assert.deepEqual([r.gained, r.all], [1600 + 2000, true]);
  assert.equal(d.store.coins('g', 'a'), START_COINS + 4400);
  assert.ok(claimQuests(d.progress, 'g', 'a', now + DAY).list.every((q) => !q.count));
});
test('nối từ đúng được tính vào nhiệm vụ', async () => {
  const d = setup();
  d.game.start('c', 'g', 'en');
  await say(d, 'a', 'eagle');
  await say(d, 'b', 'zzz');
  assert.equal(d.progress.today('g', 'a', 'noitu', d.clock.t), 1);
  assert.equal(d.progress.today('g', 'b', 'noitu', d.clock.t), 0);
});

test('Vua Tiếng Việt: xáo chữ, đoán đúng, từ đảo, xu giảm theo thời gian', async () => {
  const d = setup();
  assert.deepEqual([...scramble('học sinh')].sort(), [...'họcsinh'].sort());
  assert.notEqual(scramble('học sinh').join(''), 'họcsinh');
  assert.deepEqual([vtvReward(0), vtvReward(30_000), vtvReward(30_000, true), vtvReward(99_999, true)], [300, 230, 180, 120]);
  await say(d, 'a', 'hbvtv');
  assert.match((await say(d, 'a', 'hbvtv')).replies[0], /đang chơi/);
  assert.deepEqual((await say(d, 'b', 'rủi ro')).replies, []);
  assert.match((await say(d, 'b', 'Học Sinh')).replies[0], /<@b> đúng rồi/);
  assert.equal(d.store.coins('g', 'b'), START_COINS + 300);
  assert.equal(d.progress.today('g', 'b', 'vtv', d.clock.t), 1);
  assert.deepEqual((await say(d, 'c', 'học sinh')).replies, []);
  await press(d, 'a', 'vtv:next');
  assert.match((await say(d, 'c', 'sinh học')).replies[0], /sinh học/);
  await say(d, 'a', 'hbvtv');
  assert.deepEqual((await say(d, 'c', 'hinh sọc')).replies, []);
  await d.timers.at(-1)();
  assert.match(d.posts.at(-1).content, /h \\_ \\_ {3}s \\_ \\_ \\_/);
  await d.timers.at(-1)();
  assert.match(d.posts.at(-1).content, /học sinh/);
  assert.equal(d.vtv.active('c'), false);
});
test('Vua Tiếng Việt: dừng ở câu cuối thì không có thưởng dẫn đầu', async () => {
  const d = setup();
  await say(d, 'a', 'hbvtv 3');
  await say(d, 'a', 'học sinh');
  await d.timers.at(-1)();
  await say(d, 'b', 'học sinh');
  await d.timers.at(-1)();
  await say(d, 'a', 'hbvtv dung');
  assert.match(d.posts.at(-1).content, /Đã dừng[\s\S]*Kết quả trận/);
  assert.equal(d.store.coins('g', 'a'), START_COINS + 300);
});
test('Vua Tiếng Việt: gửi lỗi thì trận vẫn chạy và vẫn tổng kết', async () => {
  const d = setup();
  const { post } = d.vtv;
  await say(d, 'a', 'hbvtv 2');
  d.vtv.post = async () => { throw new Error('mất mạng'); };
  await d.timers.at(-1)(); // gợi ý
  await d.timers.at(-1)(); // hết giờ câu 1
  assert.equal(d.vtv.active('c'), true);
  d.vtv.post = post;
  await d.timers.at(-1)();
  await d.vtv.guess({ channelId: 'c', content: 'học sinh', author: { id: 'a' }, reply: async () => { throw new Error('tin đã xoá'); } });
  assert.match(d.posts.at(-1).content, /1\. <@a>: 1 câu/);
});
test('Vua Tiếng Việt: trận nhiều câu, bảng điểm, thưởng người dẫn đầu', async () => {
  const d = setup();
  await say(d, 'a', 'hbvtv 3');
  await say(d, 'a', 'học sinh');
  assert.equal(d.vtv.active('c'), true);
  assert.deepEqual((await say(d, 'b', 'học sinh')).replies, []); // đang nghỉ giữa hai câu
  await d.timers.at(-1)();
  d.clock.t += 20_000;
  await say(d, 'b', 'học sinh');
  await d.timers.at(-1)();
  await say(d, 'a', 'học sinh');
  assert.match(d.posts.at(-1).content, /1\. <@a>: 2 câu, 600[\s\S]*2\. <@b>: 1 câu, 250[\s\S]*<@a> là Vua/);
  assert.equal(d.store.coins('g', 'a'), START_COINS + 1600);
  assert.equal(d.vtv.active('c'), false);
  await say(d, 'a', 'hbvtv 2');
  assert.match((await say(d, 'b', 'hbvtv dung')).replies[0], /Chỉ người mở/);
  await say(d, 'a', 'hbvtv dung');
  assert.equal(d.vtv.active('c'), false);
  await say(d, 'a', 'hbvtv 2'); // không ai giải: hết giờ từng câu rồi tự kết thúc
  for (let i = 0; i < 5; i++) await d.timers.at(-1)();
  assert.match(d.posts.at(-1).content, /Không ai giải được/);
});

test('bảng rơi đồ: mã không trùng, may mắn và cần xịn luôn có lợi', () => {
  const value = (odds) => { const sum = odds.reduce((a, b) => a + b); return odds.reduce((n, p, i) => n + p / sum * FISH_PRICES[i], 0); };
  for (const odds of [FISH_ODDS, HUNT_ODDS, WILD_ODDS]) assert.ok(Math.abs(odds.reduce((a, b) => a + b) - 100) < 1e-9);
  assert.ok(value(withLuck(FISH_ODDS, 0.3)) > value(FISH_ODDS));
  for (let i = 1; i < RODS.length; i++) assert.ok(RODS[i].catch >= RODS[i - 1].catch && RODS[i].luck > RODS[i - 1].luck);
  assert.equal(new Set([...FISH, ...BEASTS].map((x) => x.id)).size, FISH.length + BEASTS.length);
  for (const p of PLACES) for (let tier = 0; tier < 5; tier++) assert.ok(p.fish.some((f) => f.tier === tier), `${p.id} thiếu bậc ${tier}`);
  for (let tier = 0; tier < 6; tier++) assert.ok(BEASTS.some((b) => b.tier === tier));
  // Món người chơi đã có từ bản trước phải còn bán được.
  for (const id of ['ro', 'tep', 'ung', 'oc', 'chep', 'cua', 'muc', 'noc', 'bachtuoc', 'tomhum', 'rua', 'caheo', 'camap', 'cavoi', 'rong']) assert.ok(FISH.some((f) => f.id === `ca:${id}`), id);
  for (const id of ['ga', 'vit', 'chuot', 'tho', 'ech', 'meo', 'cho', 'heo', 'soc', 'cao', 'khi', 'nai', 'cu', 'ho', 'voi', 'gautruc', 'kylan', 'khunglong']) assert.ok(BEASTS.some((b) => b.key === id), id);
  assert.equal(draw(FISH, FISH_ODDS, () => 0.999999).tier, 4);
});
test('câu cá: mồi, chờ hồi, bán, nâng cần, đổi vùng', async () => {
  const d = setup();
  d.dice.value = 0.5; // không ra rương, không ra cá lớn
  d.dice.queue = [0];
  assert.match((await say(d, 'a', 'hbcau')).replies[0], /Ốc bươu[\s\S]*Loài mới trong sổ[\s\S]*\+5 kinh nghiệm/);
  assert.match((await say(d, 'a', 'hbcau')).replies[0], /<t:/);
  assert.match((await say(d, 'a', 'hbmua giun 2')).replies[0], /hết 40/);
  for (let i = 0; i < 2; i++) { d.clock.t += 30_000; assert.match((await say(d, 'a', 'hbcau')).replies[0], /×2/); }
  assert.match((await say(d, 'a', 'hbmoi')).replies[0], /Chưa móc mồi/); // hết giun
  assert.match((await say(d, 'a', 'hbban')).replies[0], /Đã bán 5 .*\*\*150\*\*/);
  assert.equal(d.store.coins('g', 'a'), START_COINS - 40 + 150);
  assert.match((await say(d, 'a', 'hbcan nang')).replies[0], /Cần gỗ/);
  assert.match((await say(d, 'a', 'hbdi song')).replies[0], /cần cấp 5/);
  d.progress.addStat('g', 'a', 'cauxp', 40 + 80 + 120 + 160 - 23);
  assert.equal(d.fishing.profile('g', 'a').level, 5);
  await say(d, 'a', 'hbdi song');
  d.clock.t += 30_000;
  assert.match((await say(d, 'a', 'hbcau')).replies[0], /Sông Cửu Long/);
  assert.match((await say(d, 'a', 'hbmua giun 99999')).replies[0], /từ 1 đến/);
  assert.match((await say(d, 'a', 'hbmua giun 1000')).replies[0], /không đủ xu/);
  assert.match((await say(d, 'a', 'hbkyluc')).replies[0], /Chưa ai/);
});
async function bigFish() {
  const d = setup();
  d.dice.value = 0.5;
  // bậc, con, cân nặng, rương, cá lớn cắn câu, ô có bóng cá
  d.dice.queue = [0, 0.5, 0.5, 0.5, 0, 0.3];
  const out = await say(d, 'a', 'hbcau');
  const spots = () => out.last.components[0].toJSON().components.map((c) => c.custom_id);
  return { d, out, spots };
}
const shadow = (msg) => msg.content.split('\n').at(-1).slice(2).split(' ').indexOf('🐟');
test('câu cá: cá lớn phải bấm đúng ô hai lần', async () => {
  const { d, out, spots } = await bigFish();
  assert.match(out.replies[0], /Cá lớn cắn câu/);
  const first = spots()[shadow(out.last)];
  assert.match((await press(d, 'b', first)).whisper.content, /cá của người khác/);
  const { update } = await press(d, 'a', first);
  assert.notEqual(shadow(update), shadow(out.last));
  assert.match((await press(d, 'a', first)).whisper.content, /không còn/); // nút cũ
  const second = update.components[0].toJSON().components[shadow(update)].custom_id;
  const before = d.store.items('g', 'a').size;
  assert.match((await press(d, 'a', second)).update.content, /Kéo được cá lớn: 🐟 \*\*Cá lóc/);
  assert.equal(d.store.items('g', 'a').size, before + 1);
  assert.match((await press(d, 'a', second)).whisper.content, /không còn/); // không nhận hai lần
});
test('câu cá: cá lớn thoát khi bấm trượt hoặc quá giờ', async () => {
  const a = await bigFish();
  const wrong = a.spots()[(shadow(a.out.last) + 1) % 4];
  assert.match((await press(a.d, 'a', wrong)).update.content, /Kéo trượt/);
  const b = await bigFish();
  await b.d.timers.at(-1)();
  assert.match(b.out.edited.content, /thoát mất/);
  assert.match((await press(b.d, 'a', b.spots()[0])).whisper.content, /không còn/);
});
test('câu cá: tin gửi lỗi thì cá lớn vẫn tự thoát', async () => {
  const d = setup();
  d.dice.value = 0;
  const r = d.fishing.cast('g', 'a');
  assert.ok(r.onSent);
  await d.timers.at(-1)(); // onSent chưa từng được gọi
  const id = r.components[0].toJSON().components[0].custom_id;
  assert.match((await press(d, 'a', id)).whisper.content, /không còn/);
});
test('câu cá: đủ loài một vùng thì thưởng một lần', () => {
  const d = setup();
  const [ao] = PLACES;
  for (const f of ao.fish) if (f.id !== 'ca:ro') d.progress.addStat('g', 'a', `so:${f.id}`, 1);
  d.dice.value = 0.9;
  d.dice.queue = [0, 0];
  assert.match(d.fishing.cast('g', 'a').text, /Đủ mọi loài/);
  assert.equal(d.store.coins('g', 'a'), START_COINS + 5000);
  d.clock.t += 30_000;
  d.dice.queue = [0, 0];
  assert.doesNotMatch(d.fishing.cast('g', 'a').text, /Đủ mọi loài/);
});

test('săn thú: hộp đầu ngày, ngọc thêm thú, bán giữ 1, hiến lấy tinh hoa', async () => {
  const d = setup();
  d.dice.value = 0.5;
  d.dice.queue = [0, 0];
  assert.match((await say(d, 'a', 'hbsan')).replies[0], /Gà[\s\S]*loài mới[\s\S]*hộp quà/);
  assert.equal(d.store.coins('g', 'a'), START_COINS + 100);
  d.dice.queue = [0];
  assert.match((await say(d, 'a', 'hbmo')).replies[0], /Ngọc Săn.*25 lần/);
  d.clock.t += 30_000;
  d.dice.queue = [0, 0, 0, 0];
  assert.match((await say(d, 'a', 'hbsan')).replies[0], /Gà ×2[\s\S]*còn 24 lần/);
  assert.match((await say(d, 'a', 'hbthu')).replies[0], new RegExp(`1/${BEASTS.length} loài, 3 điểm`));
  assert.match((await say(d, 'a', 'hbtop thu')).replies[0], /<@a>: 3 điểm/);
  assert.match((await say(d, 'a', 'hbhien')).replies[0], /hiến 2 .*\*\*2\*\* tinh hoa/);
  assert.equal(d.store.items('g', 'a').get('thu:ga'), 1);
  assert.match((await say(d, 'a', 'hbban thu')).replies[0], /không có con thú nào/);
});
test('săn thú: tối đa 3 hộp mỗi ngày', () => {
  const d = setup();
  for (let i = 0; i < 10; i++) { d.hunting.hunt('g', 'a'); d.clock.t += 30_000; }
  assert.equal(d.progress.stat('g', 'a', 'box'), 3);
});
test('đội hình và đấu thú', async () => {
  const d = setup();
  for (const id of ['ga', 'vit', 'tho', 'ho']) d.progress.addItem('g', 'a', `thu:${id}`);
  assert.match((await say(d, 'a', 'hbdau')).replies[0], /chưa có đội/);
  assert.match((await say(d, 'a', 'hbdoi ga ga')).replies[0], /một lần/);
  assert.match((await say(d, 'a', 'hbdoi ga vit tho ho')).replies[0], /tối đa 3/);
  assert.match((await say(d, 'a', 'hbdoi rongthan')).replies[0], /chưa có Rồng thần/);
  assert.match((await say(d, 'a', 'hbdoi ho ga vit')).replies[0], /Hổ[\s\S]*Vịt/);
  assert.match((await say(d, 'a', 'hbdau')).replies[0], /bầy thú rừng/);
  assert.match((await say(d, 'a', 'hbdau')).replies[0], /<t:/);
  assert.match((await say(d, 'a', 'hbdau <@12>')).replies[0], /<@12> chưa có đội/);
  d.progress.addItem('g', '12', 'thu:ga');
  d.hunting.setTeam('g', '12', ['ga']);
  d.clock.t += 30_000;
  const coins = d.store.coins('g', 'a');
  assert.match((await say(d, 'a', 'hbdau <@12>')).replies[0], /Thắng/);
  assert.equal(d.store.coins('g', 'a'), coins); // giao hữu không có xu
});
test('đấu thú công bằng khi ngang sức, bậc và cấp cao thì mạnh hơn', () => {
  let seed = 1;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const team = (tier, level) => BEASTS.filter((b) => b.tier === tier).slice(0, 3).map((b) => petStats(b, level));
  const rate = (a, b) => { let n = 0; for (let i = 0; i < 2000; i++) n += fight(a, b, random).won === true; return n / 2000; };
  const even = rate(team(1, 5), team(1, 5));
  assert.ok(even > 0.45 && even < 0.55, `ngang sức thắng ${even}`);
  assert.ok(rate(team(2, 5), team(1, 5)) > 0.6);
  assert.ok(rate(team(1, 10), team(1, 5)) > 0.8);
});
test('thú hoang: bấm bắt trước khi gửi tin xong vẫn báo người thắng', async () => {
  const d = setup();
  let sent;
  let board;
  d.wild.post = (c, m) => { board = m; return new Promise((r) => { sent = r; }); };
  const spawning = d.wild.spawn('c');
  await press(d, 'a', ids(board)[0]);
  const settling = d.timers.at(-1)();
  sent('m9');
  await Promise.all([spawning, settling]);
  assert.equal(d.edits.at(-1)[0], 'm9');
  assert.match(d.edits.at(-1)[1].embeds[0].data.description, /<@a> đã bắt được/);
});
test('thú hoang: cần quyền bật, spam không tính, chọn ngẫu nhiên người bấm gần nhau', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbthu bat')).replies[0], /Quản lý kênh/);
  await say(d, 'a', 'hbthu bat', { admin: true });
  await say(d, 'a', 'chào');
  d.clock.t += WILD_GAP_MS;
  for (let i = 0; i < 20; i++) await say(d, i % 2 ? 'a' : 'b', 'spam');
  assert.equal(d.posts.length, 0); // nhắn dồn dập trong cùng một lúc
  for (let i = 0; i < 10; i++) { d.clock.t += 2000; await say(d, 'a', 'chào'); }
  assert.equal(d.posts.length, 1);
  const [id] = ids(d.posts[0]);
  await press(d, 'b', id);
  await press(d, 'a', id);
  assert.match((await press(d, 'a', id)).whisper.content, /đang đuổi/);
  assert.equal(d.store.items('g', 'a').size, 0);
  d.dice.value = 0.9; // chọn người bấm sau
  await d.timers.at(-1)();
  assert.match(d.edits.at(-1)[1].embeds[0].data.description, /<@a> đã bắt được .*2 người/);
  assert.equal(d.store.items('g', 'a').size, 1);
  assert.match((await press(d, 'b', id)).whisper.content, /Chậm mất/);
  await d.wild.spawn('c');
  const next = ids(d.posts[1])[0];
  assert.match((await press(d, 'a', next)).whisper.content, /nghỉ tới/);
  d.clock.t += WILD_REST_MS;
  assert.equal((await press(d, 'a', next)).whisper, undefined);
  await d.wild.spawn('c');
  await d.timers.at(-1)();
  assert.match(d.edits.at(-1)[1].embeds[0].data.description, /chạy mất/);
});
test('có đủ mọi món thì tin nhắn vẫn dưới 2000 ký tự', async () => {
  const d = setup();
  for (const x of [...FISH, ...BEASTS]) for (let i = 0; i < 3; i++) d.progress.addItem('g', 'a', x.id);
  for (const f of FISH) { d.progress.addStat('g', 'a', `so:${f.id}`, 1); d.progress.weigh('g', '123456789012345678', f.id, 999_999); }
  for (const c of ['hbtui', 'hbthu', 'hbso', 'hbkyluc', 'hbban', 'hbban thu']) await say(d, 'a', c);
});
test('vua tiếng việt: đủ từ thông dụng, chơi 1.000 câu không gặp lại từ cũ', async () => {
  const { Dictionary, loadWords } = await import('../src/dictionary.js');
  const { VuaTiengViet } = await import('../src/vtv.js');
  const words = loadWords();
  assert.ok(words.vi.puzzles.length > 13_000);
  assert.ok(words.vi.puzzles.includes('tắc kè') && !words.vi.starts.includes('tắc kè'));
  const d = setup();
  d.dict = new Dictionary({ words, store: d.store, online: async () => false });
  const replies = [];
  const vtv = new VuaTiengViet({ ...d, random: Math.random, post: async (c, m) => { replies.push(m.content); } });
  for (let i = 0; i < 1000; i++) { await vtv.start('c', 'g'); await vtv.stop('c'); }
  const answers = replies.filter(Boolean).map((r) => /Đáp án là \*\*(.+?)\*\*/.exec(r)[1]);
  assert.equal(new Set(answers).size, 1000);
});
test('Vua Tiếng Việt: lộ đáp án thì có nút xem nghĩa, bấm câu tiếp theo vẫn còn', async () => {
  const d = setup();
  const mean = (w) => `wd:mean:vi:${w}`;
  await say(d, 'a', 'hbvtv');
  assert.doesNotMatch(JSON.stringify(d.posts), /wd:mean/); // chưa giải thì không lộ
  const won = await say(d, 'b', 'sinh học'); // từ ghép khác thì tra đúng từ đó
  assert.deepEqual(ids(won.last), ['vtv:next:sinh học', mean('sinh học')]);
  assert.deepEqual(ids((await press(d, 'a', 'vtv:next:sinh học')).update), [mean('sinh học')]);
  assert.equal(d.vtv.active('c'), true);
  await d.timers.at(-1)();
  assert.deepEqual(d.posts.at(-1).components, []); // gợi ý
  await d.timers.at(-1)();
  assert.deepEqual(ids(d.posts.at(-1)), ['vtv:next:học sinh', mean('học sinh')]);
  assert.deepEqual((await press(d, 'a', 'vtv:next')).update.components, []); // nút của tin cũ
  await say(d, 'a', 'hbvtv stop');
  assert.deepEqual(ids(d.posts.at(-1)), ['vtv:next:học sinh', mean('học sinh')]);
  await say(d, 'a', 'hbvtv 2');
  assert.deepEqual(ids((await say(d, 'a', 'học sinh')).last), [mean('học sinh')]);
  await say(d, 'a', 'hbvtv stop'); // đang nghỉ giữa hai câu
  assert.deepEqual(ids(d.posts.at(-1)), []);
});
test('Vua Tiếng Việt: bảng đếm ngược, giải xong, hết giờ hay dừng thì bảng ngừng đếm và hiện đáp án', async () => {
  const d = setup();
  const text = (m) => m.embeds[0].data.description;
  const at = Math.ceil((d.clock.t + 60_000) / 1000);
  await say(d, 'a', 'hbvtv');
  assert.match(text(d.posts[0]), new RegExp(`Hết giờ <t:${at}:R>`));
  const letters = text(d.posts[0]).split('\n')[0];
  await say(d, 'b', 'sinh học');
  const closed = (word) => {
    const [id, m] = d.edits.at(-1);
    assert.doesNotMatch(text(m), /<t:/);
    assert.match(text(m), new RegExp(`Đáp án: \\*\\*${word}\\*\\*`));
    return [id, m];
  };
  const [id, board] = closed('sinh học');
  assert.equal(id, 'm1');
  assert.equal(text(board).split('\n')[0], letters); // chữ không bị xáo lại
  await say(d, 'a', 'hbvtv 2');
  await d.timers.at(-1)();
  await d.timers.at(-1)();
  assert.match(closed('học sinh')[1].embeds[0].data.title, /Câu 1\/2/);
  await d.timers.at(-1)();
  await say(d, 'a', 'hbvtv stop');
  assert.match(closed('học sinh')[1].embeds[0].data.title, /Câu 2\/2/);
  assert.equal(d.edits.length, 3);
  // Giải xong trước khi bảng gửi tới nơi: gửi xong thì khoá ngay.
  const { post } = d.vtv;
  let arrive;
  d.vtv.post = () => new Promise((r) => { arrive = () => r('late'); });
  const asking = say(d, 'a', 'hbvtv');
  await new Promise(setImmediate);
  await say(d, 'b', 'học sinh');
  assert.equal(d.edits.length, 3);
  arrive();
  await asking;
  d.vtv.post = post;
  assert.equal(closed('học sinh')[0], 'late');
});
