import {
  ActionRowBuilder, ActivityType, ButtonBuilder, ButtonStyle, Client, escapeMarkdown, Events, GatewayIntentBits, MessageFlags, Partials,
  PermissionFlagsBits, SlashCommandBuilder, InteractionContextType,
} from 'discord.js';
import { readFileSync } from 'node:fs';
import { EN_MIN_LETTERS, LANGS, parse, key, tail } from './text.js';
import { FALLBACK, loadAnimals, loadDice, loadTiles, loadReactions } from './emoji.js';
import { BAUCUA, BauCua, betModal, betReply } from './baucua.js';
import { TAIXIU, TaiXiu } from './taixiu.js';
import { RACE, Race } from './race.js';
import { AUCTION_PREFIX, Auction } from './auction.js';
import { BALLOON_PREFIX, Balloon } from './balloon.js';
import { Countdown } from './countdown.js';
import { Pace } from './pace.js';
import { Pot } from './pot.js';
import { COIN, GIFT_DAILY, giftReply, parseAmount } from './economy.js';
import { EN_T, VI, speak } from './lang.js';
import { REUSE_AFTER } from './store.js';
import { TAIL_WINS } from './game.js';
import { giftLine } from './gift.js';
import { HELP_PREFIX, handleHelp, helpMessage } from './help.js';
import { OOPS, RUN_PREFIX, handleAction, handlePrefix } from './prefix.js';
import { FISH_PREFIX, Fishing } from './fishing.js';
import { AutoHunt } from './auto.js';
import { Hunting } from './hunting.js';
import { Progress } from './progress.js';
import { TRIVIA_PREFIX, Trivia } from './trivia.js';
import { MEANING_PREFIX } from './meaning.js';
import { WORDLE_PREFIX, Wordle } from './wordle.js';
import { VTV_NEXT, VuaTiengViet, answerButtons } from './vtv.js';
import { WILD_PREFIX, Wild } from './wild.js';
import { WOLF_PREFIX, Werewolf } from './werewolf.js';

// Từ không có trong từ điển chỉ thả ❌, không trả lời để kênh đỡ rối.
const EXPLAIN = {
  vi: {
    next: ({ word }) => `**${word}** hợp lệ. Bot chưa kiểm tra được đường nối nên chưa tính lượt. Bạn gửi lại sau nhé.`,
    used: ({ wait }) => `Từ này đã được sử dụng trong ${REUSE_AFTER} lượt gần đây. Bạn có thể dùng lại sau **${wait}** lượt nữa.`,
    link: ({ need }) => `Từ phải bắt đầu bằng **${need}**.`,
    twice: () => 'Bạn vừa nối rồi, chờ người khác nối tiếp nhé.',
    unsure: ({ word }) => `Chưa tra được **${word}** vì từ điển online đang lỗi. Bạn gửi lại sau nhé.`,
  },
  en: {
    next: ({ word }) => `**${word}** is valid. Could not check for a next word. This turn hasn't been scored. Please try again later.`,
    used: ({ wait }) => `This word was used in the last ${REUSE_AFTER} turns. You can use it again in **${wait}** more ${wait === 1 ? 'turn' : 'turns'}.`,
    link: ({ need }) => `The word must start with **${need.toUpperCase()}**.`,
    twice: () => 'You just played. Wait for someone else to go next.',
    short: () => `The word must have at least ${EN_MIN_LETTERS} letters.`,
    unsure: ({ word }) => `Could not look up **${word}** because the online dictionary is down. Please try again later.`,
  },
};

/** Lệnh `/` đã đổi tên. Discord có thể còn hiện tên cũ một lúc, gõ vào thì bot chỉ tên mới. */
const RENAMED = { vi: 'cash', bxhxu: 'top', choxu: 'give' };
const RENAMED_SUB = { batdau: 'start', dung: 'stop', tu: 'word', bxh: 'top', themtu: 'add', xoatu: 'remove', dsthem: 'list' };
const renamed = (t, name) => t`Lệnh này đã đổi tên thành **/${name}**. Nếu chưa thấy, tải lại Discord nhé.`;
const ADMIN = new Set(['add', 'remove']);
const SOURCE_PREFIX = 'noitu-source:';
const QUESTION = '❓';
const pendingQuestions = new Set();
/** Nghĩa viết tay cho các từ mà Wiktionary tiếng Việt chưa có. */
export const OWN_MEANINGS = new Map(readFileSync(new URL('../data/meanings-vi.txt', import.meta.url), 'utf8')
  .split(/\r?\n/).filter((line) => line && !line.startsWith('#'))
  .map((line) => { const at = line.indexOf(' = '); return [key(line.slice(0, at)), line.slice(at + 3).trim()]; }));
