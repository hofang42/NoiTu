import { ButtonBuilder, ButtonStyle } from 'discord.js';

/** Nút xem nghĩa của đáp án, chỉ gắn khi đã lộ đáp án. Bot xử lý nút này ở bot.js cùng chỗ với ❓ của nối từ. */
export const MEANING_PREFIX = 'wd:mean:';
export const meaningButton = (lang, answer, t) =>
  new ButtonBuilder().setCustomId(`${MEANING_PREFIX}${lang}:${answer}`).setEmoji('❓').setLabel(t('Xem nghĩa')).setStyle(ButtonStyle.Secondary);
