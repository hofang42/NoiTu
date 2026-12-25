import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { COIN, GIFT_DAILY, formatCoins, giftReply, parseAmount } from './economy.js';
import { BEASTS, FIRST_BONUS, FISH, FISH_MS, HUNT_MS, HUNT_ODDS, RODS, TIERS, draw } from './loot.js';
import { MIN_PLAYERS } from './werewolf.js';
import { bonusText } from './wild.js';

export const PREFIX = 'hb';

const ALIASES = {
  help: ['help', 'trogiup', 'lenh'],
  daily: ['daily', 'diemdanh'],
  vi: ['vi', 'xu', 'cash'],
  top: ['top', 'bxh'],
  cho: ['cho', 'give'],
  bc: ['bc', 'baucua'],
  vtv: ['vtv', 'vuatiengviet'],
  cau: ['cau', 'cauca', 'fish'],
  can: ['can', 'cancau', 'rod'],
  san: ['san', 'hunt'],
  tui: ['tui', 'inv'],
  ban: ['ban', 'sell'],
  thu: ['thu', 'zoo'],
  masoi: ['masoi', 'ms'],
};
const COMMANDS = new Map(Object.entries(ALIASES).flatMap(([name, list]) => list.map((a) => [a, name])));

/**
 * Tách lệnh từ tin nhắn: `hbdaily`, `hb daily`, `HB cho @ban 5k`.
 * null nếu không phải lệnh, để tin đó vẫn được chấm nối từ như thường.
 */
export function parseCommand(text) {
  const words = text.normalize('NFC').toLowerCase().trim().split(/\s+/);
  if (words[0] === PREFIX) {
    if (words.length === 1) return { name: 'help', args: [] };
    return { name: COMMANDS.get(words[1]) ?? 'unknown', args: words.slice(2) };
  }
  const name = words[0].startsWith(PREFIX) && COMMANDS.get(words[0].slice(PREFIX.length));
  return name ? { name, args: words.slice(1) } : null;
}

const HELP = [
  '**Xu**',
  '`hbdaily` điểm danh nhận xu, giữ chuỗi 7 ngày để nhận nhiều nhất',
  '`hbvi` xem xu · `hbtop` ai nhiều xu nhất · `hbcho @bạn 5k` cho xu',
  '\n**Trò chơi**',
  '`hbvtv` Vua Tiếng Việt, ghép chữ bị xáo thành từ',
  '`hbbc` bầu cua tôm cá',
  `\`hbmasoi\` Ma Sói, từ ${MIN_PLAYERS} người · \`hbmasoi dung\` dừng ván`,
  '`/noitu batdau` nối từ',
  '\n**Câu cá và săn thú**',
  '`hbcau` câu cá · `hbcan` xem cần câu · `hbcan nang` nâng cần',
  '`hbsan` đi săn · `hbthu` bộ sưu tập thú · `hbtui` túi cá',
  '`hbban` bán hết cá · `hbban thu` bán thú trùng, giữ lại mỗi loài 1 con',
  '`hbthu bat` / `hbthu tat` cho thú tự xuất hiện trong kênh (cần quyền Quản lý kênh)',
].join('\n');

const canManage = (message) => !!message.member?.permissions.has(PermissionFlagsBits.ManageChannels);
const waitUntil = (until) => `<t:${Math.ceil(until / 1000)}:R>`;

function bag(table, have) {
  return TIERS.map((tier, i) => {
    const list = table.filter((x) => x.tier === i && have.has(x.id)).map((x) => `${x.icon} ${x.name} ×${have.get(x.id)}`);
    return list.length ? `**${tier}**: ${list.join(', ')}` : null;
  }).filter(Boolean).reverse().join('\n');
}

function album(have) {
  return TIERS.map((tier, i) => `**${tier}**: ${BEASTS.filter((x) => x.tier === i)
    .map((x) => (have.has(x.id) ? `${x.icon} ×${have.get(x.id)}` : '❔')).join('  ')}`).reverse().join('\n');
}