const SOURCE_NAMES = {
  'api.dictionaryapi.dev': 'DictionaryAPI',
  'en.wiktionary.org': 'Wiktionary EN',
  'vi.wiktionary.org': 'Wiktionary VI',
};

function definitionLines(entries) {
  const senses = new Map();
  const count = Math.max(...entries.map(({ definitions }) => definitions.length));
  // Xét nghĩa theo thứ tự của từng nguồn để nguồn nào cũng có cơ hội xuất hiện.
  for (let i = 0; i < count; i++) {
    for (const { url, definitions } of entries) {
      const text = definitions[i]?.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const normalized = text.normalize('NFC').toLowerCase().replace(/[.!?]+$/, '');
      if (!senses.has(normalized)) senses.set(normalized, { text, urls: new Set() });
      senses.get(normalized).urls.add(url);
    }
  }
  return [...senses.values()].slice(0, 4).map(({ text, urls }) => {
    const excerpt = text.length > 220 ? text.slice(0, 217) + '…' : text;
    const links = [...urls].map((url) => `[${SOURCE_NAMES[new URL(url).hostname]}](<${url}>)`);
    return `- ${escapeMarkdown(excerpt)}\n  ${links.join(' · ')}`;
  });
}

function sourceButton(lang, kind, word) {
  return new ActionRowBuilder().addComponents(new ButtonBuilder()
    .setCustomId(`${SOURCE_PREFIX}${lang}:${kind}:${word}`)
    .setLabel('?').setStyle(ButtonStyle.Secondary));
}

async function explainSource({ lang, kind, word }, { store, dict }) {
  const vi = lang === 'vi';
  const encoded = encodeURIComponent(word);
  const wiki = (host) => `[${host}](<https://${host}/wiki/Special:Search?search=${encoded}>)`;
  const api = `[DictionaryAPI](<https://api.dictionaryapi.dev/api/v2/entries/en/${encoded}>)`;
  const sources = vi ? [wiki('vi.wiktionary.org'), wiki('en.wiktionary.org')] : [api, wiki('en.wiktionary.org')];
  let detail;
  switch (kind) {
    case 'local':
      detail = vi
        ? 'Có trong dữ liệu bot, trích từ [undertheseanlp/dictionary](<https://github.com/undertheseanlp/dictionary>).'
        : 'Found in the bundled [an-array-of-english-words 2.0.0](<https://www.npmjs.com/package/an-array-of-english-words/v/2.0.0>) word list.';
      detail += '\n' + (vi ? 'Tra thêm' : 'Look up') + ' · ' + sources.join(' · ');
      break;
    case 'custom':
      detail = vi ? 'Từ do server thêm qua `/noitu add`. Xem danh sách bằng `/noitu list`.'
        : 'Added by this server via `/noitu add`. See the list with `/noitu list`.';
      break;
    case 'online': {
      let url = store.onlineSource(lang, word);
      if (!url) {
        const found = await dict.online(lang, word, (source) => { url = source; });
        if (found === false) return explainSource({ lang, word, kind: 'unknown' }, { store, dict });
        if (url) store.saveOnline(lang, word, true, url);
      }
      detail = url ? (vi ? `Bot đã xác nhận từ này trong [từ điển trực tuyến](<${url}>).` : `The bot verified this word in the [English dictionary entry](<${url}>).`)
        : (vi ? 'Kết quả cũ đã xác nhận từ. Tra lại tại' : 'An older lookup confirmed this word. Check again at') + ' ' + sources.join(' · ');
      break;
    }
    case 'unknown':
      detail = (vi ? 'Bot chưa tìm thấy mục từ trong các nguồn đang dùng.' : 'No eligible definition found. Entries with only proper names are excluded except months and weekdays.') + ' ' + sources.join(' · ');
      break;
    case 'unsure':
      detail = (vi ? 'Lượt tra gặp lỗi ở ít nhất một nguồn.' : 'At least one source failed during lookup.') + ' ' + sources.join(' · ');
      break;
    default:
      return;
  }
  return { content: `**${word}**\n${detail}`, flags: MessageFlags.SuppressEmbeds, allowedMentions: { parse: [] } };
}

export async function handleSource(interaction, deps) {
  if (!interaction.isButton() || !interaction.customId.startsWith(SOURCE_PREFIX) || !interaction.inGuild()) return;
  const [lang, kind, word] = interaction.customId.slice(SOURCE_PREFIX.length).split(':');
  const deferred = kind === 'online' && !deps.store.onlineSource(lang, word);
  if (deferred) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const payload = await explainSource({ lang, kind, word }, deps);
  if (deferred) return interaction.editReply(payload);
  return interaction.reply({ ...payload, flags: payload.flags | MessageFlags.Ephemeral });
}

