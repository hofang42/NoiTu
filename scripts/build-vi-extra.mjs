// Bổ sung các từ thiếu trong data/vi.txt, ghi ra data/vi-extra.txt.
// Chạy: node scripts/build-vi-extra.mjs [thư mục chứa cc, wt.gz, kaikki đã tải sẵn]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { key } from '../src/text.js';

const COCCOC = '04cea4f6ca4aeb91c29c0f6110b5906c120b1830';
const SOURCES = {
  // Từ điển tách từ của Cốc Cốc (LGPL-3.0): lấy từ văn bản thật, viết thường hết nên lẫn cả tên riêng.
  cc: `https://raw.githubusercontent.com/coccoc/coccoc-tokenizer/${COCCOC}/dicts/tokenizer/vndic_multiterm`,
  // Tên bài Wikipedia tiếng Việt: chỉ dùng cách viết hoa để nhận ra tên riêng.
  'wt.gz': 'https://dumps.wikimedia.org/viwiki/latest/viwiki-latest-all-titles-in-ns0.gz',
  // Các mục tiếng Việt của Wiktionary tiếng Anh.
  kaikki: 'https://kaikki.org/dictionary/Vietnamese/kaikki.org-dictionary-Vietnamese.jsonl.gz',
};
const dir = process.argv[2];
async function load(name) {
  if (dir && existsSync(join(dir, name))) return readFileSync(join(dir, name));
  const res = await fetch(SOURCES[name]);
  if (!res.ok) throw new Error(`Không tải được ${name}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
const lines = (buffer) => buffer.toString('utf8').split('\n');
const isPair = (w) => /^\p{L}+ \p{L}+$/u.test(w) && w === w.toLowerCase();

const [cc, titles, wiktionary] = await Promise.all(Object.keys(SOURCES).map(load));
const known = new Set(readFileSync(new URL('../data/vi.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => key(l.replace('*', ''))));
const syllables = new Set([...known].flatMap((w) => w.split(' ')));

const defined = new Set();
for (const line of lines(gunzipSync(wiktionary))) {
  if (!line) continue;
  const { word, pos } = JSON.parse(line);
  const w = word.normalize('NFC');
  if (pos !== 'name' && isPair(w) && !known.has(key(w))) defined.add(key(w));
}
const seen = new Set();
for (const line of lines(cc)) {
  const w = line.replace(/\s+\d+\s*$/, '').normalize('NFC').trim();
  if (isPair(w) && !known.has(key(w)) && key(w).split(' ').every((s) => syllables.has(s))) seen.add(key(w));
}

// Tiếng thứ hai viết hoa gấp hơn hai lần viết thường thì coi là tên riêng: "Hà Giang", nhưng "Phim bom tấn".
const upper = new Map();
const lower = new Map();
for (const line of lines(gunzipSync(titles))) {
  const parts = line.normalize('NFC').match(/\p{L}+/gu) ?? [];
  for (let i = 1; i < parts.length; i++) {
    const w = key(`${parts[i - 1]} ${parts[i]}`);
    if (!seen.has(w)) continue;
    const count = parts[i][0] === parts[i][0].toLowerCase() ? lower : upper;
    count.set(w, (count.get(w) ?? 0) + 1);
  }
}
const isName = (w) => (upper.get(w) ?? 0) > 2 * (lower.get(w) ?? 0);

// "xác xuất" khi đã có "xác suất": lẫn phụ âm đầu hoặc dấu hỏi ngã thì coi là viết sai.
const SWAPS = [[/^x/, 's'], [/^s/, 'x'], [/^ch/, 'tr'], [/^tr/, 'ch'], [/^gi/, 'd'], [/^d/, 'gi'], [/^r/, 'd'], [/^r/, 'gi'], [/^d/, 'r'], [/^gi/, 'r'], ['\u0309', '\u0303'], ['\u0303', '\u0309']];
const RIGHT = new Set(['dày vò', 'ứng suất', 'xung huyết', 'túc trí', 'cặp xách', 'săm xe', 'sà lách', 'rẽ quạt', 'lã lướt']); // trông giống viết sai nhưng đúng
const isTypo = (w) => {
  if (RIGHT.has(w)) return false;
  const pair = w.split(' ');
  return pair.some((s, i) => SWAPS.some(([from, to]) => {
    const fixed = s.normalize('NFD').replace(from, to).normalize('NFC');
    return fixed !== s && known.has(key(pair.with(i, fixed).join(' ')));
  }));
};

const dropped = { names: [], typos: [] };
// Từ thông dụng mà cả ba nguồn đều thiếu, thêm tay khi có người chơi báo.
const BY_HAND = ['trào ngược', 'đôi mắt', 'cơn mưa', 'cơn gió', 'làn gió', 'làn da', 'tia nắng', 'bờ vai', 'ngọn đồi', 'học bài',
  'ngoằng ngoèo', 'mỉ miều', 'nhân tướng', 'thang bậc', 'sót lại'];
const kept = new Set([...defined, ...BY_HAND.map(key).filter((w) => !known.has(w))]);
for (const w of seen) {
  if (kept.has(w)) continue;
  if (isName(w)) dropped.names.push(w);
  else if (isTypo(w)) dropped.typos.push(w);
  else kept.add(w);
}
writeFileSync(new URL('../data/vi-extra.txt', import.meta.url), `${[...kept].sort().join('\n')}\n`);
console.log(`Đã ghi ${kept.size} từ (${defined.size} từ Wiktionary), bỏ ${dropped.names.length} tên riêng và ${dropped.typos.length} từ viết sai`);
if (process.env.SHOW) console.log(dropped.typos.join(', '));
