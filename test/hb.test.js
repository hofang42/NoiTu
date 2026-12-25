import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCommand } from '../src/bot.js';
import { START_COINS, VTV_COINS } from '../src/economy.js';
import { BEASTS, FIRST_BONUS, FISH, HUNT_ODDS, RODS, WILD_ODDS, draw } from '../src/loot.js';
import { parseCommand } from '../src/prefix.js';
import { scramble } from '../src/vtv.js';
import { WILD_GAP_MS } from '../src/wild.js';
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
test('điểm danh: chuỗi ngày, trùng ngày, đứt chuỗi', async () => {
  const d = setup();
  const claim = () => d.store.claimDaily('g', 'a', d.clock.t);
  assert.deepEqual(claim(), { reward: 1000, streak: 1, coins: START_COINS + 1000 });
  assert.deepEqual(claim(), { error: 'claimed', streak: 1 });
  for (let i = 2; i <= 9; i++) { d.clock.t += DAY; assert.equal(claim().reward, 1000 + 500 * (Math.min(i, 7) - 1)); }
  d.clock.t += 2 * DAY;
  assert.equal(claim().streak, 1);
});
test('cho xu bằng hbcho', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbcho <@12> 2k', { mentions: ['12'] })).replies[0], /đã cho <@12> \*\*2\.000/);
  assert.equal(d.store.coins('g', '12'), START_COINS + 2000);
  assert.match((await say(d, 'a', 'hbcho <@12> 1 000', { mentions: ['12'] })).replies[0], /1\.000/);
  assert.match((await say(d, 'a', 'hbcho 2k')).replies[0], /mẫu/);
  assert.match((await say(d, 'a', 'hbcho <@99> 2k')).replies[0], /Không cho người này/);
});
test('hbbc mở bầu cua, các lệnh xem chạy được', async () => {
  const d = setup();
  assert.deepEqual((await say(d, 'a', 'hbbc')).replies, []);
  assert.match((await say(d, 'a', 'hbbc')).replies[0], /đang có ván/);
  for (const c of ['hbhelp', 'hbvi', 'hbtop', 'hbcan', 'hbtui', 'hbthu', 'hbban', 'hbban thu', 'hbban xyz', 'hb abc']) {
    const { replies } = await say(d, 'a', c);
    assert.ok(replies[0].length > 0 && replies[0].length < 2000, c);
  }
});

test('Vua Tiếng Việt: xáo chữ, đoán đúng, từ đảo', async () => {
  const d = setup();
  assert.notEqual(scramble('học sinh').join(''), 'họcsinh');
  assert.deepEqual([...scramble('học sinh')].sort(), [...'họcsinh'].sort());
  await say(d, 'a', 'hbvtv');
  assert.match((await say(d, 'a', 'hbvtv')).replies[0], /chưa giải/);
  assert.deepEqual((await say(d, 'b', 'rủi ro')).replies, []);
  assert.match((await say(d, 'b', 'Học Sinh')).replies[0], /<@b> đúng rồi/);
  assert.equal(d.store.coins('g', 'b'), START_COINS + VTV_COINS);
  assert.deepEqual((await say(d, 'c', 'học sinh')).replies, []); // người sau không được nữa
  assert.equal(d.timers[0], null);
  await press(d, 'a', 'vtv:next');
  assert.match((await say(d, 'c', 'sinh học')).replies[0], /sinh học/); // cùng bộ chữ, có trong từ điển
  await say(d, 'a', 'hbvtv');
  assert.deepEqual((await say(d, 'c', 'hinh sọc')).replies, []); // không có trong từ điển
  await d.timers.at(-1)();
  assert.match(d.posts.at(-1).content, /h \\_ \\_ {3}s \\_ \\_ \\_/);
  await d.timers.at(-1)();
  assert.match(d.posts.at(-1).content, /học sinh/);
  assert.equal(d.vtv.active('c'), false);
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
    options: { getSubcommand: () => 'batdau', getString: () => 'vi' }, reply: async (r) => { reply = r.content; } }, d);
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

