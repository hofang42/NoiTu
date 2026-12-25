import { ActionRowBuilder, ContainerBuilder, MessageFlags, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';

/** Khung Components V2: mỗi khối chữ một phần, cách nhau bằng vạch. Mỗi `rows` là một nút hoặc một hàng nút, nằm luôn trong khung. */
export function card(color, blocks, ...rows) {
  const box = new ContainerBuilder().setAccentColor(color);
  blocks.filter(Boolean).forEach((text, i) => {
    if (i) box.addSeparatorComponents(new SeparatorBuilder());
    box.addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
  });
  for (const row of rows.filter(Boolean)) box.addActionRowComponents(new ActionRowBuilder().addComponents(row));
  return { components: [box], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}
