/** Dữ liệu cá, thú và các bảng số của hai trò. Bậc 0..5. Mã món đã có trong database nên không được đổi. */
export const TIERS = ['Thường', 'Khá', 'Hiếm', 'Sử thi', 'Huyền thoại', 'Thần thoại'];

// --- Câu cá
export const FISH_PRICES = [30, 70, 180, 700, 4_000];
export const FISH_XP = [5, 10, 25, 80, 300];
/** Tỉ lệ gốc từng bậc cá, trước khi tính may mắn. */
export const FISH_ODDS = [62, 27, 9, 1.8, 0.2];
/** Cân nặng thường gặp (gam) theo bậc. */
const GRAMS = [250, 1_500, 6_000, 40_000, 250_000];

export const PLACES = [
  { id: 'ao', en: 'pond', name: 'Ao làng', icon: '🏞️', level: 1, rate: 1, fish: [
    ['ro', '🐟', 'Cá rô', 0], ['tep', '🦐', 'Tép đồng', 0], ['oc', '🐌', 'Ốc bươu', 0], ['ung', '🥾', 'Chiếc ủng cũ', 0],
    ['chep', '🐠', 'Cá chép', 1], ['cua', '🦀', 'Cua đồng', 1], ['loc', '🐟', 'Cá lóc', 2], ['rua', '🐢', 'Rùa già', 3], ['chepvang', '🎏', 'Cá chép vàng', 4]] },
  { id: 'song', en: 'river', name: 'Sông Cửu Long', icon: '🛶', level: 5, rate: 1.1, fish: [
    ['linh', '🐟', 'Cá linh', 0], ['sac', '🐟', 'Cá sặc', 0], ['basa', '🐠', 'Cá basa', 1], ['tra', '🐠', 'Cá tra', 1],
    ['tomcang', '🦐', 'Tôm càng xanh', 2], ['casau', '🐊', 'Cá sấu', 3], ['rong', '🐉', 'Rồng nước', 4]] },
  { id: 'bien', en: 'sea', name: 'Biển Phú Quốc', icon: '🏖️', level: 12, rate: 1.2, fish: [
    ['nuc', '🐟', 'Cá nục', 0], ['trich', '🐟', 'Cá trích', 0], ['muc', '🦑', 'Mực ống', 1], ['ghe', '🦀', 'Ghẹ xanh', 1],
    ['noc', '🐡', 'Cá nóc', 2], ['bachtuoc', '🐙', 'Bạch tuộc', 2], ['caheo', '🐬', 'Cá heo', 3], ['ngoctrai', '🦪', 'Trai ngọc khổng lồ', 4]] },
  { id: 'sanho', en: 'reef', name: 'Rạn san hô', icon: '🪸', level: 20, rate: 1.35, fish: [
    ['he', '🐠', 'Cá hề', 0], ['saobien', '⭐', 'Sao biển', 0], ['sua', '🪼', 'Sứa', 1], ['mu', '🐟', 'Cá mú', 1],
    ['tomhum', '🦞', 'Tôm hùm', 2], ['haicau', '🦭', 'Hải cẩu', 3], ['nguoica', '🧜', 'Người cá', 4]] },
  { id: 'sau', en: 'deep', name: 'Biển sâu', icon: '🌊', level: 30, rate: 1.5, fish: [
    ['denlong', '🏮', 'Cá lồng đèn', 0], ['mucma', '🦑', 'Mực ma', 0], ['kiem', '🗡️', 'Cá kiếm', 1], ['ngu', '🐟', 'Cá ngừ vây xanh', 1],
    ['cuahoangde', '🦀', 'Cua hoàng đế', 2], ['camap', '🦈', 'Cá mập', 3], ['cavoi', '🐋', 'Cá voi xanh', 4]] },
];
for (const p of PLACES) {
  p.fish = p.fish.map(([id, icon, name, tier]) => ({
    id: `ca:${id}`, icon, name, tier, price: Math.round(FISH_PRICES[tier] * p.rate), grams: GRAMS[tier] * p.rate, place: p.id }));
}
export const FISH = PLACES.flatMap((p) => p.fish);
/** Thưởng khi câu đủ mọi loài ở một vùng. */
export const placeBonus = (place) => 5_000 * (PLACES.indexOf(place) + 1);

