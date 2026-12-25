import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { BAUCUA } from './baucua.js';
import { COIN, GIFT_DAILY, giftReply, parseAmount } from './economy.js';
import { kilos } from './fishing.js';
import { POINTS } from './hunting.js';
import { BOT_LANGS, byCode, code, speak } from './lang.js';
import { BAITS, BEASTS, CHARMS, FISH, GEMS, PLACES, RODS, TIERS } from './loot.js';
import { ALL_DONE_COINS, QUEST_COINS, claimQuests } from './quests.js';
import { TAIXIU } from './taixiu.js';
import { VTV_ROUNDS_MAX } from './vtv.js';
import { MIN_PLAYERS } from './werewolf.js';

export const PREFIX = 'hb';

/** Bot chỉ giới thiệu tên tiếng Anh (trừ tên trò: vtv, bc, tx). Tên tiếng Việt giữ lại cho người đã quen gõ. */
const ALIASES = {
  help: ['help', 'trogiup', 'lenh'],
  daily: ['daily', 'diemdanh'],
  vi: ['vi', 'xu', 'cash', 'balance'],
  top: ['top', 'bxh', 'rank'],
  cho: ['cho', 'give'],
  bc: ['bc', 'baucua', 'dice'],
  tx: ['tx', 'taixiu', 'sicbo', 'bigsmall'],
  vtv: ['vtv', 'vuatiengviet', 'scramble'],
  cau: ['cau', 'cauca', 'fish'],
  can: ['can', 'cancau', 'rod'],
  san: ['san', 'hunt'],
  tui: ['tui', 'inv'],
  ban: ['ban', 'sell'],
  thu: ['thu', 'zoo'],
  masoi: ['masoi', 'ms', 'werewolf', 'ww'],
  nv: ['nv', 'nhiemvu', 'quest'],
  di: ['di', 'vung', 'go', 'place'],
  mua: ['mua', 'shop', 'buy'],
  moi: ['moi', 'bait'],
  so: ['so', 'soca', 'dex'],
  kyluc: ['kyluc', 'record'],
  mo: ['mo', 'open', 'box'],
  hien: ['hien', 'sac', 'sacrifice'],
  bay: ['bay', 'trap'],
  doi: ['doi', 'team'],
  dau: ['dau', 'battle'],
  lang: ['lang', 'ngonngu', 'language'],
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

const help = (t) => [
  t('**Xu và nhiệm vụ**'),
  t('`hbdaily` điểm danh nhận xu và hộp quà · `hbquest` nhiệm vụ trong ngày'),
  t('`hbcash` xem xu · `hbtop` ai nhiều xu nhất · `hbgive @bạn 5k` cho xu'),
  t('\n**Trò chơi chung**'),
  t`\`hbvtv\` Vua Tiếng Việt · \`hbvtv 5\` trận nhiều câu (tối đa ${VTV_ROUNDS_MAX}) · \`hbvtv stop\``,
  t`\`hbbc\` bầu cua · \`hbtx\` tài xỉu · \`hbwerewolf\` Ma Sói, từ ${MIN_PLAYERS} người · \`hbwerewolf stop\``,
  t('`/noitu start` nối từ'),
  t('`hblang en` đổi ngôn ngữ của server · `hblang me en` chỉ đổi cho mình bạn'),
  t('\n**🎣 Câu cá**'),
  t('`hbfish` quăng câu · `hbinv` túi cá · `hbsell` bán hết cá'),
  t('`hbgo` xem và đổi vùng câu · `hbrod` cần câu, `hbrod up` để nâng'),
  t('`hbshop` cửa hàng mồi · `hbbait worm` móc mồi · `hbbait none` tháo mồi'),
  t('`hbdex` sổ cá · `hbrecord` cá nặng nhất server'),
  t('\n**🏹 Săn thú**'),
  t('`hbhunt` đi săn · `hbopen` mở hộp quà lấy ngọc · `hbzoo` bộ sưu tập · `hbtop zoo` ai sưu tập giỏi nhất'),
  t('`hbteam chicken duck rabbit` chọn đội · `hbbattle` đấu thú · `hbbattle @bạn` đấu giao hữu'),
  t('`hbsell zoo` bán thú trùng · `hbsac` đổi thú trùng lấy tinh hoa'),
  t('`hbtrap` đặt và thu bẫy tự động · `hbtrap up` nâng bẫy bằng tinh hoa'),
  t('`hbzoo on` / `hbzoo off` thú tự xuất hiện trong kênh (cần quyền Quản lý kênh)'),
].join('\n');

const canManage = (message) => !!message.member?.permissions.has(PermissionFlagsBits.ManageChannels);
const waitUntil = (until) => `<t:${Math.ceil(until / 1000)}:R>`;

function bag(table, have, t) {
  return TIERS.map((tier, i) => {
    const list = table.filter((x) => x.tier === i && have.has(x.id)).map((x) => `${x.icon} ${t(x.name)} ×${have.get(x.id)}`);
    return list.length ? `**${t(tier)}**: ${list.join(', ')}` : null;
  }).filter(Boolean).reverse().join('\n');
}

function album(have, t) {
  return TIERS.map((tier, i) => `**${t(tier)}**: ${BEASTS.filter((x) => x.tier === i)
    .map((x) => (have.has(x.id) ? `${x.icon} \`${code(x)}\` ×${have.get(x.id)}` : '❔')).join('  ')}`).reverse().join('\n');
}
const mentioned = (args) => args.map((a) => /^<@!?(\d+)>$/.exec(a)?.[1]).find(Boolean);
const percent = (n) => `${n > 0 ? '+' : ''}${Math.round(n * 100)}%`;

const handlers = {
  help: ({ reply, t }) => reply({ embeds: [new EmbedBuilder().setColor(0x3498db).setTitle(t('Lệnh của HermesBet')).setDescription(help(t))] }),
  lang({ store, guildId, userId, args, message, reply, t }) {
    // `hblang en me` cũng là đổi cho riêng mình, để gõ ngược không làm đổi cả server.
    const mine = (a) => ['me', 'toi'].includes(a);
    const me = args.some(mine);
    const lang = args.find((a) => !mine(a));
    if (!lang) {
      const own = store.langOf(userId);
      return reply([
        t`🌐 Ngôn ngữ của server: **${BOT_LANGS[store.lang(guildId)]}** · của bạn: **${own ? BOT_LANGS[own] : t('theo server')}**`,
        t('`hblang vi` hoặc `hblang en` đổi cho cả server (cần quyền Quản lý server).'),
        t('`hblang me vi` hoặc `hblang me en` chỉ đổi câu trả lời cho bạn, `hblang me auto` để theo server.'),
      ].join('\n'));
    }
    const reset = me && lang === 'auto';
    if (!reset && !Object.hasOwn(BOT_LANGS, lang)) return reply(t('Bot có tiếng Việt (`vi`) và tiếng Anh (`en`). Gõ `hblang` để xem cách đổi.'));
    if (!me && !message.member?.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return reply(t('Bạn cần quyền **Quản lý server** để đổi cho cả server. Đổi cho riêng mình bằng `hblang me en`.'));
    }
    store.setLang(me ? userId : guildId, reset ? null : lang);
    const said = speak(store, guildId, me ? userId : undefined); // trả lời luôn bằng ngôn ngữ mới
    return reply(me ? said('🌐 Đã đổi. Từ giờ bot trả lời bạn bằng ngôn ngữ này.') : said('🌐 Đã đổi. Từ giờ bot nói ngôn ngữ này trong server. Ai đã tự chọn ngôn ngữ thì vẫn giữ lựa chọn của mình.'));
  },
  unknown: ({ reply, t }) => reply(t('Không có lệnh này. Gõ `hbhelp` để xem các lệnh.')),

  daily({ progress, guildId, userId, now, reply, t }) {
    const r = progress.claimDaily(guildId, userId, now);
    if (r.error) return reply(t`Hôm nay bạn đã điểm danh rồi (chuỗi **${r.streak}** ngày). Quay lại sau 0 giờ nhé.`);
    return reply([
      t`📅 Điểm danh, chuỗi **${r.streak}** ngày: **+${t.coins(r.reward)}** ${COIN} và 1 📦 hộp quà (\`hbopen\` để mở). Bạn đang có ${t.coins(r.coins)} ${COIN}.`,
      r.used ? t`🧊 Đã dùng ${r.used} thẻ giữ chuỗi cho những ngày bạn vắng.` : null,
      r.halved ? t('Bạn vắng lâu quá nên chuỗi còn một nửa.') : null,
      t`-# Đang có ${r.freezes} thẻ giữ chuỗi. Cứ mỗi 7 ngày liền được thêm 1 thẻ, giữ tối đa 2.`,
    ].filter(Boolean).join('\n'));
  },
  nv({ progress, guildId, userId, now, reply, t }) {
    const { list, gained, all } = claimQuests(progress, guildId, userId, now);
    return reply([
      t`📋 **Nhiệm vụ hôm nay** (${t.coins(QUEST_COINS)} ${COIN} mỗi việc)`,
      ...list.map((q) => `${q.done ? '✅' : '⬜'} ${t(q.text)} (${q.count}/${q.goal})`),
      all ? t('🎊 Đã xong hết, mai có nhiệm vụ mới.') : t`Xong cả ba được thêm ${t.coins(ALL_DONE_COINS)} ${COIN} và 1 📦 hộp quà.`,
      gained ? t`💰 Vừa nhận **${t.coins(gained)}** ${COIN}!` : t('-# Làm xong thì gõ `hbquest` lần nữa để nhận thưởng.'),
    ].join('\n'));
  },
  vi({ store, guildId, userId, now, reply, t }) {
    const { sent, received } = store.giftedToday(guildId, userId, now);
    return reply(t`Bạn đang có **${t.coins(store.coins(guildId, userId))}** ${COIN}.\nHôm nay còn cho được **${t.coins(GIFT_DAILY - sent)}** và nhận được **${t.coins(GIFT_DAILY - received)}** ${COIN}.`);
  },
  top({ store, progress, guildId, args, reply, t }) {
    if (['thu', 'zoo'].includes(args[0])) {
      const rows = progress.pointsBoard(guildId, POINTS).map(([id, n], i) => t`${i + 1}. <@${id}>: ${t.coins(n)} điểm`).join('\n');
      return reply(t`🐾 **Bảng xếp hạng sưu tập thú**\n${rows || t('Chưa có ai.')}`);
    }
    const list = store.richest(guildId).map((r, i) => `${i + 1}. <@${r.user_id}>: ${t.coins(r.coins)} ${COIN}`).join('\n');
    return reply(t`💰 **Bảng xếp hạng xu**\n${list || t('Chưa có ai.')}`);
  },
  cho({ store, guildId, userId, now, args, message, reply, t }) {
    const id = mentioned(args);
    const amountText = args.filter((a) => !a.startsWith('<@')).join('');
    if (!id || !amountText) return reply(t('Gõ theo mẫu `hbgive @bạn 5k`.'));
    const to = message.mentions.users.get(id);
    if (!to || to.bot) return reply(t('Không cho người này xu được.'));
    const amount = parseAmount(amountText);
    if (amount === null) return reply(t('Số xu không hợp lệ. Nhập số như 5000, 5.000 hoặc 5k.'));
    const r = store.gift({ guildId, from: userId, to: id, amount, now });
    return reply(r.error ? giftReply(r, id, t) : t`<@${userId}> đã cho <@${id}> **${t.coins(amount)}** ${COIN}.`);
  },

  async bc({ baucua, channelId, guildId, reply, t }) {
    if (!await baucua.open(channelId, guildId)) return reply(BAUCUA.busy(t));
  },
  async tx({ taixiu, channelId, guildId, reply, t }) {
    if (!await taixiu.open(channelId, guildId)) return reply(TAIXIU.busy(t));
  },
  async vtv({ store, vtv, werewolf, channelId, guildId, userId, args, message, reply, t }) {
    if (['dung', 'stop'].includes(args[0])) {
      if (!vtv.active(channelId)) return reply(t('Kênh này không chơi Vua Tiếng Việt.'));
      if (vtv.owner(channelId) !== userId && !canManage(message)) return reply(t('Chỉ người mở hoặc người có quyền **Quản lý kênh** được dừng.'));
      return vtv.stop(channelId);
    }
    const rounds = args.length ? Number(args[0]) : 1;
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > VTV_ROUNDS_MAX) return reply(t`Số câu từ 1 đến ${VTV_ROUNDS_MAX}, ví dụ \`hbvtv 5\`.`);
    if (store.game(channelId)) return reply(t('Kênh này đang có ván nối từ, sang kênh khác chơi nhé.'));
    if (werewolf.active(channelId)) return reply(t('Kênh này đang chơi Ma Sói, chờ xong ván nhé.'));
    if (!await vtv.start(channelId, guildId, { rounds, owner: userId })) return reply(t('Kênh này đang chơi, giải xong câu này đã nhé.'));
  },
  async masoi({ store, vtv, werewolf, channelId, guildId, userId, args, message, reply, t }) {
    if (['dung', 'stop'].includes(args[0])) {
      if (!werewolf.active(channelId)) return reply(t('Kênh này không có ván Ma Sói nào.'));
      if (werewolf.host(channelId) !== userId && !canManage(message)) return reply(t('Chỉ chủ phòng hoặc người có quyền **Quản lý kênh** được dừng ván.'));
      return werewolf.stop(channelId);
    }
    if (store.game(channelId)) return reply(t('Kênh này đang có ván nối từ, sang kênh khác chơi nhé.'));
    if (vtv.active(channelId)) return reply(t('Kênh này đang chơi Vua Tiếng Việt, chờ xong câu nhé.'));
    const host = { id: userId, name: message.member?.displayName ?? message.author.username ?? userId };
    if (!await werewolf.open(channelId, guildId, host)) return reply(t('Kênh này đang có ván Ma Sói.'));
  },

  // --- Câu cá
  async cau({ fishing, guildId, userId, reply, t }) {
    const r = fishing.cast(guildId, userId);
    if (r.until) return reply(t`🎣 Cá chưa cắn câu, thử lại ${waitUntil(r.until)}.`);
    const sent = await reply({ content: r.text, components: r.components ?? [] });
    r.onSent?.((msg) => sent.edit({ ...msg, allowedMentions: { parse: [] } }));
  },
  di({ fishing, progress, guildId, userId, args, reply, t }) {
    const me = fishing.profile(guildId, userId);
    if (!args.length) {
      return reply([t`🗺️ **Vùng câu** (bạn cấp ${me.level})`, ...PLACES.map((p) =>
        t`${p === me.place ? '📍' : p.level <= me.level ? '✅' : '🔒'} ${p.icon} **${t(p.name)}** \`${code(p)}\` · từ cấp ${p.level} · giá cá ×${p.rate.toLocaleString(t.locale)}`),
      t('Đổi vùng bằng `hbgo river`.')].join('\n'));
    }
    const place = byCode(PLACES, args[0]);
    if (!place) return reply(t('Không có vùng này. Gõ `hbgo` để xem các vùng.'));
    if (place.level > me.level) return reply(t`🔒 **${t(place.name)}** cần cấp ${place.level}, bạn đang cấp ${me.level}.`);
    progress.setChoice(guildId, userId, 'vung', place.id);
    return reply(t`${place.icon} Bạn đã tới **${t(place.name)}**. Gõ \`hbfish\` để câu.`);
  },
  mua({ fishing, progress, guildId, userId, args, reply, t }) {
    const me = fishing.profile(guildId, userId);
    if (!args.length) {
      return reply([t('🛒 **Cửa hàng mồi** (mỗi lần câu tốn 1 mồi)'), ...BAITS.map((b) =>
        t`${b.level <= me.level ? b.icon : '🔒'} **${t(b.name)}** \`${code(b)}\` · ${t.coins(b.price)} ${COIN} · ${t(b.about)} · đang có ${progress.stat(guildId, userId, `moi:${b.id}`)}${b.level > me.level ? t` · cần cấp ${b.level}` : ''}`),
      t('Mua bằng `hbbuy worm 10`.')].join('\n'));
    }
    const bait = byCode(BAITS, args[0]);
    const n = args[1] === undefined ? 1 : parseAmount(args[1]);
    if (!bait) return reply(t('Không có loại mồi này. Gõ `hbshop` để xem cửa hàng.'));
    if (bait.level > me.level) return reply(t`🔒 **${t(bait.name)}** cần cấp ${bait.level}.`);
    if (!Number.isInteger(n) || n < 1 || n > 1000) return reply(t('Mỗi lần mua từ 1 đến 1.000 mồi.'));
    const paid = progress.tx(() => {
      if (!progress.pay(guildId, userId, n * bait.price)) return false;
      progress.addStat(guildId, userId, `moi:${bait.id}`, n);
      if (!me.bait) progress.setChoice(guildId, userId, 'moi', bait.id);
      return true;
    });
    if (!paid) return reply(t`Cần ${t.coins(n * bait.price)} ${COIN}, bạn không đủ xu.`);
    return reply(t`${bait.icon} Đã mua ${n} **${t(bait.name)}** hết ${t.coins(n * bait.price)} ${COIN}.${me.bait && me.bait !== bait ? t` Gõ \`hbbait ${code(bait)}\` để dùng.` : t(' Mồi đã móc vào cần.')}`);
  },
  moi({ fishing, progress, guildId, userId, args, reply, t }) {
    if (!args.length) {
      const { bait } = fishing.profile(guildId, userId);
      return reply(bait ? t`Đang dùng ${bait.icon} **${t(bait.name)}** (${t(bait.about)}), còn ${progress.stat(guildId, userId, `moi:${bait.id}`)}.` : t('Chưa móc mồi. Xem cửa hàng bằng `hbshop`.'));
    }
    if (['bo', 'none'].includes(args[0])) {
      progress.setChoice(guildId, userId, 'moi', null);
      return reply(t('Đã tháo mồi.'));
    }
    const bait = byCode(BAITS, args[0]);
    if (!bait || !progress.stat(guildId, userId, `moi:${bait.id}`)) return reply(t('Bạn không có loại mồi này. Mua bằng `hbbuy`.'));
    progress.setChoice(guildId, userId, 'moi', bait.id);
    return reply(t`${bait.icon} Đã móc **${t(bait.name)}** (${t(bait.about)}).`);
  },
  can({ store, fishing, guildId, userId, args, reply, t }) {
    const level = store.rodLevel(guildId, userId);
    const next = RODS[level];
    if (['nang', 'up', 'upgrade'].includes(args[0])) {
      if (!next) return reply(t('Cần của bạn đã ở cấp cao nhất.'));
      if (!store.buyRod(guildId, userId, level + 1, next.cost)) {
        return reply(t`Nâng lên **${t(next.name)}** cần ${t.coins(next.cost)} ${COIN}, bạn chỉ có ${t.coins(store.coins(guildId, userId))} ${COIN}.`);
      }
      return reply(t`🎣 Đã nâng lên **${t(next.name)}** (cấp ${level + 1})!`);
    }
    const about = (rod) => t`${rod.catch} cá mỗi lần, may mắn ${percent(rod.luck)}`;
    const me = fishing.profile(guildId, userId);
    const charms = CHARMS.filter((c) => me.charms[c.id]).map((c) => t`${c.icon} ${t(c.name)} cấp ${me.charms[c.id]}`).join(' · ');
    return reply([
      t`🎣 **${t(RODS[level - 1].name)}** (cấp ${level}/${RODS.length}): ${about(RODS[level - 1])}`,
      next ? t`Cấp sau: **${t(next.name)}**, ${about(next)}, giá **${t.coins(next.cost)}** ${COIN}. Gõ \`hbrod up\` để nâng.` : t('Đã ở cấp cao nhất.'),
      t`\nCấp câu cá **${me.level}** (${me.xp}/${me.need}) · ${me.place.icon} ${t(me.place.name)} · ${me.bait ? `${me.bait.icon} ${t(me.bait.name)}` : t('không mồi')}`,
      t`Bùa: ${charms || t('chưa có, tìm trong rương báu khi câu cá')}`,
    ].join('\n'));
  },
  tui({ store, fishing, guildId, userId, reply, t }) {
    const have = store.items(guildId, userId);
    const total = Math.round(FISH.reduce((sum, f) => sum + (have.get(f.id) ?? 0) * f.price, 0) * fishing.profile(guildId, userId).price);
    return reply(total ? t`🎒 **Túi cá**\n${bag(FISH, have, t)}\n\nBán hết được **${t.coins(total)}** ${COIN}, gõ \`hbsell\`.` : t('Túi cá đang trống. Gõ `hbfish` để câu.'));
  },
  so({ progress, guildId, userId, reply, t }) {
    const seen = (f) => progress.stat(guildId, userId, `so:${f.id}`) > 0;
    return reply([t`📖 **Sổ cá (${FISH.filter(seen).length}/${FISH.length} loài)**`, ...PLACES.map((p) =>
      `${p.icon} **${t(p.name)}** ${p.fish.filter(seen).length}/${p.fish.length}: ${p.fish.map((f) => (seen(f) ? `${f.icon} ${t(f.name)}` : '❔')).join(', ')}`),
    t('-# Đủ mọi loài ở một vùng thì được thưởng xu.')].join('\n'));
  },
  kyluc({ progress, guildId, reply, t }) {
    const best = new Map(progress.records(guildId).map((r) => [r.item, r]));
    const rows = FISH.filter((f) => f.tier >= 2 && best.has(f.id)).sort((a, b) => best.get(b.id).grams - best.get(a.id).grams).slice(0, 15)
      .map((f) => `${f.icon} **${t(f.name)}** ${kilos(best.get(f.id).grams, t)}, <@${best.get(f.id).user_id}>`);
    return reply(t`🏅 **Kỷ lục cá của server**\n${rows.join('\n') || t('Chưa ai câu được cá hiếm.')}`);
  },

  // --- Săn thú
  san({ hunting, guildId, userId, reply, t }) {
    const r = hunting.hunt(guildId, userId);
    return reply(r.until ? t`🏹 Bạn đang nghỉ mệt, đi săn tiếp ${waitUntil(r.until)}.` : r.text);
  },
  mo({ hunting, progress, guildId, userId, reply, t }) {
    const text = hunting.openBoxes(guildId, userId);
    if (text) return reply(text);
    const gems = GEMS.filter((x) => progress.stat(guildId, userId, `ngoc:${x.id}`) > 0).map((x) => t`${x.icon} ${t(x.name)} còn ${progress.stat(guildId, userId, `ngoc:${x.id}`)} lần`);
    return reply(t`Bạn không có hộp quà nào. Nhận hộp khi điểm danh, đi săn và làm nhiệm vụ.${gems.length ? t`\nNgọc đang dùng: ${gems.join(', ')}.` : ''}`);
  },
  ban({ fishing, hunting, guildId, userId, args, reply, t }) {
    const beasts = ['thu', 'zoo'].includes(args[0]);
    if (args.length && !beasts && !['ca', 'fish'].includes(args[0])) return reply(t('Gõ `hbsell` để bán cá hoặc `hbsell zoo` để bán thú trùng.'));
    const r = beasts ? hunting.sell(guildId, userId) : fishing.sell(guildId, userId);
    if (!r.sold) return reply(beasts ? t('Bạn không có con thú nào bị trùng.') : t('Túi cá đang trống. Gõ `hbfish` để câu.'));
    return reply(t`💰 Đã bán ${r.sold} ${beasts ? t('con thú trùng') : t('món trong túi cá')}, nhận **${t.coins(r.gain)}** ${COIN}. Bạn đang có ${t.coins(r.coins)} ${COIN}.`);
  },
  hien({ hunting, guildId, userId, reply, t }) {
    const r = hunting.sacrifice(guildId, userId);
    return reply(r.sold ? t`✨ Đã hiến ${r.sold} con thú trùng, nhận **${t.coins(r.gain)}** tinh hoa. Bạn đang có ${t.coins(r.essence)}, dùng để \`hbtrap up\`.`
      : t`Bạn không có con thú nào bị trùng. Đang có ${t.coins(r.essence)} tinh hoa.`);
  },
  bay: ({ hunting, guildId, userId, args, reply, t }) =>
    reply(['nang', 'up', 'upgrade'].includes(args[0]) ? hunting.upgradeTrap(guildId, userId) : hunting.trap(guildId, userId)),
  doi({ hunting, guildId, userId, args, reply, t }) {
    const problem = args.length ? hunting.setTeam(guildId, userId, args) : null;
    if (problem) return reply(problem);
    const team = hunting.team(guildId, userId);
    return reply(team.length ? t`🛡️ **Đội thú của bạn** (con đầu đứng chắn trước)\n${hunting.describe(team, t)}\n-# Thú trong đội lên cấp khi đi săn và đấu.`
      : t('Bạn chưa có đội. Chọn tối đa 3 con bằng `hbteam chicken duck rabbit`, xem mã từng con ở `hbzoo`.'));
  },
  dau({ hunting, guildId, userId, args, reply, t }) {
    const rival = mentioned(args);
    if (args.length && !rival) return reply(t('Gõ `hbbattle` để đấu xếp hạng hoặc `hbbattle @bạn` để đấu giao hữu.'));
    const r = hunting.battle(guildId, userId, rival);
    return reply(r.until ? t`⚔️ Đội đang nghỉ, đấu tiếp ${waitUntil(r.until)}.` : r.text);
  },
  thu({ store, progress, channelId, guildId, userId, args, message, reply, t }) {
    if (['bat', 'on', 'tat', 'off'].includes(args[0])) {
      if (!canManage(message)) return reply(t('Bạn cần quyền **Quản lý kênh** để dùng lệnh này.'));
      const on = ['bat', 'on'].includes(args[0]);
      store.setWildChannel(channelId, guildId, on);
      return reply(on ? t('🌿 Đã bật. Khi có từ 2 người trò chuyện, thỉnh thoảng sẽ có thú xuất hiện trong kênh này.') : t('Đã tắt thú hoang trong kênh này.'));
    }
    const have = store.items(guildId, userId);
    const owned = BEASTS.filter((b) => have.has(b.id));
    const points = owned.reduce((n, b) => n + POINTS.get(b.id) * have.get(b.id), 0);
    return reply(t`🐾 **Bộ sưu tập thú (${owned.length}/${BEASTS.length} loài, ${t.coins(points)} điểm)**\n${album(have, t)}\n\n✨ ${t.coins(progress.stat(guildId, userId, 'tinhhoa'))} tinh hoa · 📦 ${progress.stat(guildId, userId, 'box')} hộp quà`);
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
    t: speak(deps.store, message.guildId, message.author.id),
    now: (deps.now ?? Date.now)(),
  });
  return true;
}