test('bảng rơi đồ: tổng 100%, đúng tỉ lệ, cần xịn lời hơn', () => {
  const value = (odds) => odds.reduce((sum, p, tier) => sum + p / 100 * FISH.find((f) => f.tier === tier).price, 0);
  for (const odds of [...RODS.map((r) => r.odds), HUNT_ODDS, WILD_ODDS]) assert.ok(Math.abs(odds.reduce((a, b) => a + b) - 100) < 1e-9);
  for (let i = 1; i < RODS.length; i++) assert.ok(value(RODS[i].odds) > value(RODS[i - 1].odds));
  assert.equal(new Set([...FISH, ...BEASTS].map((x) => x.id)).size, FISH.length + BEASTS.length);
  assert.equal(draw(FISH, RODS[0].odds, () => 0).tier, 0);
  assert.equal(draw(FISH, RODS[0].odds, () => 0.999999).tier, 4);
  assert.equal(draw(FISH, RODS[0].odds, () => 0.7).tier, 1);
});
test('câu cá, chờ hồi, bán, nâng cần', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbcau')).replies[0], /Cá rô/);
  assert.match((await say(d, 'a', 'hbcau')).replies[0], /<t:/);
  d.clock.t += 30_000;
  assert.match((await say(d, 'a', 'hbcau')).replies[0], /Trong túi có 2/);
  assert.match((await say(d, 'a', 'hbtui')).replies[0], /Cá rô ×2[\s\S]*80/);
  assert.match((await say(d, 'a', 'hbban')).replies[0], /Đã bán 2 .*\*\*80\*\*/);
  assert.equal(d.store.coins('g', 'a'), START_COINS + 80);
  assert.match((await say(d, 'a', 'hbban')).replies[0], /trống/);
  assert.match((await say(d, 'a', 'hbcan nang')).replies[0], /Cần gỗ/);
  assert.equal(d.store.coins('g', 'a'), 80);
  assert.match((await say(d, 'a', 'hbcan nang')).replies[0], /chỉ có 80/);
  assert.equal(d.store.rodLevel('g', 'a'), 2);
});
test('săn thú: thưởng loài mới một lần, bán giữ lại 1', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbsan')).replies[0], /Loài mới/);
  d.clock.t += 60_000;
  assert.match((await say(d, 'a', 'hbsan')).replies[0], /2 con/);
  assert.equal(d.store.coins('g', 'a'), START_COINS + FIRST_BONUS[0]);
  assert.match((await say(d, 'a', 'hbthu')).replies[0], /1\/18/);
  assert.match((await say(d, 'a', 'hbban thu')).replies[0], /Đã bán 1/);
  assert.equal(d.store.items('g', 'a').get('thu:ga'), 1);
});
test('thú hoang: cần quyền bật, cần 2 người, người đầu tiên bắt được', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbthu bat')).replies[0], /Quản lý kênh/);
  await say(d, 'a', 'hbthu bat', { admin: true });
  await say(d, 'a', 'chào');
  d.clock.t += WILD_GAP_MS;
  for (let i = 0; i < 20; i++) await say(d, 'a', 'một mình');
  assert.equal(d.posts.length, 0);
  await say(d, 'b', 'chào');
  assert.equal(d.posts.length, 1);
  const [id] = ids(d.posts[0]);
  assert.match((await press(d, 'b', id)).update.embeds[0].data.description, /<@b> đã bắt được/);
  assert.match((await press(d, 'a', id)).whisper.content, /Chậm mất/);
  assert.equal(d.store.items('g', 'b').size, 1);
  await d.wild.spawn('c');
  await d.timers.at(-1)();
  assert.match(d.edits.at(-1)[1].embeds[0].data.description, /chạy mất/);
  assert.match((await press(d, 'a', ids(d.posts[1])[0])).whisper.content, /Chậm mất/);
});