const handlers = {
  help: ({ reply }) => reply({ embeds: [new EmbedBuilder().setColor(0x3498db).setTitle('Lệnh của HermesBet').setDescription(HELP)] }),
  unknown: ({ reply }) => reply('Không có lệnh này. Gõ `hbhelp` để xem các lệnh.'),

  daily({ store, guildId, userId, now, reply }) {
    const r = store.claimDaily(guildId, userId, now);
    if (r.error) return reply(`Hôm nay bạn đã điểm danh rồi (chuỗi **${r.streak}** ngày). Quay lại sau 0 giờ nhé.`);
    return reply(`📅 Điểm danh ngày thứ **${r.streak}** liên tiếp: **+${formatCoins(r.reward)}** ${COIN}. Bạn đang có ${formatCoins(r.coins)} ${COIN}.`);
  },
  vi({ store, guildId, userId, now, reply }) {
    const { sent, received } = store.giftedToday(guildId, userId, now);
    return reply(`Bạn đang có **${formatCoins(store.coins(guildId, userId))}** ${COIN}.\nHôm nay còn cho được **${formatCoins(GIFT_DAILY - sent)}** và nhận được **${formatCoins(GIFT_DAILY - received)}** ${COIN}.`);
  },
  top({ store, guildId, reply }) {
    const list = store.richest(guildId).map((r, i) => `${i + 1}. <@${r.user_id}>: ${formatCoins(r.coins)} ${COIN}`).join('\n');
    return reply(`💰 **Bảng xếp hạng xu**\n${list || 'Chưa có ai.'}`);
  },
  cho({ store, guildId, userId, now, args, message, reply }) {
    const id = args.map((a) => /^<@!?(\d+)>$/.exec(a)?.[1]).find(Boolean);
    const amountText = args.filter((a) => !a.startsWith('<@')).join('');
    if (!id || !amountText) return reply('Gõ theo mẫu `hbcho @bạn 5k`.');
    const to = message.mentions.users.get(id);
    if (!to || to.bot) return reply('Không cho người này xu được.');
    const amount = parseAmount(amountText);
    if (amount === null) return reply('Số xu không hợp lệ. Nhập số như 5000, 5.000 hoặc 5k.');
    const r = store.gift({ guildId, from: userId, to: id, amount, now });
    return reply(r.error ? giftReply(r, id) : `<@${userId}> đã cho <@${id}> **${formatCoins(amount)}** ${COIN}.`);
  },

  async bc({ baucua, channelId, guildId, reply }) {
    if (!await baucua.open(channelId, guildId)) return reply('Kênh này đang có ván bầu cua. Bấm nút trên bảng để cược.');
  },
  async vtv({ store, vtv, werewolf, channelId, guildId, reply }) {
    if (store.game(channelId)) return reply('Kênh này đang có ván nối từ, sang kênh khác chơi nhé.');
    if (werewolf.active(channelId)) return reply('Kênh này đang chơi Ma Sói, chờ xong ván nhé.');
    if (!await vtv.start(channelId, guildId)) return reply('Kênh này đang có câu chưa giải.');
  },
  async masoi({ store, vtv, werewolf, channelId, guildId, userId, args, message, reply }) {
    if (['dung', 'stop'].includes(args[0])) {
      if (!werewolf.active(channelId)) return reply('Kênh này không có ván Ma Sói nào.');
      if (werewolf.host(channelId) !== userId && !canManage(message)) return reply('Chỉ chủ phòng hoặc người có quyền **Quản lý kênh** được dừng ván.');
      return werewolf.stop(channelId);
    }
    if (store.game(channelId)) return reply('Kênh này đang có ván nối từ, sang kênh khác chơi nhé.');
    if (vtv.active(channelId)) return reply('Kênh này đang chơi Vua Tiếng Việt, chờ xong câu nhé.');
    const host = { id: userId, name: message.member?.displayName ?? message.author.username ?? userId };
    if (!await werewolf.open(channelId, guildId, host)) return reply('Kênh này đang có ván Ma Sói.');
  },

  cau({ store, guildId, userId, now, random, reply }) {
    const until = store.takeCooldown(guildId, userId, 'cau', FISH_MS, now);
    if (until) return reply(`🎣 Cá chưa cắn câu, thử lại ${waitUntil(until)}.`);
    const fish = draw(FISH, RODS[store.rodLevel(guildId, userId) - 1].odds, random);
    const count = store.addItem(guildId, userId, fish.id);
    return reply(`🎣 Bạn câu được ${fish.icon} **${fish.name}** (${TIERS[fish.tier]}, giá ${formatCoins(fish.price)} ${COIN}). Trong túi có ${count}.`);
  },
  can({ store, guildId, userId, args, reply }) {
    const level = store.rodLevel(guildId, userId);
    const next = RODS[level];
    if (['nang', 'up'].includes(args[0])) {
      if (!next) return reply('Cần của bạn đã ở cấp cao nhất.');
      if (!store.buyRod(guildId, userId, level + 1, next.cost)) {
        return reply(`Nâng lên **${next.name}** cần ${formatCoins(next.cost)} ${COIN}, bạn chỉ có ${formatCoins(store.coins(guildId, userId))} ${COIN}.`);
      }
      return reply(`🎣 Đã nâng lên **${next.name}** (cấp ${level + 1}). Cá hiếm sẽ cắn câu nhiều hơn!`);
    }
    const odds = (rod) => TIERS.map((t, i) => `${t} ${String(rod.odds[i]).replace('.', ',')}%`).join(' · ');
    return reply([
      `🎣 **${RODS[level - 1].name}** (cấp ${level}/${RODS.length})\n${odds(RODS[level - 1])}`,
      next ? `\nCấp sau: **${next.name}**, giá **${formatCoins(next.cost)}** ${COIN}. Gõ \`hbcan nang\` để nâng.\n${odds(next)}` : '\nĐã ở cấp cao nhất.',
    ].join('\n'));
  },
  san({ store, guildId, userId, now, random, reply }) {
    const until = store.takeCooldown(guildId, userId, 'san', HUNT_MS, now);
    if (until) return reply(`🏹 Bạn đang nghỉ mệt, đi săn tiếp ${waitUntil(until)}.`);
    const beast = draw(BEASTS, HUNT_ODDS, random);
    const count = store.addItem(guildId, userId, beast.id, FIRST_BONUS[beast.tier]);
    return reply(`🏹 Bạn bắt được ${beast.icon} **${beast.name}** (${TIERS[beast.tier]})!${bonusText(count, beast.tier)}`);
  },
  tui({ store, guildId, userId, reply }) {
    const have = store.items(guildId, userId);
    const total = FISH.reduce((sum, f) => sum + (have.get(f.id) ?? 0) * f.price, 0);
    return reply(total ? `🎒 **Túi cá**\n${bag(FISH, have)}\n\nBán hết được **${formatCoins(total)}** ${COIN}, gõ \`hbban\`.` : 'Túi cá đang trống. Gõ `hbcau` để câu.');
  },
  ban({ store, guildId, userId, args, reply }) {
    const beasts = args[0] === 'thu';
    if (args.length && !beasts && args[0] !== 'ca') return reply('Gõ `hbban` để bán cá hoặc `hbban thu` để bán thú trùng.');
    const r = beasts ? store.sellItems(guildId, userId, BEASTS, 1) : store.sellItems(guildId, userId, FISH);
    if (!r.sold) return reply(beasts ? 'Bạn không có con thú nào bị trùng.' : 'Túi cá đang trống. Gõ `hbcau` để câu.');
    return reply(`💰 Đã bán ${r.sold} ${beasts ? 'con thú trùng' : 'món trong túi cá'}, nhận **${formatCoins(r.gain)}** ${COIN}. Bạn đang có ${formatCoins(r.coins)} ${COIN}.`);
  },
  thu({ store, channelId, guildId, userId, args, message, reply }) {
    if (['bat', 'on', 'tat', 'off'].includes(args[0])) {
      if (!canManage(message)) return reply('Bạn cần quyền **Quản lý kênh** để dùng lệnh này.');
      const on = ['bat', 'on'].includes(args[0]);
      store.setWildChannel(channelId, guildId, on);
      return reply(on ? '🌿 Đã bật. Khi có từ 2 người trò chuyện, thỉnh thoảng sẽ có thú xuất hiện trong kênh này.' : 'Đã tắt thú hoang trong kênh này.');
    }
    const have = store.items(guildId, userId);
    const owned = BEASTS.filter((b) => have.has(b.id)).length;
    return reply(`🐾 **Bộ sưu tập thú (${owned}/${BEASTS.length} loài)**\n${album(have)}\n\nGõ \`hbsan\` để đi săn.`);
  },
};

/** true nếu tin nhắn là lệnh `hb` (đã xử lý), false nếu là tin thường. */
export async function handlePrefix(message, deps) {
  const command = parseCommand(message.content);
  if (!command) return false;
  const reply = (payload) => message.reply({
    ...(typeof payload === 'string' ? { content: payload } : payload),
    allowedMentions: { parse: [], repliedUser: false },
  });
  await handlers[command.name]({
    ...deps, message, reply, args: command.args, guildId: message.guildId, channelId: message.channelId, userId: message.author.id,
    now: (deps.now ?? Date.now)(), random: deps.random ?? Math.random,
  });
  return true;
}
