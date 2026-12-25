/** Cá và thú. Bậc 0..4: thường, khá, hiếm, sử thi, huyền thoại. */
export const TIERS = ['Thường', 'Khá', 'Hiếm', 'Sử thi', 'Huyền thoại'];

const make = (prefix, prices, table) => table.flatMap((group, tier) =>
  group.map(([id, icon, name]) => ({ id: `${prefix}:${id}`, icon, name, tier, price: prices[tier] })));

export const FISH = make('ca', [40, 120, 400, 2_000, 10_000], [
  [['ro', '🐟', 'Cá rô'], ['tep', '🦐', 'Tép đồng'], ['ung', '🥾', 'Chiếc ủng cũ'], ['oc', '🐌', 'Ốc bươu']],
  [['chep', '🐠', 'Cá chép'], ['cua', '🦀', 'Cua đồng'], ['muc', '🦑', 'Mực ống']],
  [['noc', '🐡', 'Cá nóc'], ['bachtuoc', '🐙', 'Bạch tuộc'], ['tomhum', '🦞', 'Tôm hùm']],
  [['rua', '🐢', 'Rùa biển'], ['caheo', '🐬', 'Cá heo'], ['camap', '🦈', 'Cá mập']],
  [['cavoi', '🐋', 'Cá voi xanh'], ['rong', '🐉', 'Rồng nước']],
]);

export const BEASTS = make('thu', [30, 100, 350, 1_500, 8_000], [
  [['ga', '🐓', 'Gà'], ['vit', '🦆', 'Vịt'], ['chuot', '🐁', 'Chuột'], ['tho', '🐇', 'Thỏ'], ['ech', '🐸', 'Ếch']],
  [['meo', '🐈', 'Mèo'], ['cho', '🐕', 'Chó'], ['heo', '🐖', 'Heo'], ['soc', '🐿️', 'Sóc']],
  [['cao', '🦊', 'Cáo'], ['khi', '🐒', 'Khỉ'], ['nai', '🦌', 'Nai'], ['cu', '🦉', 'Cú']],
  [['ho', '🐅', 'Hổ'], ['voi', '🐘', 'Voi'], ['gautruc', '🐼', 'Gấu trúc']],
  [['kylan', '🦄', 'Kỳ lân'], ['khunglong', '🦖', 'Khủng long']],
]);
/** Thưởng khi bắt được một loài lần đầu, theo bậc. */
export const FIRST_BONUS = [100, 300, 1_000, 5_000, 20_000];

/** Cần câu: `odds` là phần trăm ra từng bậc, `cost` là giá nâng lên cấp này. */
export const RODS = [
  { name: 'Cần tre', cost: 0, odds: [60, 28, 10, 1.8, 0.2] },
  { name: 'Cần gỗ', cost: 10_000, odds: [50, 32, 14, 3.5, 0.5] },
  { name: 'Cần sắt', cost: 40_000, odds: [40, 34, 19, 6, 1] },
  { name: 'Cần bạc', cost: 120_000, odds: [30, 34, 25, 9, 2] },
  { name: 'Cần vàng', cost: 300_000, odds: [20, 32, 31, 13, 4] },
];
export const HUNT_ODDS = [60, 27, 10, 2.7, 0.3];
/** Thú tự xuất hiện trong kênh hiếm hơn thú đi săn. */
export const WILD_ODDS = [30, 35, 23, 10, 2];

export const FISH_MS = 30_000;
export const HUNT_MS = 60_000;

/** Chọn bậc theo `odds` rồi chọn đều một con trong bậc đó. */
export function draw(table, odds, random = Math.random) {
  let roll = random() * odds.reduce((a, b) => a + b, 0);
  let tier = 0;
  while (tier < odds.length - 1 && roll >= odds[tier]) roll -= odds[tier++];
  const group = table.filter((x) => x.tier === tier);
  return group[Math.floor(random() * group.length)];
}
