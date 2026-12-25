import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Store } from './store.js';
import { Dictionary, loadWords } from './dictionary.js';
import { createLookup } from './online.js';
import { Game } from './game.js';
import { createBot } from './bot.js';

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('Thiếu DISCORD_TOKEN. Chép .env.example thành .env rồi điền token.');
  process.exit(1);
}

const dbPath = process.env.DB_PATH || 'storage/noitu.db';
mkdirSync(dirname(dbPath), { recursive: true });
const store = new Store(dbPath);
const dict = new Dictionary({ words: loadWords(), store, online: createLookup() });
const game = new Game({ store, dict });
const client = createBot({ game, store, dict });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await client.finish(); // lật nốt kết quả đang mở dở
    await client.destroy();
    store.close();
    process.exit(0);
  });
}

try {
  await client.login(token);
} catch (e) {
  console.error('Không đăng nhập được:', e.message);
  if (/disallowed intents/i.test(e.message)) console.error('Hãy bật Message Content Intent trong trang Bot của Discord Developer Portal.');
  // Không gọi process.exit ngay để kết nối mạng kịp đóng sạch.
  process.exitCode = 1;
  await client.destroy();
  store.close();
}
