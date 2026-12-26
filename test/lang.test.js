import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PermissionFlagsBits } from 'discord.js';
import { betModal, betReply } from '../src/baucua.js';
import { command, economyCommands, handleCommand, handleEconomy } from '../src/bot.js';
import { ANIMALS, giftReply } from '../src/economy.js';
import { EN } from '../src/en.js';
import { BOT_LANGS, EN_T, VI, byCode, code, oldCode } from '../src/lang.js';
import { BAITS, BEASTS, CHARMS, FISH, GEMS, KIND_NAMES, PLACES, RODS, TIERS } from '../src/loot.js';
import { parseCommand } from '../src/prefix.js';
import { questsOf } from '../src/quests.js';
import { ROLES } from '../src/werewolf.js';
import { WILD_GAP_MS } from '../src/wild.js';
import { act, board, ids, press, say, setup, who } from './hb-helpers.js';

const VIETNAMESE = /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;

/** Mọi khoá dịch trong một file: t`...`, t('...') và named(x, 'tên', 'mô tả'). */
function keysOf(src) {
  const keys = [];
  /** Đọc template bắt đầu sau dấu ` ở vị trí i. Trả về [khoá, vị trí sau dấu đóng]. */
  const template = (i) => {
    let raw = '';
    let n = 0;
    while (src[i] !== '`') {
      if (src[i] === '\\') { raw += src.slice(i, i + 2); i += 2; }
      else if (src.startsWith('${', i)) { i = code(i + 2); raw += `{${n++}}`; }
      else raw += src[i++];
    }
    return [Function(`return \`${raw}\``)(), i + 1];
  };
  /** Bỏ qua biểu thức trong ${...}, trả về vị trí sau dấu }. Template con được quét riêng ở vòng ngoài. */
  const code = (i) => {
    for (let depth = 1; ;) {
      if (src[i] === '`') { i = template(i + 1)[1]; continue; }
      if (src[i] === "'") { i++; while (src[i] !== "'") i += src[i] === '\\' ? 2 : 1; }
      else if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return i + 1;
      i++;
    }
  };
  for (const m of src.matchAll(/(?<![\p{L}\w$#]|(?<!\bg)\.)(?:t|all|said)`/gu)) keys.push(template(m.index + m[0].length)[0]);
  for (const m of src.matchAll(/(?<![\p{L}\w$#]|(?<!\bg)\.)(?:(?:t|all|said)\(|named\([^,\n]+, '\w+', )('(?:[^'\\]|\\.)*')/gu)) keys.push(Function(`return ${m[1]}`)());
  return keys;
}
const slots = (text) => [...new Set(text.match(/\{\d+\}/g) ?? [])].sort();

test('ngôn ngữ: câu nào trong code cũng có bản dịch, đủ chỗ điền', () => {
  const keys = new Set(readdirSync('src').flatMap((f) => (['en.js', 'lang.js'].includes(f) ? [] : keysOf(readFileSync(`src/${f}`, 'utf8').replaceAll('\r\n', '\n')))));
  assert.ok(keys.size > 250, `chỉ quét được ${keys.size} câu`);
  assert.deepEqual([...keys].filter((k) => !Object.hasOwn(EN, k)), []);
  for (const [vi, en] of Object.entries(EN)) {
    assert.deepEqual(slots(en), slots(vi), vi);
    assert.doesNotMatch(en, VIETNAMESE);
  }
  const quests = Array.from({ length: 30 }, (_, i) => questsOf('g', i * 24 * 3600_000)).flat().map((q) => q.text);
  const names = [...TIERS, ...Object.values(KIND_NAMES), ...quests, ...Object.values(ROLES).flatMap((r) => [r.name, r.about]),
    ...[...PLACES, ...FISH, ...RODS, ...BAITS, ...CHARMS, ...GEMS, ...BEASTS, ...ANIMALS].flatMap((x) => [x.name, x.about].filter(Boolean))];
  assert.deepEqual(names.filter((n) => !Object.hasOwn(EN, n)), []);
  const unused = Object.keys(EN).filter((k) => !keys.has(k) && !names.includes(k) && !Object.values(BOT_LANGS).includes(k));
  assert.deepEqual(unused, []);
});
test('ngôn ngữ: mã món không trùng, gõ được cả mã cũ', () => {
  for (const list of [PLACES, BAITS, BEASTS]) {
    for (const x of list) {
      for (const typed of [code(x), oldCode(x)]) {
        assert.match(typed, /^[a-z0-9]+$/);
        assert.equal(byCode(list, typed), x);
      }
    }
  }
});
test('ngôn ngữ: mô tả lệnh / có tiếng Anh', () => {
  const walk = (c) => {
    assert.ok(c.description_localizations['en-US'].length <= 100);
    assert.doesNotMatch(c.description_localizations['en-US'], VIETNAMESE);
    c.options?.forEach(walk);
  };
  [command, ...economyCommands].forEach((c) => walk(c.toJSON()));
});
test('hblang: server cần quyền, cá nhân được ưu tiên hơn server', async () => {
  const d = setup();
  const boss = { admin: true };
  const cash = async (u) => (await say(d, u, 'hbvi')).replies[0];
  assert.match((await say(d, 'a', 'hblang en')).replies[0], /Quản lý server/);
  assert.match(await cash('a'), /đang có \*\*10\.000/);
  assert.match((await say(d, 'a', 'hblang me en')).replies[0], /Done/);
  assert.match(await cash('a'), /You have \*\*10,000/);
  assert.match(await cash('b'), /đang có/);
  assert.match((await say(d, 'boss', 'hblang en', boss)).replies[0], /Done/);
  await say(d, 'b', 'hblang vi me', boss); // gõ ngược vẫn là đổi cho mình
  assert.equal(d.store.lang('g'), 'en');
  assert.match(await cash('c'), /You have/);
  assert.match(await cash('b'), /đang có/);
  assert.match((await say(d, 'b', 'hblang')).replies[0], /server: \*\*English\*\* · của bạn: \*\*Tiếng Việt/);
  await say(d, 'b', 'hblang me auto');
  assert.match(await cash('b'), /You have/);
  for (const bad of ['fr', 'constructor', 'auto']) assert.match((await say(d, 'boss', `hblang ${bad}`, boss)).replies[0], /Type `hblang`/);
});

/** Ghi lại mọi chữ bot gửi ra và báo chỗ nào còn tiếng Việt. Từ của trò chơi thì được phép. */
function english(...messages) {
  for (const m of messages.filter(Boolean)) {
    const json = JSON.stringify(m).replace(/học sinh|sinh học|# (?:. \/ )+./gi, '').replace(/💡 Hint: .*/, '');
    assert.doesNotMatch(json, VIETNAMESE);
  }
}
test('tiếng Anh: mọi lệnh hb, đủ món vẫn dưới 2000 ký tự', async () => {
  const d = setup();
  d.store.setLang('g', 'en');
  const run = async (text, opts) => {
    const out = await say(d, '12', text, opts);
    english(...out.replies, out.last);
    d.clock.t += 31_000;
    return out;
  };
  for (const c of ['help', 'quest', 'daily', 'daily', 'cash', 'top', 'top zoo', 'give', 'give <@9> 5k', 'inv', 'sell', 'sell x', 'zoo', 'rod', 'rod up', 'go', 'go x', 'go deep',
    'shop', 'buy x', 'buy worm 3', 'buy magic', 'buy worm 0', 'bait', 'bait worm', 'bait none', 'bait shrimp', 'dex', 'record', 'team', 'battle', 'battle x', 'open', 'open',
    'auto up', 'auto up speed', 'auto x', 'auto 1m', 'auto notify', 'auto notify off', 'auto notify on', 'auto 99h', 'auto', 'auto 1h', 'sac', 'sell zoo', 'lang', 'zoo on', 'nope', 'scramble 99', 'scramble stop', 'werewolf stop']) await run(`hb ${c}`);
  for (const f of [...FISH, ...BEASTS]) for (let i = 0; i < 3; i++) { d.progress.addItem('g', '12', f.id); d.progress.addStat('g', '12', `so:${f.id}`, 1); d.progress.weigh('g', '12', f.id, 5_000); }
  for (const c of CHARMS) d.progress.addStat('g', '12', `bua:${c.id}`, 3);
  d.progress.addStat('g', '12', 'cauxp', 100_000);
  d.progress.addStat('g', '12', 'tinhhoa', 1000);
  d.store.addCoins('g', '12', 1e6);
  assert.match((await run('hbteam dragon T-Rex rabbit')).replies[0], /Dragon/);
  assert.match((await run('hbteam rongthan dragon')).replies[0], /only be in the team once/);
  let seed = 7;
  d.dice.next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) for (const c of ['fish', 'hunt', 'battle']) await run(`hb ${c}`);
  for (const p of PLACES) assert.match((await run(`hbgo ${p.en}`)).replies[0], /arrived/);
  for (const c of ['inv', 'zoo', 'dex', 'record', 'rod', 'shop', 'sell', 'sac', 'auto up speed', 'auto up time', 'auto', 'quest', 'top zoo', 'open', 'fish', 'sell zoo', 'battle <@12>', 'battle <@13>']) await run(`hb ${c}`, { mentions: ['13'] });
  assert.match((await run('hbbuy worm 1,000')).replies[0], /Bought 1000×/);
  english(...d.posts);
});
test('tiếng Anh: Vua Tiếng Việt, thú hoang, lệnh /, bầu cua', async () => {
  const d = setup();
  d.store.setLang('g', 'en');
  english((await say(d, 'a', 'hbscramble 2')).last);
  await d.timers.at(-1)();
  english((await say(d, 'b', 'học sinh')).last);
  await d.timers.at(-1)();
  for (let i = 0; i < 2; i++) await d.timers.at(-1)();
  await say(d, 'a', 'hbscramble');
  await say(d, 'a', 'hbscramble stop');
  await say(d, 'a', 'hbzoo on', { admin: true });
  await say(d, 'a', 'x y z');
  d.clock.t += WILD_GAP_MS;
  for (let i = 0; i < 10; i++) { d.clock.t += 2000; await say(d, i % 2 ? 'a' : 'b', 'x y z'); }
  const id = ids(d.posts.at(-1))[0];
  await press(d, 'a', id);
  english((await press(d, 'a', id)).whisper);
  await d.timers.at(-1)();
  assert.match(JSON.stringify(d.edits.at(-1)), /caught the/);
  const slash = async (commandName, sub, options = {}, manage = true) => {
    const base = { isChatInputCommand: () => true, isButton: () => false, isModalSubmit: () => false, inGuild: () => true, commandName, channelId: 'c2', guildId: 'g', user: { id: 'a' },
      memberPermissions: { has: (p) => manage && p === PermissionFlagsBits.ManageChannels },
      options: { getSubcommand: () => sub, getString: (k) => options[k] ?? null, getUser: () => ({ id: 'z', bot: false }) },
      reply: async (m) => english(typeof m === 'string' ? m : m.content) };
    await handleCommand(base, d);
    await handleEconomy(base, { store: d.store, baucua: { now: () => d.clock.t } });
  };
  for (const [sub, o] of [['word'], ['list', { language: 'vi' }], ['top', { language: 'vi' }], ['start', { language: 'en' }], ['start', { language: 'en' }], ['word'], ['add', { word: 'a b' }], ['add', { word: 'zebra' }],
    ['list', {}], ['remove', { word: 'zebra' }], ['remove', { word: 'zebra' }], ['stop']]) await slash('noitu', sub, o);
  for (let i = 0; i < 400; i++) d.store.addCustom('g', 'vi', `aaaa b${String(i).replace(/\d/g, (n) => 'cdeghiklmn'[n])}`);
  await slash('noitu', 'list', { language: 'vi' });
  await slash('noitu', 'add', {}, false);
  await slash('cash');
  await slash('top');
  await slash('give', null, { amount: '5k' });
  for (const error of ['self', 'range', 'poor', 'sendCap', 'recvCap', 'x']) english(giftReply({ error, coins: 1, left: 1 }, 'z', EN_T));
  for (const error of [undefined, 'closed', 'format', 'range', 'max', 'poor', 'x']) english(betReply('ga', { error, total: 1, coins: 1 }, EN_T));
  const modal = betModal('ga', 'm', 123_456_789, EN_T).toJSON();
  assert.ok(modal.components[0].components[0].label.length <= 45);
  english(modal, ...d.posts, ...d.edits);
});
test('tiếng Anh: trọn một ván Ma Sói, người chọn tiếng Việt vẫn đọc vai tiếng Việt', async () => {
  const d = setup();
  d.store.setLang('g', 'en');
  d.store.setLang('p7', 'vi');
  d.werewolf.random = () => 0;
  await say(d, 'p0', 'hbwerewolf');
  const [join, leave, start] = ids(d.posts[0]);
  english((await press(d, 'p0', start)).whisper, (await press(d, 'p9', leave)).whisper, (await press(d, 'p0', join)).whisper);
  for (let i = 1; i < 8; i++) await press(d, `p${i}`, join);
  d.werewolf.edit = async (c, id, m) => { d.edits.push([id, m]); };
  await press(d, 'p0', start);
  const names = Object.fromEntries(Object.entries(ROLES).map(([k, r]) => [EN[r.name], k]));
  const roles = {};
  for (let i = 0; i < 8; i++) {
    const { whisper } = await press(d, `p${i}`, ids(board(d))[0]);
    if (i === 7) { assert.match(whisper.content, /^Bạn là/); continue; }
    english(whisper);
    roles[`p${i}`] = names[/You are the \*\*\S+ (.+?)\*\*/.exec(whisper.content)[1]];
  }
  const wolf = who(roles, 'soi')[0];
  for (const [role, target] of [['tientri', wolf], ['baove', wolf]]) for (const p of who(roles, role)) english((await act(d, p, target)).update);
  for (const p of who(roles, 'soi')) english((await act(d, p, who(roles, 'dan')[0] ?? 'p7')).update);
  for (let i = 0; i < 12 && d.werewolf.active('c'); i++) await d.timers.at(-1)();
  assert.equal(d.werewolf.active('c'), false);
  english(...d.posts, ...d.edits);
});
test('bot chỉ giới thiệu lệnh tiếng Anh, và lệnh nào nhắc tới cũng gõ được', () => {
  const texts = Object.entries(EN).flat();
  const shown = texts.flatMap((x) => [...x.matchAll(/`(hb[^`]+)`/g)].map((m) => m[1]));
  assert.ok(shown.length > 100);
  const old = /^hb(nv|vi|cho|cau|can|san|tui|ban|thu|masoi|di|mua|moi|so|kyluc|mo|hien|bay|doi|dau)\b| (dung|nang|giun|song|ga|vit|tho|thu|bat|tat|bo)\b/;
  for (const c of shown) {
    assert.ok(parseCommand(c) && parseCommand(c).name !== 'unknown', c);
    assert.doesNotMatch(c, old);
  }
  const subs = command.toJSON().options.map((o) => o.name);
  const slash = ['noitu', ...economyCommands.map((c) => c.name)];
  for (const x of [...texts, ...readdirSync('src').map((f) => readFileSync(`src/${f}`, 'utf8'))]) {
    for (const [, sub] of x.matchAll(/`\/noitu (\w+)/g)) assert.ok(subs.includes(sub), sub);
    for (const [, name] of x.matchAll(/`\/(\w+)[ `\\]/g)) assert.ok(slash.includes(name), name);
  }
});
test('gõ lệnh / tên cũ thì được chỉ tên mới', async () => {
  const d = setup();
  const ask = async (commandName, sub) => {
    let said;
    const i = { isChatInputCommand: () => true, isButton: () => false, isModalSubmit: () => false, inGuild: () => true, commandName, channelId: 'c', guildId: 'g', user: { id: 'a' },
      memberPermissions: { has: () => false }, options: { getSubcommand: () => sub, getString: () => null }, reply: async (m) => { said = m.content; } };
    await handleCommand(i, d);
    await handleEconomy(i, d);
    return said;
  };
  assert.match(await ask('choxu'), /\*\*\/give\*\*/);
  assert.match(await ask('noitu', 'batdau'), /\*\*\/noitu start\*\*/);
  assert.match(await ask('noitu', 'themtu'), /\*\*\/noitu add\*\*/);
});