/** Nghĩa của một từ kèm nguồn. `vi`: phần lời của bot bằng tiếng Việt. `found` là false nếu không lấy được nghĩa. */
async function meaningOf(lang, word, { store, dict }, vi = lang === 'vi') {
  const own = lang === 'vi' ? OWN_MEANINGS.get(key(word)) : undefined;
  if (own && vi) return { content: `**${escapeMarkdown(word)}**\n- ${escapeMarkdown(own)}`, found: true };
  const preferred = store.onlineSource(lang, word);
  const entries = await dict.online.definitions(lang, word, preferred);
  const lines = [`**${escapeMarkdown(word)}**`];
  if (entries.length) {
    for (const line of definitionLines(entries)) {
      if (lines.join('\n').length + line.length + 1 > 2000) break;
      lines.push(line);
    }
  } else {
    lines.push(vi ? 'Chưa lấy được định nghĩa từ nguồn trực tuyến.' : 'No definition available from the online sources.');
    const wiki = lang === 'vi' ? 'vi.wiktionary.org' : 'en.wiktionary.org';
    const url = preferred ?? `https://${wiki}/wiki/Special:Search?search=${encodeURIComponent(word)}`;
    lines.push(`[${vi ? 'Tra từ' : 'Look up this word'}](<${url}>)`);
  }
  return { content: lines.join('\n'), found: entries.length > 0 };
}

/** Nghĩa đã tra, vì sau một ván cả kênh thường cùng bấm xem một từ. */
const meanings = new Map();
const MEANINGS_MAX = 200;
/** Các tin đã có người bấm xem nghĩa. */
const explained = new Set();
/**
 * Nút xem nghĩa đáp án Wordle và Vua Tiếng Việt. Người bấm đầu tiên thì cả kênh cùng thấy, những lần sau chỉ người bấm thấy để khỏi lặp.
 * Từ của ngày nằm trong tin riêng nên nghĩa cũng riêng, vì người khác trong server có thể chưa đoán.
 */
async function handleMeaning(interaction, deps) {
  const [lang, word] = interaction.customId.slice(MEANING_PREFIX.length).split(':');
  const { message, guildId, user } = interaction;
  const alone = message.flags.has(MessageFlags.Ephemeral) || explained.has(message.id);
  if (!alone) {
    if (explained.size >= MEANINGS_MAX) explained.delete(explained.values().next().value);
    explained.add(message.id);
  }
  await interaction.deferReply(alone ? { flags: MessageFlags.Ephemeral } : {}); // tra mạng có thể lâu hơn 3 giây
  const t = speak(deps.store, guildId, alone ? user.id : undefined);
  const id = `${t.lang}:${lang}:${word}`;
  let content = meanings.get(id);
  if (!content) {
    const r = await meaningOf(lang, word, deps, t.lang === 'vi');
    content = r.content;
    if (r.found) {
      if (meanings.size >= MEANINGS_MAX) meanings.delete(meanings.keys().next().value);
      meanings.set(id, content);
    }
  }
  return interaction.editReply({ content, flags: MessageFlags.SuppressEmbeds, allowedMentions: { parse: [] } });
}

export async function handleQuestion(reaction, user, deps) {
  if (reaction.emoji.name !== QUESTION || user.bot) return;
  let message = reaction.message;
  const source = deps.store.turnSource(message.id);
  if (!source || source.explained || pendingQuestions.has(message.id)) return;
  const id = message.id;
  pendingQuestions.add(id);
  try {
    if (user.partial && (await user.fetch()).bot) return;
    if (message.partial) message = await message.fetch();
    const { lang, word } = source;
    const { content } = await meaningOf(lang, word, deps);
    await message.reply({
      content,
      flags: MessageFlags.SuppressEmbeds,
      allowedMentions: { parse: [], repliedUser: false },
      failIfNotExists: true,
    });
    deps.store.markTurnExplained(id);
  } finally {
    pendingQuestions.delete(id);
  }
}

/** Đặt tên và mô tả. Ai dùng Discord tiếng Anh thì thấy mô tả tiếng Anh. */
function named(builder, name, text) {
  const say = typeof text === 'function' ? text : (t) => t(text);
  return builder.setName(name).setDescription(say(VI)).setDescriptionLocalizations({ 'en-US': say(EN_T), 'en-GB': say(EN_T) });
}
const langOption = (required) => (o) =>
  named(o, 'language', 'Ngôn ngữ').setRequired(required)
    .addChoices(...Object.entries(LANGS).map(([value, name]) => ({ name, value })));

