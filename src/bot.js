import {
  Client, Events, GatewayIntentBits, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, InteractionContextType,
} from 'discord.js';
import { LANGS, parse, key, tail } from './text.js';

const REACTION = { ok: '✅', win: '✅', bad: '❌', unsure: '⚠️' };
const ADMIN = new Set(['batdau', 'dung', 'themtu']);

const langOption = (required) => (o) =>
  o.setName('ngonngu').setDescription('Ngôn ngữ').setRequired(required)
    .addChoices(...Object.entries(LANGS).map(([value, name]) => ({ name, value })));

export const command = new SlashCommandBuilder()
  .setName('noitu')
  .setDescription('Trò chơi nối từ')
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) => s.setName('batdau').setDescription('Mở ván trong kênh này (cần quyền Quản lý kênh)').addStringOption(langOption(true)))
  .addSubcommand((s) => s.setName('dung').setDescription('Dừng ván trong kênh này (cần quyền Quản lý kênh)'))
  .addSubcommand((s) => s.setName('tu').setDescription('Xem từ hiện tại'))
  .addSubcommand((s) => s.setName('bxh').setDescription('Bảng xếp hạng').addStringOption(langOption(false)))
  .addSubcommand((s) => s.setName('themtu').setDescription('Thêm từ còn thiếu (cần quyền Quản lý kênh)')
    .addStringOption((o) => o.setName('tu').setDescription('Từ cần thêm').setRequired(true).setMaxLength(60)));

export const prompt = (lang, word) =>
  lang === 'vi'
    ? `**${word}** → nối bằng từ 2 tiếng bắt đầu bằng **${tail('vi', word)}**`
    : `**${word}** → next word starts with **${tail('en', word).toUpperCase()}**`;

export async function handleMessage(message, game) {
  if (message.author.bot || !message.inGuild()) return;
  const turn = await game.play({ channelId: message.channelId, userId: message.author.id, text: message.content });
  if (!turn) return;
  // Reaction lỗi (tin bị xoá, thiếu quyền) vẫn phải báo từ mới, vì ván đã đổi.
  await message.react(REACTION[turn.result]).catch((e) => console.error('Không thả được reaction:', e.message));
  if (turn.result === 'win') {
    const { lang } = game.store.game(message.channelId) ?? {};
    if (!lang) return;
    await message.channel.send({
      content: `🏆 Không còn từ nào nối được **${turn.word}**, <@${message.author.id}> thắng!\nVán mới: ${prompt(lang, turn.next)}`,
      allowedMentions: { parse: [] },
    });
  }
}

export async function handleCommand(interaction, { game, store, dict }) {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'noitu' || !interaction.inGuild()) return;
  const { channelId, guildId, options } = interaction;
  const sub = options.getSubcommand();
  const whisper = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  if (ADMIN.has(sub) && !interaction.memberPermissions.has(PermissionFlagsBits.ManageChannels)) {
    return whisper('Bạn cần quyền **Quản lý kênh** để dùng lệnh này.');
  }
  const current = store.game(channelId);

  if (sub === 'bxh') {
    const lang = options.getString('ngonngu') ?? current?.lang ?? 'vi';
    const rows = store.top(guildId, lang);
    const list = rows.map((r, i) => `${i + 1}. <@${r.user_id}>: ${r.points} điểm`).join('\n');
    return interaction.reply({
      content: `🏅 **Bảng xếp hạng ${LANGS[lang]}**\n${list || 'Chưa có ai ghi điểm.'}`,
      allowedMentions: { parse: [] },
    });
  }
  if (sub === 'batdau') {
    if (current) return whisper(`Kênh này đang có ván ${LANGS[current.lang]}. Dùng \`/noitu dung\` trước nếu muốn mở ván khác.`);
    const lang = options.getString('ngonngu');
    const { word } = game.start(channelId, guildId, lang);
    return interaction.reply(`🎮 Bắt đầu nối từ **${LANGS[lang]}**!\n${prompt(lang, word)}`);
  }

  if (!current) return whisper('Kênh này chưa có ván nào. Dùng `/noitu batdau` để mở.');
  if (sub === 'tu') return interaction.reply(prompt(current.lang, current.current));
  if (sub === 'dung') {
    game.stop(channelId);
    return interaction.reply('🛑 Đã dừng ván nối từ. Điểm vẫn được giữ.');
  }
  if (sub === 'themtu') {
    const word = parse(current.lang, options.getString('tu'));
    if (!word || (current.lang === 'en' && word.length < 3)) {
      return whisper(current.lang === 'vi' ? 'Từ phải có đúng 2 tiếng.' : 'Từ phải là 1 từ tiếng Anh, ít nhất 3 chữ.');
    }
    dict.add(guildId, current.lang, word);
    return interaction.reply(`📖 Đã thêm **${key(word)}** vào từ điển ${LANGS[current.lang]} của server.`);
  }
}

export function createBot(deps) {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  });
  client.once(Events.ClientReady, async (c) => {
    console.log(`Đã đăng nhập: ${c.user.tag}`);
    try {
      await c.application.commands.set([command]);
    } catch (e) {
      console.error('Không đăng ký được lệnh:', e);
    }
  });
  client.on(Events.MessageCreate, (m) => handleMessage(m, deps.game).catch((e) => console.error('Lỗi xử lý tin nhắn:', e)));
  client.on(Events.InteractionCreate, (i) => handleCommand(i, deps).catch((e) => console.error('Lỗi xử lý lệnh:', e)));
  client.on(Events.Error, (e) => console.error('Lỗi kết nối:', e));
  return client;
}