/** `catch` là số cá mỗi lần quăng, `luck` đẩy tỉ lệ về bậc cao. */
export const RODS = [
  { name: 'Cần tre', cost: 0, catch: 1, luck: 0 },
  { name: 'Cần gỗ', cost: 10_000, catch: 2, luck: 0.05 },
  { name: 'Cần sắt', cost: 40_000, catch: 2, luck: 0.2 },
  { name: 'Cần bạc', cost: 120_000, catch: 3, luck: 0.3 },
  { name: 'Cần vàng', cost: 300_000, catch: 3, luck: 0.5 },
];
export const BAITS = [
  { id: 'giun', en: 'worm', name: 'Giun', icon: '🪱', price: 20, level: 1, catch: 1, luck: 0, xp: 0.9, chest: 1, about: '+1 cá, giảm 10% kinh nghiệm' },
  { id: 'tom', en: 'shrimp', name: 'Tôm tươi', icon: '🍤', price: 60, level: 3, catch: 0, luck: 0.35, xp: 1, chest: 1, about: 'dễ ra cá hiếm hơn' },
  { id: 'namcham', en: 'magnet', name: 'Nam châm', icon: '🧲', price: 50, level: 8, catch: 0, luck: -0.2, xp: 1, chest: 3, about: 'gấp 3 cơ hội gặp rương, cá kém hơn' },
  { id: 'than', en: 'magic', name: 'Mồi thần', icon: '✨', price: 200, level: 15, catch: 1, luck: 0.4, xp: 1.2, chest: 1, about: '+1 cá, dễ ra cá hiếm, thêm 20% kinh nghiệm' },
];
export const CHARMS = [
  { id: 'tai', name: 'Bùa Tài Lộc', icon: '🧧', about: '+2% giá bán cá mỗi cấp' },
  { id: 'may', name: 'Bùa May Mắn', icon: '🍀', about: '+2% may mắn mỗi cấp' },
  { id: 'hoc', name: 'Bùa Học Hỏi', icon: '📿', about: '+3% kinh nghiệm mỗi cấp' },
];
export const CHARM_MAX = 10;
export const CHEST_CHANCE = 0.03;
export const BIG_CHANCE = 0.12;
/** Kinh nghiệm cần để từ `level` lên cấp kế. */
export const fishNeed = (level) => 40 * level;

// --- Săn thú
export const BEAST_PRICES = [25, 70, 220, 1_200, 7_000, 50_000];
const KINDS = ['cong', 'thu', 'nhanh'];
export const KIND_NAMES = { cong: '⚔️ Công', thu: '🛡️ Thủ', nhanh: '💨 Nhanh' };
export const BEASTS = [
  [['ga', '🐓', 'Gà'], ['vit', '🦆', 'Vịt'], ['chuot', '🐁', 'Chuột'], ['tho', '🐇', 'Thỏ'], ['ech', '🐸', 'Ếch']],
  [['meo', '🐈', 'Mèo'], ['heo', '🐖', 'Heo'], ['soc', '🐿️', 'Sóc'], ['cho', '🐕', 'Chó'], ['trau', '🐃', 'Trâu']],
  [['cao', '🦊', 'Cáo'], ['nai', '🦌', 'Nai'], ['khi', '🐒', 'Khỉ'], ['cu', '🦉', 'Cú'], ['nhim', '🦔', 'Nhím']],
  [['ho', '🐅', 'Hổ'], ['voi', '🐘', 'Voi'], ['bao', '🐆', 'Báo'], ['gautruc', '🐼', 'Gấu trúc'], ['tegiac', '🦏', 'Tê giác']],
  [['khunglong', '🦖', 'Khủng long'], ['longco', '🦕', 'Long cổ'], ['kylan', '🦄', 'Kỳ lân']],
  [['rongthan', '🐲', 'Rồng thần'], ['rua4', '🐢', 'Thần Kim Quy'], ['lac', '🦩', 'Chim Lạc']],
].flatMap((group, tier) => group.map(([id, icon, name], i) => ({
  id: `thu:${id}`, key: id, icon, name, tier, price: BEAST_PRICES[tier], kind: KINDS[i % 3] })));
