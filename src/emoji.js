import { fileURLToPath } from 'node:url';

const FILES = { ok: 'noitu_ok', bad: 'noitu_bad', unsure: 'noitu_unsure' };

/** Emoji thường, dùng khi chưa tải được emoji động. */
export const FALLBACK = { ok: '✅', bad: '❌', unsure: '⚠️' };

/** Tìm emoji động của ứng dụng, thiếu cái nào thì tải lên. `manager` là `client.application.emojis`. */
export async function loadReactions(manager) {
  const existing = await manager.fetch();
  const reactions = { ...FALLBACK };
  for (const [kind, name] of Object.entries(FILES)) {
    try {
      const emoji = existing.find((e) => e.name === name)
        ?? await manager.create({ name, attachment: fileURLToPath(new URL(`../assets/${name}.gif`, import.meta.url)) });
      reactions[kind] = emoji.toString(); // dạng <a:tên:id>, chỉ có id thì discord.js gửi sai tên
    } catch (e) {
      console.error(`Không tải được emoji ${name}:`, e.message);
    }
  }
  return reactions;
}
