import { fileURLToPath } from 'node:url';
import { ANIMALS } from './economy.js';

/** Emoji thường, dùng khi chưa tải được emoji động. */
export const FALLBACK = {
  ok: '✅', bad: '❌', unsure: '⚠️',
  1: '1️⃣', 2: '2️⃣', 3: '3️⃣', 4: '4️⃣', 5: '5️⃣', 6: '6️⃣', 7: '7️⃣', 8: '8️⃣', 9: '9️⃣', 10: '🔟',
};
/** Emoji bầu cua: 6 con vật và 3 bát đang xóc `xoc1`..`xoc3`, mỗi bát lắc một nhịp. */
export const ANIMAL_FALLBACK = {
  ...Object.fromEntries(ANIMALS.map((a) => [a.id, a.fallback])), xoc1: '🎲', xoc2: '🎲', xoc3: '🎲',
};

/** Sáu mặt xúc xắc của tài xỉu. */
export const DICE_FALLBACK = { 1: '1️⃣', 2: '2️⃣', 3: '3️⃣', 4: '4️⃣', 5: '5️⃣', 6: '6️⃣' };

/**
 * Tìm emoji động `<prefix><kind>` của ứng dụng, thiếu cái nào thì tải lên từ `assets/`.
 * `manager` là `client.application.emojis`. Cái nào lỗi thì giữ emoji thường.
 */
async function loadEmojis(manager, prefix, fallback) {
  const existing = await manager.fetch();
  const result = { ...fallback };
  for (const kind of Object.keys(fallback)) {
    const name = `${prefix}${kind}`;
    try {
      const emoji = existing.find((e) => e.name === name)
        ?? await manager.create({ name, attachment: fileURLToPath(new URL(`../assets/${name}.gif`, import.meta.url)) });
      result[kind] = emoji.toString(); // dạng <a:tên:id>, chỉ có id thì discord.js gửi sai tên
    } catch (e) {
      console.error(`Không tải được emoji ${name}:`, e.message);
    }
  }
  return result;
}

export const loadReactions = (manager) => loadEmojis(manager, 'noitu_', FALLBACK);
export const loadAnimals = (manager) => loadEmojis(manager, 'baucua_', ANIMAL_FALLBACK);
export const loadDice = (manager) => loadEmojis(manager, 'taixiu_', DICE_FALLBACK);