/** Thưởng khi bắt được một loài lần đầu, theo bậc. */
export const FIRST_BONUS = [100, 300, 1_000, 5_000, 20_000, 100_000];
export const ZOO_POINTS = [1, 5, 20, 100, 1_000, 5_000];
export const ESSENCE = [1, 3, 10, 60, 400, 3_000];
export const PET_XP = [2, 5, 10, 40, 150, 500];
export const HUNT_ODDS = [59, 28, 10, 2.6, 0.37, 0.03];
/** Thú tự xuất hiện trong kênh hiếm hơn thú đi săn. */
export const WILD_ODDS = [30, 35, 23, 10, 1.9, 0.1];

/** Ngọc trong hộp quà, tự có tác dụng ngay và cộng dồn số lượt. */
export const GEMS = [
  { id: 'san1', name: 'Ngọc Săn', icon: '💎', weight: 45, animals: 1, luck: 0, charges: 25, about: '+1 thú mỗi lần săn' },
  { id: 'may', name: 'Ngọc May', icon: '🔮', weight: 35, animals: 0, luck: 0.4, charges: 25, about: 'dễ gặp thú hiếm hơn' },
  { id: 'san2', name: 'Đại Ngọc', icon: '💠', weight: 20, animals: 2, luck: 0, charges: 25, about: '+2 thú mỗi lần săn' },
];
export const BOX_CHANCE = 0.05;
export const BOX_DAILY = 3;

/** Bẫy của bản cũ, chỉ còn dùng để trả thú cho người chưa thu. */
export const trapRate = (level) => 2 + level;
export const trapHours = (level) => Math.min(12, 3 + level);
/**
 * Robot săn thú theo cấp của từng chỉ số. Một con bán trung bình được khoảng 128 xu, nên giá luôn dưới mức đó.
 * Tốc độ cao nhất 26 con mỗi giờ, thấp hơn nhiều so với tự săn (120 lần mỗi giờ).
 */
export const autoRate = (level) => 6 + 2 * level;
export const autoHours = (level) => 3 + level;
export const autoPrice = (level) => 42 - 2 * level;
export const autoXp = (level) => 20 * level;
export const AUTO_MIN_MINUTES = 15;
/** Tinh hoa cần để nâng một chỉ số từ `level` lên cấp kế. */
export const upgradeCost = (level) => 40 * level * level;

export const PET_LEVEL_MAX = 50;
export const petNeed = (level) => 50 * level;

export const FISH_MS = 30_000;
export const HUNT_MS = 30_000;
export const BATTLE_MS = 30_000;

/** Tính cấp từ tổng kinh nghiệm: { level, xp (trong cấp), need }. */
export function levelOf(total, needOf, max = Infinity) {
  let level = 1;
  let xp = total;
  while (level < max && xp >= needOf(level)) xp -= needOf(level++);
  return { level, xp, need: needOf(level) };
}

/** May mắn nhân trọng số bậc i với (1 + luck)^i, nên bậc càng cao càng được lợi. */
export const withLuck = (odds, luck) => odds.map((w, i) => w * (1 + luck) ** i);

export function pick(list, random = Math.random) { return list[Math.floor(random() * list.length)]; }

/** Chọn bậc theo `odds` rồi chọn đều một con trong bậc đó. */
export function draw(table, odds, random = Math.random) {
  let roll = random() * odds.reduce((a, b) => a + b, 0);
  let tier = 0;
  while (tier < odds.length - 1 && roll >= odds[tier]) roll -= odds[tier++];
  return pick(table.filter((x) => x.tier === tier), random);
}
