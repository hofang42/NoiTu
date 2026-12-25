import test from 'node:test';
import assert from 'node:assert/strict';
import { deck } from '../src/werewolf.js';
import { START_COINS } from '../src/economy.js';
import { act, board, ids, press, readRoles, say, text, who, wolves } from './hb-helpers.js';

test('Ma Sói: phòng chờ và chủ phòng', async () => {
  const d = await wolves(4);
  assert.match((await press(d, 'p1', d.start)).whisper.content, /Chỉ <@p0>/);
  assert.match((await press(d, 'p0', d.start)).whisper.content, /ít nhất 5/);
  assert.match((await say(d, 'p1', 'hbmasoi dung')).replies[0], /Chỉ chủ phòng/);
  await say(d, 'p0', 'hbmasoi dung');
  assert.equal(d.werewolf.active('c'), false);
  assert.match((await press(d, 'p0', d.start)).whisper.content, /đã kết thúc/);
});

test('Ma Sói: tin gửi chậm của ván đã dừng không ảnh hưởng ván mới', async () => {
  const d = await wolves(5);
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const post = d.werewolf.post;
  d.werewolf.post = async (channelId, message) => {
    const id = await post(channelId, message);
    if (message.embeds[0].data.title === '🌙 Đêm 1') {
      entered.resolve(id);
      await release.promise;
    }
    return id;
  };

  const starting = press(d, 'p0', d.start);
  const oldNightId = await entered.promise;
  await d.werewolf.stop('c');
  assert.equal(await d.werewolf.open('c', 'g', { id: 'new', name: 'new' }), true);
  const newLobbyId = `m${d.posts.length}`;
  release.resolve();
  await starting;

  assert.equal(d.werewolf.host('c'), 'new');
  assert.ok(d.edits.some(([id]) => id === oldNightId));
  assert.ok(!d.edits.some(([id]) => id === newLobbyId));
  d.store.close();
});
test('Ma Sói: tiên tri soi, bảo vệ chặn, treo cổ sói thì dân thắng', async () => {
  const d = await wolves(5);
  await press(d, 'p0', d.start);
  const roles = await readRoles(d, 5);
  const [wolf] = who(roles, 'soi');
  const [seer] = who(roles, 'tientri');
  const [guard] = who(roles, 'baove');
  const [villager] = who(roles, 'dan');
  const night = ids(board(d))[0];
  assert.match((await act(d, seer, wolf)).update.content, /\*\*là Ma Sói\*\*/);
  assert.match((await press(d, seer, night)).whisper.content, /đã soi rồi/);
  // người khác giả làm sói
  assert.match((await press(d, villager, night.replace(':act', ':soi'), [seer])).whisper.content, /Không phải lượt/);
  await act(d, guard, villager);
  await act(d, wolf, villager);
  assert.match(text(board(d)), /không ai chết/);
  const [vote] = ids(board(d));
  assert.match((await press(d, 'x', vote, [wolf])).whisper.content, /không ở trong ván/);
  for (const p of Object.keys(roles)) await press(d, p, vote, [wolf]);
  assert.match(text(board(d)), /Dân làng thắng/);
  assert.equal(d.store.coins('g', wolf), START_COINS);
  assert.equal(d.store.coins('g', seer), START_COINS + 1000);
  assert.equal(d.werewolf.active('c'), false);
});
test('Ma Sói: bảo vệ không chọn trùng hai đêm, người chết không thao tác', async () => {
  const d = await wolves(5);
  await press(d, 'p0', d.start);
  const roles = await readRoles(d, 5);
  const [guard] = who(roles, 'baove');
  const [v1, v2] = who(roles, 'dan');
  await act(d, guard, v2);
  await act(d, who(roles, 'tientri')[0], v1);
  await act(d, who(roles, 'soi')[0], v1);
  assert.match(text(board(d)), new RegExp(`<@${v1}> đã chết`));
  assert.match((await press(d, v1, ids(board(d))[0], ['skip'])).whisper.content, /Bạn đã chết/);
  await d.timers.at(-1)(); // không ai bỏ phiếu
  assert.match(text(board(d)), /Không ai bị treo cổ/);
  const { whisper } = await press(d, guard, ids(board(d))[0]);
  const options = whisper.components[0].toJSON().components[0].options.map((o) => o.value);
  assert.ok(!options.includes(v2) && !options.includes(v1) && options.includes(guard));
});
test('Ma Sói: phù thủy cứu rồi đầu độc', async () => {
  const d = await wolves(6);
  await press(d, 'p0', d.start);
  const roles = await readRoles(d, 6);
  const [w1, w2] = who(roles, 'soi');
  const [witch] = who(roles, 'phuthuy');
  const [villager] = who(roles, 'dan');
  const [guard] = who(roles, 'baove');
  const [seer] = who(roles, 'tientri');
  const nightOver = async (shield) => {
    await act(d, guard, shield);
    await act(d, seer, w1);
    await act(d, w1, villager);
    await act(d, w2, villager);
  };
  await nightOver(guard);
  assert.match(board(d).embeds[0].data.title, /Phù Thủy/);
  assert.match((await press(d, witch, ids(board(d))[0])).whisper.content, new RegExp(`cắn <@${villager}>`));
  await act(d, witch, 'heal');
  assert.match(text(board(d)), /không ai chết/);
  await d.timers.at(-1)();
  await nightOver(villager);
  assert.match((await press(d, witch, ids(board(d))[0])).whisper.content, /hết bình cứu/);
  await act(d, witch, w1);
  assert.match(text(board(d)), new RegExp(`<@${w1}> đã chết`));
  assert.doesNotMatch(text(board(d)), new RegExp(`<@${villager}> đã chết`));
});
test('Ma Sói: không ai thao tác thì tự đóng', async () => {
  const d = await wolves(5);
  await press(d, 'p0', d.start);
  await d.timers.at(-1)();
  await d.timers.at(-1)();
  assert.match(text(board(d)), /không ai thao tác/);
  assert.equal(d.werewolf.active('c'), false);
});
test('Ma Sói: bộ vai theo số người', () => {
  for (let n = 5; n <= 15; n++) {
    const roles = deck(n);
    const count = (r) => roles.filter((x) => x === r).length;
    assert.equal(roles.length, n);
    assert.equal(count('soi'), n < 6 ? 1 : n < 12 ? 2 : 3);
    assert.deepEqual([count('tientri'), count('baove'), count('phuthuy'), count('thosan')], [1, 1, n >= 6 ? 1 : 0, n >= 8 ? 1 : 0]);
  }
});
test('Ma Sói: quá nửa số phiếu thì treo ngay', async () => {
  const d = await wolves(5);
  await press(d, 'p0', d.start);
  const roles = await readRoles(d, 5);
  const [wolf] = who(roles, 'soi');
  await d.timers.at(-1)(); // đêm trôi qua, không ai chết
  const [vote] = ids(board(d));
  const others = Object.keys(roles).filter((p) => p !== wolf);
  await press(d, others[0], vote, [wolf]);
  await press(d, others[1], vote, [wolf]);
  assert.equal(d.werewolf.active('c'), true);
  await press(d, others[2], vote, [wolf]);
  assert.match(text(board(d)), /Dân làng thắng/);
});
test('Ma Sói: Thợ Săn chết thì bắn một người, chỉ Thợ Săn được chọn', async () => {
  const d = await wolves(8);
  await press(d, 'p0', d.start);
  const roles = await readRoles(d, 8);
  const [hunter] = who(roles, 'thosan');
  const [w1, w2] = who(roles, 'soi');
  await d.timers.at(-1)(); // đêm
  await d.timers.at(-1)(); // phù thủy
  const [vote] = ids(board(d));
  for (const p of Object.keys(roles).slice(0, 5)) await press(d, p, vote, [hunter]);
  const [shoot] = ids(board(d));
  assert.match(shoot, /:shoot$/);
  assert.match((await press(d, w2, shoot, [hunter])).whisper.content, /Chỉ Thợ Săn/);
  await press(d, hunter, shoot, [w1]);
  assert.match(text(board(d)), new RegExp(`bắn chết <@${w1}>[\\s\\S]*Cả làng đi ngủ`));
  assert.match((await press(d, hunter, shoot, [w2])).whisper.content, /đã kết thúc/);
});
test('Ma Sói: treo máy hai vòng thì bị loại', async () => {
  const d = await wolves(8);
  await press(d, 'p0', d.start);
  const roles = await readRoles(d, 8);
  const [idle, ...rest] = who(roles, 'dan');
  const others = Object.keys(roles).filter((p) => p !== idle);
  assert.equal(rest.length, 1);
  for (let round = 0; round < 3; round++) {
    await d.timers.at(-1)();
    await d.timers.at(-1)();
    const [vote] = ids(board(d));
    for (const p of others.slice(0, 2)) await press(d, p, vote, ['skip']);
    for (const p of others.slice(2)) await press(d, p, vote, [p]);
    await d.timers.at(-1)();
    // Vòng đầu mọi người đều đã bấm xem vai nên chưa tính treo máy.
    assert.equal(text(board(d)).includes(`<@${idle}> bỏ làng`), round === 2, `vòng ${round + 1}`);
  }
});
test('Ma Sói: ngày chốt sớm thì người chưa kịp bầu không bị loại', async () => {
  const d = await wolves(8);
  await press(d, 'p0', d.start);
  const roles = await readRoles(d, 8);
  const [quiet] = who(roles, 'dan');
  const others = Object.keys(roles).filter((p) => p !== quiet);
  for (let round = 0; round < 4; round++) {
    await d.timers.at(-1)();
    await d.timers.at(-1)();
    const [vote] = ids(board(d));
    // Ai cũng bấm menu ban ngày, trừ một Dân Làng; năm phiếu bỏ qua là chốt.
    for (const p of others.slice(5)) await press(d, p, vote, [p]);
    for (const p of others.slice(0, 5)) await press(d, p, vote, ['skip']);
    assert.doesNotMatch(text(board(d)), /bỏ làng/, `vòng ${round + 1}`);
  }
});
test('Ma Sói: Thợ Săn treo máy bị loại thì không được bắn', async () => {
  const d = await wolves(8);
  await press(d, 'p0', d.start);
  const roles = await readRoles(d, 8);
  const [hunter] = who(roles, 'thosan');
  const others = Object.keys(roles).filter((p) => p !== hunter);
  for (let round = 0; round < 3; round++) {
    await d.timers.at(-1)();
    await d.timers.at(-1)();
    const [vote] = ids(board(d));
    for (const p of others) await press(d, p, vote, [p]);
    await d.timers.at(-1)();
  }
  assert.match(text(board(d)), new RegExp(`<@${hunter}> bỏ làng[\\s\\S]*Cả làng đi ngủ`));
});