export const command = named(new SlashCommandBuilder(), 'noitu', 'Trò chơi nối từ')
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) => named(s, 'start', 'Mở ván trong kênh này').addStringOption(langOption(true)))
  .addSubcommand((s) => named(s, 'stop', 'Dừng ván trong kênh này'))
  .addSubcommand((s) => named(s, 'word', 'Xem từ hiện tại'))
  .addSubcommand((s) => named(s, 'top', 'Bảng xếp hạng').addStringOption(langOption(false)))
  .addSubcommand((s) => named(s, 'add', 'Thêm từ còn thiếu (cần quyền Quản lý kênh)')
    .addStringOption((o) => named(o, 'word', 'Từ cần thêm').setRequired(true).setMaxLength(60)))
  .addSubcommand((s) => named(s, 'remove', 'Xoá từ đã thêm bằng /noitu add (cần quyền Quản lý kênh)')
    .addStringOption((o) => named(o, 'word', 'Từ cần xoá').setRequired(true).setMaxLength(60))
    .addStringOption(langOption(false)))
  .addSubcommand((s) => named(s, 'list', 'Xem các từ server đã thêm').addStringOption(langOption(false)));

export const economyCommands = [
  named(new SlashCommandBuilder(), 'baucua', 'Mở ván bầu cua tôm cá trong kênh này')
    .setContexts(InteractionContextType.Guild),
  named(new SlashCommandBuilder(), 'taixiu', 'Mở ván tài xỉu trong kênh này')
    .setContexts(InteractionContextType.Guild),
  named(new SlashCommandBuilder(), 'wordle', 'Đoán từ của ngày, chỉ bạn thấy bảng đoán').setContexts(InteractionContextType.Guild),
  named(new SlashCommandBuilder(), 'help', 'Xem các trò chơi và lệnh của bot').setContexts(InteractionContextType.Guild),
  named(new SlashCommandBuilder(), 'cash', 'Xem số xu của bạn').setContexts(InteractionContextType.Guild),
  named(new SlashCommandBuilder(), 'top', 'Ai nhiều xu nhất server').setContexts(InteractionContextType.Guild),
  named(new SlashCommandBuilder(), 'give', (t) => t`Cho người khác xu (mỗi ngày tối đa ${t.coins(GIFT_DAILY)})`)
    .setContexts(InteractionContextType.Guild)
    .addUserOption((o) => named(o, 'user', 'Người nhận').setRequired(true))
    .addStringOption((o) => named(o, 'amount', 'Số xu, ví dụ 5000, 5.000 hoặc 5k').setRequired(true).setMaxLength(12)),
];

