// Tải bộ từ điển mở và lọc thành data/vi.txt. Dấu * ở cuối: từ có trong cả 3 nguồn.
import { writeFileSync } from 'node:fs';

const COMMIT = '2c078cfc373b06e2980d324ce1d7bd13740c3319';
const URL_ = `https://raw.githubusercontent.com/undertheseanlp/dictionary/${COMMIT}/dictionary/words.txt`;

const res = await fetch(URL_);
if (!res.ok) throw new Error(`Không tải được từ điển: HTTP ${res.status}`);

const words = new Map();
for (const line of (await res.text()).split('\n')) {
  if (!line.trim()) continue;
  const { text, source } = JSON.parse(line);
  const word = text.normalize('NFC').trim();
  // Chữ hoa là tên riêng, bỏ qua.
  if (!/^\p{L}+ \p{L}+$/u.test(word) || word !== word.toLowerCase()) continue;
  words.set(word, source.length >= 3);
}
const lines = [...words].map(([w, common]) => (common ? `${w}*` : w)).sort();
writeFileSync(new URL('../data/vi.txt', import.meta.url), lines.join('\n') + '\n');
console.log(`Đã ghi ${lines.length} từ (${lines.filter((l) => l.endsWith('*')).length} từ phổ biến)`);
