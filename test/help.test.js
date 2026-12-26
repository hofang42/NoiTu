import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { apologize, handleGames } from '../src/bot.js';
import { helpMessage } from '../src/help.js';
import { EN_T, VI } from '../src/lang.js';
import { parseCommand } from '../src/prefix.js';
import { ids, press, say, setup, words } from './hb-helpers.js';

const PAGES = ['home', 'games', 'bets', 'coins', 'fish', 'hunt', 'settings'];

test('hướng dẫn: trang nào cũng hợp lệ và gọn, lệnh nào cũng gõ được', () => {
  for (const t of [VI, EN_T]) {
    for (const page of PAGES) {
      const msg = helpMessage(t, '1', page);
      assert.equal(msg.flags, MessageFlags.IsComponentsV2);
      const text = words(msg);
      assert.ok(text.length < 900, `${page}: ${text.length}`);
      for (const line of text.split('\n')) assert.ok(line.length <= 100, line);
      for (const [, c] of text.matchAll(/`(hb[^`]+)`/g)) assert.notEqual(parseCommand(c)?.name ?? 'unknown', 'unknown', c);
      const menu = msg.components[0].toJSON().components.at(-1).components[0];
      assert.deepEqual(menu.options.map((o) => o.value), PAGES);
      assert.deepEqual(menu.options.filter((o) => o.default).map((o) => o.value), [page]);
    }
  }
});
test('hướng dẫn: người gọi đổi trang tại chỗ, người khác được bản riêng, /help riêng tư', async () => {
  const d = setup();
  assert.match((await say(d, 'a', 'hbhelp')).replies[0], /hbdaily/);
  assert.match(words((await press(d, 'a', 'help:a', ['fish'])).update), /hbrod up/);
  const other = await press(d, 'b', 'help:a', ['hunt']);
  assert.equal(other.update, undefined);
  assert.match(words(other.whisper), /hbhunt/);
  assert.equal(other.whisper.components[0].toJSON().components.at(-1).components[0].custom_id, 'help:b');
  let out;
  await handleGames({ inGuild: () => true, isChatInputCommand: () => true, commandName: 'help', guildId: 'g', user: { id: 'a' }, reply: async (m) => { out = m; } }, d);
  assert.equal(out.flags, MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
});
test('gõ sai lệnh thì gợi ý lệnh gần giống', async () => {
  const d = setup();
  for (const [typed, want] of [['fihs', 'fish'], ['dayli', 'daily'], ['wordel', 'wordle']]) assert.match((await say(d, 'a', `hb ${typed}`)).replies[0], new RegExp(`\`hb${want}\``));
  for (const typed of ['xyz', 'ơi', 'a'.repeat(500)]) assert.doesNotMatch((await say(d, 'a', `hb ${typed}`)).replies[0], /Ý bạn là/);
});
test('nút dưới kết quả chạy lệnh cho người bấm, tin báo chờ là riêng tư', async () => {
  const d = setup();
  assert.deepEqual(ids((await say(d, 'a', 'hbhunt')).last), ['run:san', 'run:thu', 'run:mo']);
  assert.ok((await press(d, 'a', 'run:san')).whisper.content.includes('<t:'));
  assert.match((await press(d, 'b', 'run:san')).said.content, /Gà/);
  d.dice.value = 0.5;
  assert.deepEqual(ids((await say(d, 'a', 'hbfish')).last), ['run:cau', 'run:ban', 'run:tui']);
  assert.match((await press(d, 'a', 'run:tui')).said.content, /Túi cá/);
  assert.match((await press(d, 'a', 'run:ban')).said.content, /Đã bán/);
  // Tin của nút phải cho biết ai bấm, tin gõ lệnh thì đã trả lời thẳng người gõ.
  for (const name of ['tui', 'ban', 'thu', 'mo', 'nv']) assert.match((await press(d, 'z', `run:${name}`)).said.content, /^<@z> · \S/);
  assert.doesNotMatch((await say(d, 'a', 'hbinv')).replies[0], /<@a>/);
  assert.doesNotMatch((await press(d, 'b', 'run:san')).whisper.content, /<@b>/);
  assert.deepEqual(await press(d, 'a', 'run:cho'), {});
  assert.deepEqual(await press(d, 'a', 'run:constructor'), {});
});
test('lỗi thì báo cho người dùng', async () => {
  const d = setup();
  d.hunting.hunt = () => { throw new Error('hỏng'); };
  const out = { replies: [] };
  await assert.rejects(say(d, 'a', 'hbhunt').then((r) => out.replies.push(...r.replies)), /hỏng/);
  const sent = [];
  const i = { isRepliable: () => true, guildId: 'g', user: { id: 'a' }, reply: async (m) => sent.push(['reply', m]), followUp: async (m) => sent.push(['followUp', m]) };
  await apologize(i, d.store);
  await apologize({ ...i, replied: true }, d.store);
  assert.deepEqual(sent.map(([k, m]) => [k, m.flags]), [['reply', MessageFlags.Ephemeral], ['followUp', MessageFlags.Ephemeral]]);
});
test('cá lớn: tin luôn ghi tên người câu, kể cả sau khi sửa', async () => {
  for (const pressed of [false, true]) {
    const d = setup();
    d.dice.value = 0.05; // dưới BIG_CHANCE nên luôn có cá lớn
    const first = pressed ? (await press(d, 'a', 'run:cau')).said : (await say(d, 'a', 'hbfish')).last;
    assert.equal(first.content.split('<@a>').length, 2);
    assert.match(first.content, /^<@a> · [^]*Cá lớn cắn câu/);
    const water = [...first.content.split('\n').at(-1).slice(2).split(' ')];
    const wrong = ids(first)[water.indexOf('🐟') ? 0 : 1];
    assert.match((await press(d, 'a', wrong)).update.content, /^<@a> · [^]*Kéo trượt/);
  }
});