/** Lệnh /baucua, /taixiu, /cash, /top, /give, nút chọn cửa và ô nhập số xu (cả đua vịt). */
export async function handleEconomy(interaction, { store, baucua, taixiu, race, countdown }) {
  if (!interaction.inGuild()) return;
  const { channelId, guildId, user } = interaction;
  const t = speak(store, guildId, user.id);
  const whisper = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  if (interaction.isChatInputCommand()) {
    if (Object.hasOwn(RENAMED, interaction.commandName)) return whisper(renamed(t, RENAMED[interaction.commandName]));
    if (interaction.commandName === 'cash') {
      const { sent, received } = store.giftedToday(guildId, user.id, baucua.now());
      return whisper([
        t`Bạn đang có **${t.coins(store.coins(guildId, user.id))}** ${COIN}. Nối từ đúng để kiếm thêm, gõ \`/baucua\` hoặc \`/taixiu\` để cược.`,
        t`Hôm nay còn cho được **${t.coins(GIFT_DAILY - sent)}** và nhận được **${t.coins(GIFT_DAILY - received)}** ${COIN}.`,
      ].join('\n'));
    }
    if (interaction.commandName === 'give') {
      const to = interaction.options.getUser('user', true);
      if (to.bot) return whisper(t('Không cho bot xu được.'));
      const amount = parseAmount(interaction.options.getString('amount', true));
      if (amount === null) return whisper(t('Số xu không hợp lệ. Nhập số như 5000, 5.000 hoặc 5k.'));
      const r = store.gift({ guildId, from: user.id, to: to.id, amount, now: baucua.now() });
      if (r.error) return interaction.reply({ content: giftReply(r, to.id, t), flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      return interaction.reply({ content: giftLine(t, guildId, user.id, to.id, amount), allowedMentions: { parse: [] } });
    }
    if (interaction.commandName === 'top') {
      const list = store.richest(guildId).map((r, i) => `${i + 1}. <@${r.user_id}>: ${t.coins(r.coins)} 🪙`).join('\n');
      return interaction.reply({ content: t`💰 **Bảng xếp hạng xu**\n${list || t('Chưa có ai.')}`, allowedMentions: { parse: [] } });
    }
    const [table, info] = { baucua: [baucua, BAUCUA], taixiu: [taixiu, TAIXIU] }[interaction.commandName] ?? [];
    if (table) {
      // Bảng là câu trả lời của lệnh, nên bot không cần quyền gửi tin để mở ván.
      const raw = {
        post: async (_, board) => (await interaction.reply({ ...board, withResponse: true })).resource.message.id,
        edit: (_, id, board) => interaction.editReply(board),
      };
      const via = countdown?.wrap(raw, () => speak(store, guildId)) ?? raw;
      let boardId;
      const opened = await table.open(channelId, guildId, {
        post: async (id, board) => (boardId = await via.post(id, board)),
        edit: (board) => via.edit(channelId, boardId, board),
        followUp: async (msg) => (await interaction.followUp(msg)).id,
        editFollowUp: (id, msg) => interaction.webhook.editMessage(id, msg),
      });
      if (!opened) return whisper(info.busy(t));
    }
    return;
  }
  for (const [table, info] of [[baucua, BAUCUA], [taixiu, TAIXIU], [race, RACE]]) {
    if (interaction.isButton() && interaction.customId.startsWith(info.button)) {
      const pick = interaction.customId.slice(info.button.length);
      const round = store.bcRound(channelId, table.kind);
      if (!round || round.message_id !== interaction.message.id || round.ends_at <= table.now()) {
        return whisper(betReply(pick, { error: 'closed' }, t, info));
      }
      return interaction.showModal(betModal(pick, interaction.message.id, store.coins(guildId, user.id), t, info));
    }
    if (interaction.isModalSubmit() && interaction.customId.startsWith(info.modal)) {
      const [pick, messageId] = interaction.customId.slice(info.modal.length).split(':');
      const text = interaction.fields.getTextInputValue('amount');
      return whisper(betReply(pick, table.bet({ channelId, messageId, userId: user.id, animal: pick, text }), t, info));
    }
  }
}

const LIST_LIMIT = 1800; // Discord giới hạn 2000 ký tự mỗi tin

function joinWords(words, t) {
  let text = '';
  for (const [i, w] of words.entries()) {
    const next = text ? `${text}, ${w}` : w;
    if (next.length > LIST_LIMIT) return t`${text}… và ${words.length - i} từ nữa`;
    text = next;
  }
  return text;
}

export const prompt = (lang, word) =>
  lang === 'vi'
    ? `**${word}** → nối bằng từ 2 tiếng bắt đầu bằng **${tail('vi', word)}**`
    : `**${word}** → next word starts with **${tail('en', word).toUpperCase()}**`;

export async function handleMessage(message, game, reactions = FALLBACK) {
  if (message.author.bot || !message.inGuild()) return;
  const turn = await game.play({ channelId: message.channelId, userId: message.author.id, text: message.content });
  if (!turn) return;
  const accepted = turn.result === 'ok' || turn.result === 'win' || turn.reason === 'next';
  const kind = accepted ? game.dict.sourceKind(message.guildId, turn.lang, turn.word) : (turn.reason ?? turn.result);
  const components = turn.reason === 'next' || kind === 'unsure'
    ? [sourceButton(turn.lang, kind, turn.word)] : [];
  const reply = (content) => message.reply({ content, components, allowedMentions: { parse: [], repliedUser: false } })
    .catch((e) => console.error('Không trả lời được:', e.message));
  const announce = (msg) => message.channel.send(msg).catch((e) => console.error('Không gửi được tin nối từ:', e.message));
  // Reaction lỗi (tin bị xoá, thiếu quyền) vẫn phải báo từ mới, vì ván đã đổi.
  const react = (kind) => message.react(reactions[kind]).catch((e) => {
    if (reactions[kind] === FALLBACK[kind]) throw e;
    return message.react(FALLBACK[kind]); // emoji động bị xoá thì dùng emoji thường
  }).catch((e) => console.error('Không thả được reaction:', e.message));
  await react(turn.result === 'win' ? 'ok' : turn.result);
  if (turn.count >= 1 && turn.count <= TAIL_WINS) await react(turn.count);
  if (turn.result === 'ok' || turn.result === 'win') {
    try {
      game.store.saveTurnSource(message.id, turn.lang, turn.word, kind);
      await message.react(QUESTION);
    } catch (e) {
      console.error('Không thêm được ❓:', e.message);
    }
  }
  const explain = EXPLAIN[turn.lang]?.[turn.reason ?? turn.result];
  if (explain) {
    await reply(explain(turn));
  }
  if (turn.result === 'ok' && turn.count === TAIL_WINS - 1) {
    await announce({
      content: `🔥 **${tail(turn.lang, turn.word).toUpperCase()}**: ${turn.count}/${TAIL_WINS}. One more word ending in this letter wins!`,
    });
  }
  if (turn.result === 'win') {
    const { lang } = turn;
    const why = turn.byCount
      ? `🏆 **${turn.word}** is the ${TAIL_WINS}th word ending in **${tail(lang, turn.word).toUpperCase()}**. <@${message.author.id}> wins!`
      : lang === 'en'
        ? `🏆 No available word follows **${turn.word}**. <@${message.author.id}> wins!`
        : `🏆 Không còn từ nào nối được **${turn.word}**, <@${message.author.id}> thắng!`;
    // Ván mới có thể đã bị dừng trong lúc chờ thả reaction.
    const next = game.store.game(message.channelId)?.current === turn.next
      ? `\n${lang === 'en' ? 'New round' : 'Ván mới'}: ${prompt(lang, turn.next)}` : '';
    await announce({
      content: why + next,
      allowedMentions: { parse: [] },
    });
  }
  return turn;
}

export async function handleCommand(interaction, { game, store, dict, vtv, werewolf }) {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'noitu' || !interaction.inGuild()) return;
  const { channelId, guildId, options } = interaction;
  const t = speak(store, guildId, interaction.user?.id);
  const all = speak(store, guildId); // tin mở và dừng ván là cho cả kênh
  const sub = options.getSubcommand();
  const whisper = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  if (Object.hasOwn(RENAMED_SUB, sub)) return whisper(renamed(t, `noitu ${RENAMED_SUB[sub]}`));
  if (ADMIN.has(sub) && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
    return whisper(t('Bạn cần quyền **Quản lý kênh** để dùng lệnh này.'));
  }
  const current = store.game(channelId);

  const chosenLang = () => options.getString('language') ?? current?.lang ?? 'vi';

  if (sub === 'remove') {
    const lang = chosenLang();
    const word = key(options.getString('word').trim().replace(/\s+/g, ' '));
    return store.removeCustom(guildId, lang, word)
      ? interaction.reply({ content: t`🗑️ Đã xoá **${word}** khỏi từ ${t(LANGS[lang])} server tự thêm.`, allowedMentions: { parse: [] } })
      : whisper(t`Từ này không có trong danh sách ${t(LANGS[lang])} server tự thêm. Xem danh sách bằng \`/noitu list\`.`);
  }
  if (sub === 'list') {
    const lang = chosenLang();
    const words = store.customWords(guildId, lang);
    return whisper(words.length
      ? t`📖 **Từ ${t(LANGS[lang])} server đã thêm (${words.length})**\n${joinWords(words, t)}`
      : t`Server chưa thêm từ ${t(LANGS[lang])} nào.`);
  }
  if (sub === 'top') {
    const lang = chosenLang();
    const rows = store.top(guildId, lang);
    const list = rows.map((r, i) => t`${i + 1}. <@${r.user_id}>: ${r.points} điểm`).join('\n');
    return interaction.reply({
      content: t`🏅 **Bảng xếp hạng ${t(LANGS[lang])}**\n${list || t('Chưa có ai ghi điểm.')}`,
      allowedMentions: { parse: [] },
    });
  }
  if (sub === 'start') {
    if (current) return whisper(t`Kênh này đang có ván ${t(LANGS[current.lang])}. Dùng \`/noitu stop\` trước nếu muốn mở ván khác.`);
    // Hai trò này cũng đọc tin nhắn trong kênh, chơi chung thì lời nói thường sẽ bị chấm là từ sai.
    if (vtv?.active(channelId) || werewolf?.active(channelId)) {
      return whisper(t('Kênh này đang chơi Vua Tiếng Việt hoặc Ma Sói. Chờ xong rồi mở ván nối từ nhé.'));
    }
    const lang = options.getString('language');
    const { word } = game.start(channelId, guildId, lang);
    return interaction.reply(all`🎮 Bắt đầu nối từ **${all(LANGS[lang])}**!\n${prompt(lang, word)}`);
  }

  if (!current) return whisper(t('Kênh này chưa có ván nào. Dùng `/noitu start` để mở.'));
  if (sub === 'word') return interaction.reply(prompt(current.lang, current.current));
  if (sub === 'stop') {
    game.stop(channelId);
    return interaction.reply(all('🛑 Đã dừng ván nối từ. Điểm vẫn được giữ.'));
  }
  if (sub === 'add') {
    const word = parse(current.lang, options.getString('word'));
    if (!word || (current.lang === 'en' && word.length < EN_MIN_LETTERS)) {
      return whisper(current.lang === 'vi' ? t('Từ phải có đúng 2 tiếng.') : t`Từ phải là 1 từ tiếng Anh, ít nhất ${EN_MIN_LETTERS} chữ cái.`);
    }
    dict.add(guildId, current.lang, word);
    return interaction.reply(t`📖 Đã thêm **${key(word)}** vào từ điển ${t(LANGS[current.lang])} của server.`);
  }
}

/** Lệnh /wordle, nút, menu và ô nhập của câu cá, đố vui, đoán từ, Vua Tiếng Việt, thú hoang và Ma Sói. */
export async function handleGames(interaction, deps) {
  const { store, vtv, wild, werewolf, fishing, trivia, wordle } = deps;
  if (interaction.inGuild() && interaction.isChatInputCommand?.() && interaction.commandName === 'help') {
    const msg = helpMessage(speak(store, interaction.guildId, interaction.user.id), interaction.user.id);
    return interaction.reply({ ...msg, flags: msg.flags | MessageFlags.Ephemeral });
  }
  if (interaction.inGuild() && interaction.customId?.startsWith(MEANING_PREFIX)) {
    return handleMeaning(interaction, deps);
  }
  if (interaction.inGuild() && (interaction.isChatInputCommand?.() ? interaction.commandName === 'wordle' : interaction.customId?.startsWith(WORDLE_PREFIX))) {
    return wordle.handle(interaction);
  }
  if (!interaction.inGuild() || !(interaction.isButton() || interaction.isStringSelectMenu())) return;
  const { customId, channelId, guildId, user } = interaction;
  const t = speak(store, guildId, user.id);
  const whisper = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (customId.startsWith(HELP_PREFIX)) return handleHelp(interaction, t);
  if (customId.startsWith(RUN_PREFIX)) return handleAction(interaction, deps);
  if (customId.startsWith(WOLF_PREFIX)) return werewolf.handle(interaction);
  if (customId.startsWith(AUCTION_PREFIX)) return deps.auction.handle(interaction);
  if (customId.startsWith(BALLOON_PREFIX)) return deps.balloon.handle(interaction);
  if (customId.startsWith(FISH_PREFIX)) {
    return fishing.handle({ customId, guildId, user, whisper, update: (msg) => interaction.update({ ...msg, allowedMentions: { parse: [] } }) });
  }
  if (customId.startsWith(TRIVIA_PREFIX)) return whisper(trivia.pick(customId, channelId, user.id, t));
  if (customId === VTV_NEXT || customId.startsWith(`${VTV_NEXT}:`)) {
    if (store.game(channelId)) return whisper(t('Kênh này đang có ván nối từ, sang kênh khác chơi nhé.'));
    if (werewolf.active(channelId)) return whisper(t('Kênh này đang chơi Ma Sói, chờ xong ván nhé.'));
    if (vtv.active(channelId)) return whisper(t('Kênh này đang có câu chưa giải.'));
    await Promise.all([interaction.update({ components: answerButtons(customId.slice(VTV_NEXT.length + 1), t, false) }), vtv.start(channelId, guildId, { owner: user.id })]);
    return;
  }
  if (customId.startsWith(WILD_PREFIX)) {
    const problem = wild.chase(customId.slice(WILD_PREFIX.length), guildId, user.id);
    return problem ? whisper(problem) : interaction.deferUpdate();
  }
}

/** Một tin nhắn: lệnh `hb` trước, rồi đáp án Vua Tiếng Việt, cuối cùng mới chấm nối từ. */
export async function handleChat(message, deps, reactions) {
  if (message.author.bot || !message.inGuild()) return;
  if (await handlePrefix(message, deps)) return;
  if (await deps.vtv.guess(message)) return;
  const turn = await handleMessage(message, deps.game, reactions);
  if (turn?.result === 'ok' || turn?.result === 'win') deps.progress.bump(message.guildId, message.author.id, 'noitu', (deps.now ?? Date.now)());
  await deps.wild.tick(message);
}

/** Báo lỗi cho người vừa bấm, thay vì để Discord hiện "Tương tác này thất bại". */
export async function apologize(interaction, store) {
  if (!interaction.isRepliable?.()) return;
  const msg = { content: OOPS(speak(store, interaction.guildId, interaction.user.id)), flags: MessageFlags.Ephemeral };
  await (interaction.replied || interaction.deferred ? interaction.followUp(msg) : interaction.reply(msg)).catch(() => {});
}

export function createBot(deps) {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildMessageReactions],
    partials: [Partials.Message, Partials.Reaction, Partials.User],
    presence: { activities: [{ type: ActivityType.Custom, name: 'help', state: 'hbhelp · /help' }] },
  });
  let reactions = FALLBACK;
  let animals = {};
  let dice = {};
  let tiles = null;
  const channel = (id) => client.channels.fetch(id);
  const { store, dict } = deps;
  const countdown = new Countdown();
  const { post, edit } = countdown.wrap({
    post: async (id, msg) => (await (await channel(id)).send(msg)).id,
    edit: async (id, messageId, msg) => { await (await channel(id)).messages.edit(messageId, msg); },
  }, (id) => speak(store, client.channels.cache.get(id)?.guildId));
  const pace = new Pace();
  const { sleep, track } = pace;
  const baucua = new BauCua({ store, emoji: (id) => animals[id] ?? null, post, edit, sleep, track });
  const taixiu = new TaiXiu({ store, emoji: (id) => dice[id] ?? animals[id] ?? null, post, edit, sleep, track });
  const race = new Race({ store, post, edit, sleep, track });
  const progress = new Progress(store);
  const pot = new Pot({ store, progress });
  pot.refundAll(); // ván bị cắt ngang ở lần chạy trước
  const hunting = new Hunting({ progress });
  const all = {
    ...deps, countdown, baucua, taixiu, race, progress, hunting,
    auto: new AutoHunt({ progress, hunting, post }),
    auction: new Auction({ store, progress, pot, post, edit, sleep, track }),
    balloon: new Balloon({ store, progress, pot, post, edit }),
    fishing: new Fishing({ progress }),
    vtv: new VuaTiengViet({ store, progress, dict, post, edit }),
    trivia: new Trivia({ store, progress, post, edit }),
    wordle: new Wordle({ store, progress, dict, tiles: () => tiles }),
    wild: new Wild({ store, hunting, post, edit }),
    werewolf: new Werewolf({ store, post, edit }),
  };
  client.once(Events.ClientReady, async (c) => {
    console.log(`Đã đăng nhập: ${c.user.tag}`);
    try {
      await c.application.commands.set([command, ...economyCommands]);
    } catch (e) {
      console.error('Không đăng ký được lệnh:', e);
    }
    try {
      reactions = await loadReactions(c.application.emojis);
    } catch (e) {
      console.error('Không lấy được emoji động, dùng emoji thường:', e.message);
    }
    try {
      animals = await loadAnimals(c.application.emojis);
    } catch (e) {
      console.error('Không lấy được emoji con vật, dùng emoji thường:', e.message);
    }
    // Không chờ: ván còn dở phải được trả thưởng ngay, chưa có hình thì dùng emoji thường.
    loadDice(c.application.emojis).then((loaded) => { dice = loaded; })
      .catch((e) => console.error('Không lấy được emoji xúc xắc, dùng emoji thường:', e.message));
    // Lần đầu phải tải lên hơn 100 ô nên mất vài phút, trong lúc đó bảng dùng emoji thường.
    loadTiles(c.application.emojis).then((loaded) => { tiles = loaded; })
      .catch((e) => console.error('Không lấy được ô chữ Wordle, dùng emoji thường:', e.message));
    baucua.resume(); // ván cược còn dở lúc bot tắt
    taixiu.resume();
    race.resume();
    all.auto.resume(); // nhắc các robot đã về lúc bot tắt
  });
  client.on(Events.MessageCreate, (m) => handleChat(m, all, reactions).catch((e) => console.error('Lỗi xử lý tin nhắn:', e)));
  client.on(Events.MessageReactionAdd, (reaction, user) => {
    handleQuestion(reaction, user, deps).catch((e) => console.error('Không gửi được nguồn từ:', e.message));
  });
  client.on(Events.InteractionCreate, (i) => Promise.all([handleCommand(i, all), handleEconomy(i, all), handleSource(i, all), handleGames(i, all)])
    .catch((e) => { console.error('Lỗi xử lý lệnh:', e); return apologize(i, store); }));
  client.finish = () => pace.finish(); // gọi trước khi tắt bot
  client.on(Events.Error, (e) => console.error('Lỗi kết nối:', e));
  return client;
}
