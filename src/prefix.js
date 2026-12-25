import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { COIN, GIFT_DAILY, formatCoins, giftReply, parseAmount } from './economy.js';
import { kilos } from './fishing.js';
import { POINTS } from './hunting.js';
import { BAITS, BEASTS, CHARMS, FISH, GEMS, PLACES, RODS, TIERS } from './loot.js';
import { ALL_DONE_COINS, QUEST_COINS, claimQuests } from './quests.js';
import { VTV_ROUNDS_MAX } from './vtv.js';
import { MIN_PLAYERS } from './werewolf.js';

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
  nv: ['nv', 'nhiemvu', 'quest'],
  di: ['di', 'vung', 'go'],
  mua: ['mua', 'shop', 'buy'],
  moi: ['moi', 'bait'],
  so: ['so', 'soca', 'dex'],
  kyluc: ['kyluc', 'record'],
  mo: ['mo', 'open', 'box'],
  hien: ['hien', 'sac'],
  bay: ['bay', 'trap'],
  doi: ['doi', 'team'],
  dau: ['dau', 'battle'],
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
  '**Xu và nhiệm vụ**',
  '`hbdaily` điểm danh nhận xu và hộp quà · `hbnv` nhiệm vụ trong ngày',
  '`hbvi` xem xu · `hbtop` ai nhiều xu nhất · `hbcho @bạn 5k` cho xu',
  '\n**Trò chơi chung**',
  `\`hbvtv\` Vua Tiếng Việt · \`hbvtv 5\` trận nhiều câu (tối đa ${VTV_ROUNDS_MAX}) · \`hbvtv dung\``,
  `\`hbbc\` bầu cua · \`hbmasoi\` Ma Sói, từ ${MIN_PLAYERS} người · \`hbmasoi dung\``,
  '`/noitu batdau` nối từ',
  '\n**🎣 Câu cá**',
  '`hbcau` quăng câu · `hbtui` túi cá · `hbban` bán hết cá',
  '`hbdi` xem và đổi vùng câu · `hbcan` cần câu, `hbcan nang` để nâng',
  '`hbmua` cửa hàng mồi · `hbmoi giun` móc mồi · `hbmoi bo` tháo mồi',
  '`hbso` sổ cá · `hbkyluc` cá nặng nhất server',
  '\n**🏹 Săn thú**',
  '`hbsan` đi săn · `hbmo` mở hộp quà lấy ngọc · `hbthu` bộ sưu tập · `hbtop thu` ai sưu tập giỏi nhất',
  '`hbdoi ga vit tho` chọn đội · `hbdau` đấu thú · `hbdau @bạn` đấu giao hữu',
  '`hbban thu` bán thú trùng · `hbhien` đổi thú trùng lấy tinh hoa',
  '`hbbay` đặt và thu bẫy tự động · `hbbay nang` nâng bẫy bằng tinh hoa',
  '`hbthu bat` / `hbthu tat` thú tự xuất hiện trong kênh (cần quyền Quản lý kênh)',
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
    .map((x) => (have.has(x.id) ? `${x.icon} \`${x.key}\` ×${have.get(x.id)}` : '❔')).join('  ')}`).reverse().join('\n');
}
const mentioned = (args) => args.map((a) => /^<@!?(\d+)>$/.exec(a)?.[1]).find(Boolean);
const percent = (n) => `${n > 0 ? '+' : ''}${Math.round(n * 100)}%`;

const handlers = {
  help: ({ reply }) => reply({ embeds: [new EmbedBuilder().setColor(0x3498db).setTitle('Lệnh của HermesBet').setDescription(HELP)] }),
  unknown: ({ reply }) => reply('Không có lệnh này. Gõ `hbhelp` để xem các lệnh.'),

  daily({ progress, guildId, userId, now, reply }) {
    const r = progress.claimDaily(guildId, userId, now);
    if (r.error) return reply(`Hôm nay bạn đã điểm danh rồi (chuỗi **${r.streak}** ngày). Quay lại sau 0 giờ nhé.`);
    return reply([
      `📅 Điểm danh, chuỗi **${r.streak}** ngày: **+${formatCoins(r.reward)}** ${COIN} và 1 📦 hộp quà (\`hbmo\` để mở). Bạn đang có ${formatCoins(r.coins)} ${COIN}.`,
      r.used ? `🧊 Đã dùng ${r.used} thẻ giữ chuỗi cho những ngày bạn vắng.` : null,
      r.halved ? 'Bạn vắng lâu quá nên chuỗi còn một nửa.' : null,
      `-# Đang có ${r.freezes} thẻ giữ chuỗi. Cứ mỗi 7 ngày liền được thêm 1 thẻ, giữ tối đa 2.`,
    ].filter(Boolean).join('\n'));
  },
  nv({ progress, guildId, userId, now, reply }) {
    const { list, gained, all } = claimQuests(progress, guildId, userId, now);
    return reply([
      `📋 **Nhiệm vụ hôm nay** (${formatCoins(QUEST_COINS)} ${COIN} mỗi việc)`,
      ...list.map((q) => `${q.done ? '✅' : '⬜'} ${q.text} (${q.count}/${q.goal})`),
      all ? '🎊 Đã xong hết, mai có nhiệm vụ mới.' : `Xong cả ba được thêm ${formatCoins(ALL_DONE_COINS)} ${COIN} và 1 📦 hộp quà.`,
      gained ? `💰 Vừa nhận **${formatCoins(gained)}** ${COIN}!` : '-# Làm xong thì gõ `hbnv` lần nữa để nhận thưởng.',
    ].join('\n'));
  },
  vi({ store, guildId, userId, now, reply }) {
    const { sent, received } = store.giftedToday(guildId, userId, now);
    return reply(`Bạn đang có **${formatCoins(store.coins(guildId, userId))}** ${COIN}.\nHôm nay còn cho được **${formatCoins(GIFT_DAILY - sent)}** và nhận được **${formatCoins(GIFT_DAILY - received)}** ${COIN}.`);
  },
  top({ store, progress, guildId, args, reply }) {
    if (args[0] === 'thu') {
      const rows = progress.pointsBoard(guildId, POINTS).map(([id, n], i) => `${i + 1}. <@${id}>: ${formatCoins(n)} điểm`).join('\n');
      return reply(`🐾 **Bảng xếp hạng sưu tập thú**\n${rows || 'Chưa có ai.'}`);
    }
    const list = store.richest(guildId).map((r, i) => `${i + 1}. <@${r.user_id}>: ${formatCoins(r.coins)} ${COIN}`).join('\n');
    return reply(`💰 **Bảng xếp hạng xu**\n${list || 'Chưa có ai.'}`);
  },
  cho({ store, guildId, userId, now, args, message, reply }) {
    const id = mentioned(args);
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
  async vtv({ store, vtv, werewolf, channelId, guildId, userId, args, message, reply }) {
    if (['dung', 'stop'].includes(args[0])) {
      if (!vtv.active(channelId)) return reply('Kênh này không chơi Vua Tiếng Việt.');
      if (vtv.owner(channelId) !== userId && !canManage(message)) return reply('Chỉ người mở hoặc người có quyền **Quản lý kênh** được dừng.');
      return vtv.stop(channelId);
    }
    const rounds = args.length ? Number(args[0]) : 1;
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > VTV_ROUNDS_MAX) return reply(`Số câu từ 1 đến ${VTV_ROUNDS_MAX}, ví dụ \`hbvtv 5\`.`);
    if (store.game(channelId)) return reply('Kênh này đang có ván nối từ, sang kênh khác chơi nhé.');
    if (werewolf.active(channelId)) return reply('Kênh này đang chơi Ma Sói, chờ xong ván nhé.');
    if (!await vtv.start(channelId, guildId, { rounds, owner: userId })) return reply('Kênh này đang chơi, giải xong câu này đã nhé.');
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

  // --- Câu cá
  async cau({ fishing, guildId, userId, reply }) {
    const r = fishing.cast(guildId, userId);
    if (r.until) return reply(`🎣 Cá chưa cắn câu, thử lại ${waitUntil(r.until)}.`);
    const sent = await reply({ content: r.text, components: r.components ?? [] });
    r.onSent?.((msg) => sent.edit({ ...msg, allowedMentions: { parse: [] } }));
  },
  di({ fishing, progress, guildId, userId, args, reply }) {
    const me = fishing.profile(guildId, userId);
    if (!args.length) {
      return reply([`🗺️ **Vùng câu** (bạn cấp ${me.level})`, ...PLACES.map((p) =>
        `${p === me.place ? '📍' : p.level <= me.level ? '✅' : '🔒'} ${p.icon} **${p.name}** \`${p.id}\` · từ cấp ${p.level} · giá cá ×${String(p.rate).replace('.', ',')}`),
      'Đổi vùng bằng `hbdi song`.'].join('\n'));
    }
    const place = PLACES.find((p) => p.id === args[0]);
    if (!place) return reply('Không có vùng này. Gõ `hbdi` để xem các vùng.');
    if (place.level > me.level) return reply(`🔒 **${place.name}** cần cấp ${place.level}, bạn đang cấp ${me.level}.`);
    progress.setChoice(guildId, userId, 'vung', place.id);
    return reply(`${place.icon} Bạn đã tới **${place.name}**. Gõ \`hbcau\` để câu.`);
  },
  mua({ fishing, progress, guildId, userId, args, reply }) {
    const me = fishing.profile(guildId, userId);
    if (!args.length) {
      return reply(['🛒 **Cửa hàng mồi** (mỗi lần câu tốn 1 mồi)', ...BAITS.map((b) =>
        `${b.level <= me.level ? b.icon : '🔒'} **${b.name}** \`${b.id}\` · ${formatCoins(b.price)} ${COIN} · ${b.about} · đang có ${progress.stat(guildId, userId, `moi:${b.id}`)}${b.level > me.level ? ` · cần cấp ${b.level}` : ''}`),
      'Mua bằng `hbmua giun 10`.'].join('\n'));
    }
    const bait = BAITS.find((b) => b.id === args[0]);
    const n = args[1] === undefined ? 1 : Number(args[1]);
    if (!bait) return reply('Không có loại mồi này. Gõ `hbmua` để xem cửa hàng.');
    if (bait.level > me.level) return reply(`🔒 **${bait.name}** cần cấp ${bait.level}.`);
    if (!Number.isInteger(n) || n < 1 || n > 1000) return reply('Mỗi lần mua từ 1 đến 1.000 mồi.');
    const paid = progress.tx(() => {
      if (!progress.pay(guildId, userId, n * bait.price)) return false;
      progress.addStat(guildId, userId, `moi:${bait.id}`, n);
      if (!me.bait) progress.setChoice(guildId, userId, 'moi', bait.id);
      return true;
    });
    if (!paid) return reply(`Cần ${formatCoins(n * bait.price)} ${COIN}, bạn không đủ xu.`);
    return reply(`${bait.icon} Đã mua ${n} **${bait.name}** hết ${formatCoins(n * bait.price)} ${COIN}.${me.bait && me.bait !== bait ? ` Gõ \`hbmoi ${bait.id}\` để dùng.` : ' Mồi đã móc vào cần.'}`);
  },
  moi({ fishing, progress, guildId, userId, args, reply }) {
    if (!args.length) {
      const { bait } = fishing.profile(guildId, userId);
      return reply(bait ? `Đang dùng ${bait.icon} **${bait.name}** (${bait.about}), còn ${progress.stat(guildId, userId, `moi:${bait.id}`)}.` : 'Chưa móc mồi. Xem cửa hàng bằng `hbmua`.');
    }
    if (args[0] === 'bo') {
      progress.setChoice(guildId, userId, 'moi', null);
      return reply('Đã tháo mồi.');
    }
    const bait = BAITS.find((b) => b.id === args[0]);
    if (!bait || !progress.stat(guildId, userId, `moi:${bait.id}`)) return reply('Bạn không có loại mồi này. Mua bằng `hbmua`.');
    progress.setChoice(guildId, userId, 'moi', bait.id);
    return reply(`${bait.icon} Đã móc **${bait.name}** (${bait.about}).`);
  },
  can({ store, fishing, guildId, userId, args, reply }) {
    const level = store.rodLevel(guildId, userId);
    const next = RODS[level];
    if (['nang', 'up'].includes(args[0])) {
      if (!next) return reply('Cần của bạn đã ở cấp cao nhất.');
      if (!store.buyRod(guildId, userId, level + 1, next.cost)) {
        return reply(`Nâng lên **${next.name}** cần ${formatCoins(next.cost)} ${COIN}, bạn chỉ có ${formatCoins(store.coins(guildId, userId))} ${COIN}.`);
      }
      return reply(`🎣 Đã nâng lên **${next.name}** (cấp ${level + 1})!`);
    }
    const about = (rod) => `${rod.catch} cá mỗi lần, may mắn ${percent(rod.luck)}`;
    const me = fishing.profile(guildId, userId);
    const charms = CHARMS.filter((c) => me.charms[c.id]).map((c) => `${c.icon} ${c.name} cấp ${me.charms[c.id]}`).join(' · ');
    return reply([
      `🎣 **${RODS[level - 1].name}** (cấp ${level}/${RODS.length}): ${about(RODS[level - 1])}`,
      next ? `Cấp sau: **${next.name}**, ${about(next)}, giá **${formatCoins(next.cost)}** ${COIN}. Gõ \`hbcan nang\` để nâng.` : 'Đã ở cấp cao nhất.',
      `\nCấp câu cá **${me.level}** (${me.xp}/${me.need}) · ${me.place.icon} ${me.place.name} · ${me.bait ? `${me.bait.icon} ${me.bait.name}` : 'không mồi'}`,
      `Bùa: ${charms || 'chưa có, tìm trong rương báu khi câu cá'}`,
    ].join('\n'));
  },
  tui({ store, fishing, guildId, userId, reply }) {
    const have = store.items(guildId, userId);
    const total = Math.round(FISH.reduce((sum, f) => sum + (have.get(f.id) ?? 0) * f.price, 0) * fishing.profile(guildId, userId).price);
    return reply(total ? `🎒 **Túi cá**\n${bag(FISH, have)}\n\nBán hết được **${formatCoins(total)}** ${COIN}, gõ \`hbban\`.` : 'Túi cá đang trống. Gõ `hbcau` để câu.');
  },
  so({ progress, guildId, userId, reply }) {
    const seen = (f) => progress.stat(guildId, userId, `so:${f.id}`) > 0;
    return reply([`📖 **Sổ cá (${FISH.filter(seen).length}/${FISH.length} loài)**`, ...PLACES.map((p) =>
      `${p.icon} **${p.name}** ${p.fish.filter(seen).length}/${p.fish.length}: ${p.fish.map((f) => (seen(f) ? `${f.icon} ${f.name}` : '❔')).join(', ')}`),
    '-# Đủ mọi loài ở một vùng thì được thưởng xu.'].join('\n'));
  },
  kyluc({ progress, guildId, reply }) {
    const best = new Map(progress.records(guildId).map((r) => [r.item, r]));
    const rows = FISH.filter((f) => f.tier >= 2 && best.has(f.id)).sort((a, b) => best.get(b.id).grams - best.get(a.id).grams).slice(0, 15)
      .map((f) => `${f.icon} **${f.name}** ${kilos(best.get(f.id).grams)}, <@${best.get(f.id).user_id}>`);
    return reply(`🏅 **Kỷ lục cá của server**\n${rows.join('\n') || 'Chưa ai câu được cá hiếm.'}`);
  },

  // --- Săn thú
  san({ hunting, guildId, userId, reply }) {
    const r = hunting.hunt(guildId, userId);
    return reply(r.until ? `🏹 Bạn đang nghỉ mệt, đi săn tiếp ${waitUntil(r.until)}.` : r.text);
  },
  mo({ hunting, progress, guildId, userId, reply }) {
    const text = hunting.openBoxes(guildId, userId);
    if (text) return reply(text);
    const gems = GEMS.filter((x) => progress.stat(guildId, userId, `ngoc:${x.id}`) > 0).map((x) => `${x.icon} ${x.name} còn ${progress.stat(guildId, userId, `ngoc:${x.id}`)} lần`);
    return reply(`Bạn không có hộp quà nào. Nhận hộp khi điểm danh, đi săn và làm nhiệm vụ.${gems.length ? `\nNgọc đang dùng: ${gems.join(', ')}.` : ''}`);
  },
  ban({ fishing, hunting, guildId, userId, args, reply }) {
    const beasts = args[0] === 'thu';
    if (args.length && !beasts && args[0] !== 'ca') return reply('Gõ `hbban` để bán cá hoặc `hbban thu` để bán thú trùng.');
    const r = beasts ? hunting.sell(guildId, userId) : fishing.sell(guildId, userId);
    if (!r.sold) return reply(beasts ? 'Bạn không có con thú nào bị trùng.' : 'Túi cá đang trống. Gõ `hbcau` để câu.');
    return reply(`💰 Đã bán ${r.sold} ${beasts ? 'con thú trùng' : 'món trong túi cá'}, nhận **${formatCoins(r.gain)}** ${COIN}. Bạn đang có ${formatCoins(r.coins)} ${COIN}.`);
  },
  hien({ hunting, guildId, userId, reply }) {
    const r = hunting.sacrifice(guildId, userId);
    return reply(r.sold ? `✨ Đã hiến ${r.sold} con thú trùng, nhận **${formatCoins(r.gain)}** tinh hoa. Bạn đang có ${formatCoins(r.essence)}, dùng để \`hbbay nang\`.`
      : `Bạn không có con thú nào bị trùng. Đang có ${formatCoins(r.essence)} tinh hoa.`);
  },
  bay: ({ hunting, guildId, userId, args, reply }) =>
    reply(['nang', 'up'].includes(args[0]) ? hunting.upgradeTrap(guildId, userId) : hunting.trap(guildId, userId)),
  doi({ hunting, guildId, userId, args, reply }) {
    const problem = args.length ? hunting.setTeam(guildId, userId, args) : null;
    if (problem) return reply(problem);
    const team = hunting.team(guildId, userId);
    return reply(team.length ? `🛡️ **Đội thú của bạn** (con đầu đứng chắn trước)\n${hunting.describe(team)}\n-# Thú trong đội lên cấp khi đi săn và đấu.`
      : 'Bạn chưa có đội. Chọn tối đa 3 con bằng `hbdoi ga vit tho`, xem mã từng con ở `hbthu`.');
  },
  dau({ hunting, guildId, userId, args, reply }) {
    const rival = mentioned(args);
    if (args.length && !rival) return reply('Gõ `hbdau` để đấu xếp hạng hoặc `hbdau @bạn` để đấu giao hữu.');
    const r = hunting.battle(guildId, userId, rival);
    return reply(r.until ? `⚔️ Đội đang nghỉ, đấu tiếp ${waitUntil(r.until)}.` : r.text);
  },
  thu({ store, progress, channelId, guildId, userId, args, message, reply }) {
    if (['bat', 'on', 'tat', 'off'].includes(args[0])) {
      if (!canManage(message)) return reply('Bạn cần quyền **Quản lý kênh** để dùng lệnh này.');
      const on = ['bat', 'on'].includes(args[0]);
      store.setWildChannel(channelId, guildId, on);
      return reply(on ? '🌿 Đã bật. Khi có từ 2 người trò chuyện, thỉnh thoảng sẽ có thú xuất hiện trong kênh này.' : 'Đã tắt thú hoang trong kênh này.');
    }
    const have = store.items(guildId, userId);
    const owned = BEASTS.filter((b) => have.has(b.id));
    const points = owned.reduce((n, b) => n + POINTS.get(b.id) * have.get(b.id), 0);
    return reply(`🐾 **Bộ sưu tập thú (${owned.length}/${BEASTS.length} loài, ${formatCoins(points)} điểm)**\n${album(have)}\n\n✨ ${formatCoins(progress.stat(guildId, userId, 'tinhhoa'))} tinh hoa · 📦 ${progress.stat(guildId, userId, 'box')} hộp quà`);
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
    now: (deps.now ?? Date.now)(),
  });
  return true;
}
