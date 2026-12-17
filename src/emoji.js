import { fileURLToPath } from 'node:url';

/** Emoji thường, dùng khi chưa tải được emoji động. */
export const FALLBACK = {
  ok: '✅', bad: '❌', unsure: '⚠️',
  1: '1️⃣', 2: '2️⃣', 3: '3️⃣', 4: '4️⃣', 5: '5️⃣', 6: '6️⃣', 7: '7️⃣', 8: '8️⃣', 9: '9️⃣', 10: '🔟',
};

/** Tìm emoji động của ứng dụng, thiếu cái nào thì tải lên. `manager` là `client.application.emojis`. */
export async function loadReactions(manager) {
  const existing = await manager.fetch();
  const reactions = { ...FALLBACK };
  for (const kind of Object.keys(FALLBACK)) {
    const name = `noitu_${kind}`;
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
