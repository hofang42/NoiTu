import { ActionRowBuilder, ContainerBuilder, MessageFlags, SeparatorBuilder, StringSelectMenuBuilder, TextDisplayBuilder } from 'discord.js';
import { TRIVIA_ROUNDS_MAX } from './trivia.js';
import { VTV_ROUNDS_MAX } from './vtv.js';
import { MIN_PLAYERS } from './werewolf.js';

export const HELP_PREFIX = 'help:';
const HOME = 'home';

/** Từng nhóm lệnh: mỗi dòng một lệnh để đọc được trên điện thoại. */
const groups = (t) => [
  { id: 'games', icon: '🎮', name: t('Trò chơi chung'), about: t('Nối từ, đoán từ, đố vui, Ma Sói'), lines: [
    t('`/noitu start` nối từ, chơi cả ngày trong một kênh'),
    t('`hbwordle` cả kênh cùng đoán một từ, thêm `en` hoặc `vi` để chọn tiếng'),
    t('`hbwordle en 7` tiếng Anh 5, 6 hoặc 7 chữ cái'),
    t('`/wordle` từ của ngày, chơi riêng, thưởng tới 3.000 xu'),
    t`\`hbtrivia\` đố vui 5 câu, thêm số để đổi (tối đa ${TRIVIA_ROUNDS_MAX})`,
    t('`hbtrivia emoji` chọn loại, có `general`, `emoji`, `proverb`'),
    t`\`hbvtv 5\` Vua Tiếng Việt, xáo chữ (tối đa ${VTV_ROUNDS_MAX} câu)`,
    t`\`hbwerewolf\` Ma Sói, từ ${MIN_PLAYERS} người`,
    t('-# Dừng giữa chừng: `hbwordle stop`, `hbtrivia stop`, `hbvtv stop`, `hbwerewolf stop`'),
  ] },
  { id: 'bets', icon: '🎲', name: t('Tiêu xu'), about: t('Đấu giá, thổi bóng bay, đua vịt, bầu cua, tài xỉu'), lines: [
    t('`hbauction` đấu giá kho cũ, đoán xem trong đó có gì'),
    t('`hbauction big` kho lớn · `hbauction huge` kho khổng lồ'),
    t('`hbballoon 500` thổi bóng bay, từ 2 người, ai làm nổ thì thua'),
    t('`hbrace` đua vịt, cược con về nhất'),
    t('`hbbc` bầu cua · `hbtx` tài xỉu'),
    t('-# Xu chỉ để chơi trong bot, không đổi ra tiền thật.'),
  ] },
  { id: 'coins', icon: '🪙', name: t('Xu và nhiệm vụ'), about: t('Điểm danh, ví, bảng xếp hạng, cho xu'), lines: [
    t('`hbdaily` điểm danh, nhận xu và hộp quà'),
    t('`hbquest` ba nhiệm vụ mỗi ngày'),
    t('`hbcash` xem ví'),
    t('`hbtop` ai nhiều xu nhất'),
    t('`hbgive @bạn 5k` cho xu'),
  ] },
  { id: 'fish', icon: '🎣', name: t('Câu cá'), about: t('Câu, bán, nâng cần, mở vùng mới'), lines: [
    t('`hbfish` quăng câu'),
    t('`hbinv` túi cá · `hbsell` bán hết cá'),
    t('`hbrod` xem cần câu · `hbrod up` nâng cần'),
    t('`hbgo` xem các vùng · `hbgo river` đổi vùng'),
    t('`hbshop` cửa hàng · `hbbuy worm 10` mua mồi'),
    t('`hbbait worm` móc mồi · `hbbait none` tháo mồi'),
    t('`hbdex` sổ cá · `hbrecord` cá nặng nhất server'),
  ] },
  { id: 'hunt', icon: '🏹', name: t('Săn thú'), about: t('Săn, sưu tập, lập đội đấu thú, robot săn hộ'), lines: [
    t('`hbhunt` đi săn'),
    t('`hbzoo` bộ sưu tập · `hbtop zoo` xếp hạng'),
    t('`hbopen` mở hộp quà lấy ngọc'),
    t('`hbteam chicken duck rabbit` chọn đội 3 con'),
    t('`hbbattle` đấu xếp hạng · `hbbattle @bạn` giao hữu'),
    t('`hbauto` robot tự đi săn khi bạn bận · `hbauto 2h`'),
    t('`hbsell zoo` bán thú trùng · `hbsac` đổi lấy tinh hoa'),
  ] },
  { id: 'settings', icon: '⚙️', name: t('Cài đặt'), about: t('Ngôn ngữ, thú hoang trong kênh'), lines: [
    t('`hblang me en` chỉ đổi câu trả lời cho bạn'),
    t('`hblang en` đổi cho cả server (cần quyền Quản lý server)'),
    t('`hbzoo on` / `hbzoo off` thú tự xuất hiện trong kênh (cần quyền Quản lý kênh)'),
  ] },
];

/** Tin hướng dẫn. `userId` nằm trong mã của menu nên bot khởi động lại vẫn bấm được. */
export function helpMessage(t, userId, page = HOME) {
  const all = groups(t);
  const open = all.find((g) => g.id === page);
  const text = (content) => new TextDisplayBuilder().setContent(content);
  const box = new ContainerBuilder().setAccentColor(0x3498db);
  if (open) {
    box.addTextDisplayComponents(text(`## ${open.icon} ${open.name}`), text(open.lines.join('\n')));
  } else {
    box.addTextDisplayComponents(text(t('## HermesBet\nMới chơi thì thử ba lệnh này trước:')),
      text([t('`hbdaily` nhận xu mỗi ngày'), t('`hbfish` câu cá kiếm xu'), t('`hbwordle` rủ cả kênh đoán từ')].join('\n')))
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(text(all.map((g) => `${g.icon} **${g.name}**\n-# ${g.about}`).join('\n')));
  }
  const menu = new StringSelectMenuBuilder().setCustomId(HELP_PREFIX + userId).setPlaceholder(t('Chọn nhóm lệnh để xem'))
    .addOptions([{ label: t('Trang đầu'), value: HOME, emoji: '🏠', default: !open },
      ...all.map((g) => ({ label: g.name, description: g.about, value: g.id, emoji: g.icon, default: g === open }))]);
  box.addSeparatorComponents(new SeparatorBuilder()).addActionRowComponents(new ActionRowBuilder().addComponents(menu));
  return { components: [box], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

/** Menu chọn nhóm: người gọi lệnh thì đổi trang tại chỗ, người khác thì được mở bản riêng. */
export function handleHelp(interaction, t) {
  const msg = helpMessage(t, interaction.user.id, interaction.values[0]);
  if (interaction.customId === HELP_PREFIX + interaction.user.id) return interaction.update(msg);
  return interaction.reply({ ...msg, flags: msg.flags | MessageFlags.Ephemeral });
}
