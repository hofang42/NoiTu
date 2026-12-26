import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { card } from './card.js';
import { COIN, vnDay } from './economy.js';
import { speak } from './lang.js';
import { parse } from './text.js';

export const WORDLE_PREFIX = 'wd:';
/** Nút xem nghĩa đáp án, chỉ gắn khi ván đã xong. Bot xử lý nút này ở bot.js cùng chỗ với ❓ của nối từ. */
export const MEANING_PREFIX = 'wd:mean:';
export const TRIES = 6;
/** Thưởng theo số lần đoán: đúng ngay lần đầu được nhiều nhất. */
export const WORDLE_COINS = [3_000, 2_000, 1_500, 1_200, 1_000, 800];
/** Mỗi ngày thắng liên tiếp cộng thêm chừng này, tối đa 10 ngày. */
export const WORDLE_STREAK_COINS = 100;
/**
 * Mô phỏng người chơi cho Wordle gốc (tiếng Anh 5 chữ, 6 lượt) thắng khoảng 87%. Tiếng Việt 7 lượt được 85-92%,
 * tức là ngang mức đó; 8 lượt thì dễ quá, còn 6 lượt thì từ 6-7 chữ chỉ còn khoảng 80%.
 */
export const roomTries = (lang, length) => (lang === 'vi' ? 7 : Math.max(6, length));
/** Số chữ cái chọn được ở bảng chung tiếng Anh. */
export const EN_LENGTHS = [5, 6, 7];
/** Bảng chung của cả kênh: người đoán ra và những người đã góp lượt đều có thưởng. */
export const ROOM_WIN_COINS = 400;
export const ROOM_HELP_COINS = 100;
/** Mỗi ngày chỉ trả xu cho chừng này ván chung, để không ai cày xu. */
export const ROOM_DAILY = 10;
/** Một người muốn đoán hai lượt liền thì phải chờ, để người khác kịp đoán. */
export const ROOM_WAIT_MS = 15_000;
/** Discord chỉ cho 3 giây để trả lời ô nhập, nên tra mạng lâu hơn mức này thì thôi. */
const LOOKUP_MS = 1_800;
const DAY = 24 * 3600_000;
const HIT = '🟩';
const NEAR = '🟨';
const MISS = '⬛';

/** Chỉ còn chữ cái a-z: bỏ dấu, bỏ khoảng trắng ("Học sinh" thành "hocsinh"). */
export const plain = (text) => text.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/[^a-z]/g, '');
const readList = (lang) => readFileSync(new URL(`../data/wordle-${lang}.txt`, import.meta.url), 'utf8')
  .split(lang === 'vi' ? /\r?\n/ : /\s+/).filter(Boolean);
/** `long` là từ tiếng Anh 6 và 7 chữ cái, chỉ dùng ở bảng chung. Từ của ngày vẫn 5 chữ cái. */
export const loadAnswers = () => ({ vi: readList('vi'), en: readList('en'), long: readList('en-long') });

/** Màu từng chữ. Chữ xuất hiện bao nhiêu lần trong đáp án thì chỉ được tô chừng ấy lần. */
export function paint(guess, answer) {
  const left = [...answer];
  const colors = [...guess].map((c, i) => {
    if (c !== answer[i]) return MISS;
    left[i] = null;
    return HIT;
  });
  [...guess].forEach((c, i) => {
    const at = colors[i] === MISS ? left.indexOf(c) : -1;
    if (at < 0) return;
    left[at] = null;
    colors[i] = NEAR;
  });
  return colors;
}
const tiles = (word) => [...word].map((c) => String.fromCodePoint(0x1F1E6 + c.charCodeAt(0) - 97)).join(' ');

const ACCENT = { play: 0xf2c230, won: 0x3d9142, lost: 0xc0392b };
/** Tin kiểu cũ còn embed thì không đổi sang khung mới được, nên đăng bảng mới. */
const renew = (interaction, view, flags = 0) => (interaction.message && !interaction.message.flags.has(MessageFlags.IsComponentsV2)
  ? interaction.reply({ ...view, flags: view.flags | flags }) : interaction.update(view));
const KEYBOARD = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const missingOf = (words, answer) => [...new Set(words.join(''))].filter((c) => !answer.includes(c)).sort().join(' ').toUpperCase();

/**
 * Đoán từ kiểu Wordle, có hai cách chơi: bảng chung cả kênh cùng đoán, và từ của ngày mỗi người một bảng.
 * Từ của ngày: Mỗi server một từ mỗi ngày, ai cũng đoán cùng từ đó.
 * Bảng đoán chỉ người chơi thấy, xong thì đăng ô màu (không có chữ) ra kênh để khoe.
 */
export class Wordle {
  #guessable;

  constructor({ store, progress, dict, now = Date.now, random = Math.random, tiles = () => null, answers = loadAnswers() }) {
    Object.assign(this, { store, progress, dict, now, random, tiles, answers });
    store.db.exec(`CREATE TABLE IF NOT EXISTS wordle (
      guild_id TEXT NOT NULL, user_id TEXT NOT NULL, day TEXT NOT NULL, lang TEXT NOT NULL, answer TEXT NOT NULL,
      guesses TEXT NOT NULL, PRIMARY KEY (guild_id, user_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS wordle_rooms (
      channel_id TEXT PRIMARY KEY, id TEXT NOT NULL, guild_id TEXT NOT NULL, owner TEXT NOT NULL,
      lang TEXT NOT NULL, answer TEXT NOT NULL, guesses TEXT NOT NULL) WITHOUT ROWID`);
    // Code và danh sách từ đều công khai, nên thứ tự từ phải trộn với một chuỗi bí mật chỉ có trong database.
    this.seed = progress.choice('*', '*', 'wordle') ?? randomUUID();
    progress.setChoice('*', '*', 'wordle', this.seed);
  }

  /** Mỗi server đi hết danh sách theo thứ tự riêng rồi mới lặp lại. */
  answerOf(guildId, lang) {
    const list = this.answers[lang];
    const rank = (w) => createHash('sha256').update(`${this.seed}:${guildId}:${lang}:${w}`).digest('hex');
    const order = list.map((w) => [rank(w), w]).sort(([a], [b]) => (a < b ? -1 : 1));
    return order[Date.parse(vnDay(this.now())) / DAY % list.length][1];
  }

  /** Ván hôm nay của một người. Ngôn ngữ và đáp án giữ nguyên từ lượt đoán đầu tiên. */
  today(guildId, userId, lang) {
    const day = vnDay(this.now());
    const row = this.store.db.prepare('SELECT * FROM wordle WHERE guild_id = ? AND user_id = ? AND day = ?').get(guildId, userId, day);
    const game = row ? { ...row, guesses: row.guesses.split(' ') } : { day, lang, answer: this.answerOf(guildId, lang), guesses: [] };
    const won = game.guesses.at(-1) === plain(game.answer);
    return { ...game, won, over: won || game.guesses.length >= TRIES };
  }

  #isWord(guildId, lang, word) {
    this.#guessable ??= new Set([...this.dict.langs.vi.keys, ...this.answers.vi].map(plain));
    const built = lang === 'en' ? this.dict.has('en', word) || this.answers.en.includes(word) : this.#guessable.has(word);
    // Từ server tự thêm bằng /noitu add và từ đã tra được trên mạng cũng tính, giống nối từ.
    return built || this.store.extraWords(guildId, lang).some((w) => plain(w) === word);
  }

  /**
   * Từ lạ thì tra mạng trước khi chấm; tra được thì từ đó được lưu lại và lượt đoán sẽ nhận.
   * Tiếng Việt phải gõ đủ dấu và khoảng trắng mới tra được. Trả về false nếu chưa kết luận được.
   */
  async #lookUp(guildId, lang, text, length) {
    const word = parse(lang, text);
    if (!word || plain(word).length !== length || this.#isWord(guildId, lang, plain(word))) return true;
    let timer;
    const late = new Promise((r) => { timer = setTimeout(r, LOOKUP_MS, null); });
    const found = await Promise.race([this.dict.check(guildId, lang, word).catch(() => null), late]);
    clearTimeout(timer);
    return found !== null;
  }

  /** { game, coins?, streak? } nếu nhận lượt đoán, hoặc { game, error }. */
  guess(guildId, userId, lang, text) {
    const game = this.today(guildId, userId, lang);
    const word = plain(text);
    const { length } = plain(game.answer);
    if (game.over) return { game, error: 'over' };
    if (word.length !== length) return { game, error: 'length' };
    if (game.guesses.includes(word)) return { game, error: 'again' };
    if (!this.#isWord(guildId, game.lang, word)) return { game, error: 'unknown' };
    return this.progress.tx(() => {
      this.store.db.prepare('INSERT OR REPLACE INTO wordle VALUES (?, ?, ?, ?, ?, ?)')
        .run(guildId, userId, game.day, game.lang, game.answer, [...game.guesses, word].join(' '));
      // Không đọc lại theo ngày hiện tại: đoán đúng sát 0 giờ vẫn phải được thưởng.
      const guesses = [...game.guesses, word];
      const won = word === plain(game.answer);
      const next = { ...game, guesses, won, over: won || guesses.length >= TRIES };
      return next.over ? { game: next, ...this.#finish(guildId, userId, next) } : { game: next };
    });
  }

  #finish(g, u, game) {
    const today = Date.parse(game.day) / DAY;
    if (!game.won) {
      this.progress.setStat(g, u, 'wd:chuoi', 0);
      return { coins: 0, streak: 0 };
    }
    const streak = this.progress.stat(g, u, 'wd:ngay') === today - 1 ? this.progress.stat(g, u, 'wd:chuoi') + 1 : 1;
    this.progress.setStat(g, u, 'wd:chuoi', streak);
    this.progress.setStat(g, u, 'wd:ngay', today);
    const coins = WORDLE_COINS[game.guesses.length - 1] + WORDLE_STREAK_COINS * Math.min(streak - 1, 10);
    this.store.addCoins(g, u, coins);
    return { coins, streak };
  }

  #meaningButton(lang, answer, t) {
    return new ButtonBuilder().setCustomId(`${MEANING_PREFIX}${lang}:${answer}`).setEmoji('❓').setLabel(t('Xem nghĩa')).setStyle(ButtonStyle.Secondary);
  }
  #playButton(t) { return new ButtonBuilder().setCustomId(`${WORDLE_PREFIX}play`).setLabel(t('Chơi')).setStyle(ButtonStyle.Success); }

  /** Tin mời chơi trong kênh, không lộ gì về đáp án. */
  invite(t) {
    return card(ACCENT.won, [`## ${t('🟩 Từ của ngày')}\n${t`Mỗi ngày một từ, đoán tối đa ${TRIES} lần. Chỉ bạn thấy bảng đoán của mình, đoán đúng được tới **${t.coins(WORDLE_COINS[0])}** ${COIN}.`}`], this.#playButton(t));
  }

  /**
   * Các hàng đã đoán, hàng trống cho lượt còn lại và bàn phím tô màu.
   * Có emoji riêng thì chữ nằm ngay trong ô màu, chưa tải được thì chữ một hàng, màu một hàng.
   */
  #grid(guesses, answer, tries, over, t) {
    const pics = this.tiles();
    const by = (g) => (g.user ? `  <@${g.user}>` : '');
    if (!pics) {
      const rows = guesses.flatMap((g) => [tiles(g.word) + by(g), paint(g.word, answer).join(' ')]);
      if (over) return rows;
      const missing = missingOf(guesses.map((g) => g.word), answer);
      return [...rows, Array(answer.length).fill('⬜').join(' '), ...(missing ? ['', t`Chữ không có: ${missing}`] : [])];
    }
    const state = { [HIT]: 'g', [NEAR]: 'y', [MISS]: 'x' };
    const keys = {};
    const rows = guesses.map((g) => {
      const colors = paint(g.word, answer).map((c) => state[c]);
      // Phím giữ màu tốt nhất từng có: xanh hơn vàng, vàng hơn xám.
      colors.forEach((s, i) => { const c = g.word[i]; if (!keys[c] || 'xyg'.indexOf(s) > 'xyg'.indexOf(keys[c])) keys[c] = s; });
      return colors.map((s, i) => pics[s + g.word[i]]).join('') + by(g);
    });
    if (over) return rows;
    for (let i = guesses.length; i < tries; i++) rows.push(pics.empty.repeat(answer.length));
    return [...rows, '', ...KEYBOARD.map((line, i) => '\u2002'.repeat(i * 2) + [...line].map((c) => pics[(keys[c] ?? 'k') + c]).join(''))];
  }

  #head(title, lang, length, t) {
    return `## ${title}\n${lang === 'vi' ? t`Từ tiếng Việt có 2 tiếng, viết liền không dấu là **${length} chữ cái**.` : t`Từ tiếng Anh có **${length} chữ cái**.`}`;
  }
  #legend(t) { return `-# ${HIT} ${t('đúng chỗ')} · ${NEAR} ${t('có nhưng sai chỗ')} · ${MISS} ${t('không có')}`; }

  /** Bảng đoán riêng của một người. */
  view(guildId, userId, t, note = '', game = this.today(guildId, userId, t.lang)) {
    const answer = plain(game.answer);
    const status = game.over
      ? `### ${game.won ? t`🎉 Đúng rồi! Từ hôm nay là **${game.answer}**.` : t`Hết lượt. Từ hôm nay là **${game.answer}**.`}\n${t('Từ mới có lúc 0 giờ (giờ Việt Nam).')}`
      : `${t`Còn **${TRIES - game.guesses.length}** lượt.`}\n${this.#legend(t)}`;
    return card(!game.over ? ACCENT.play : game.won ? ACCENT.won : ACCENT.lost, [
      this.#head(t('🟩 Từ của ngày'), game.lang, answer.length, t),
      this.#grid(game.guesses.map((word) => ({ word })), answer, TRIES, game.over, t).join('\n'),
      [game.over ? '' : note, status, game.over ? note : ''].filter(Boolean).join('\n'),
    ], game.over ? this.#meaningButton(game.lang, game.answer, t) : new ButtonBuilder().setCustomId(`${WORDLE_PREFIX}guess:${game.day}`).setLabel(t('Đoán')).setStyle(ButtonStyle.Success));
  }

  /** Kết quả đăng ra kênh: chỉ có ô màu, người chưa chơi đọc vẫn không biết đáp án. */
  share(userId, { game, coins, streak }, t) {
    const answer = plain(game.answer);
    const score = `${game.won ? game.guesses.length : 'X'}/${TRIES}`;
    const [, month, day] = game.day.split('-');
    return {
      content: [
        t`🟩 **Từ của ngày ${`${day}/${month}`}** · <@${userId}> **${score}**${streak > 1 ? t` · chuỗi ${streak} ngày` : ''}${coins ? ` · +${t.coins(coins)} ${COIN}` : ''}`,
        ...game.guesses.map((w) => paint(w, answer).join('')),
      ].join('\n'),
      components: [new ActionRowBuilder().addComponents(this.#playButton(t))],
      allowedMentions: { parse: [] },
    };
  }

  // --- Bảng chung của kênh
  room(channelId) {
    const found = this.store.db.prepare('SELECT * FROM wordle_rooms WHERE channel_id = ?').get(channelId);
    return found ? { ...found, guesses: JSON.parse(found.guesses) } : null;
  }

  /** Ván đang chơi của kênh, chưa có thì mở ván mới. Không chọn `lang` thì theo ngôn ngữ của server. */
  openRoom(channelId, guildId, owner, lang = speak(this.store, guildId).lang, length = null) {
    const open = this.room(channelId);
    if (open) return open;
    // Bảng chung ai cũng thấy, nên tránh trùng từ của ngày kẻo lộ đáp án.
    const daily = this.answerOf(guildId, lang);
    const all = lang === 'en' ? [...this.answers.en, ...(this.answers.long ?? [])] : this.answers[lang];
    let list = all.filter((w) => w !== daily);
    if (lang === 'en') {
      // Chọn số chữ cái trước rồi mới chọn từ, để độ dài nào cũng ra đều dù danh sách dài ngắn khác nhau.
      const lengths = EN_LENGTHS.filter((n) => list.some((w) => w.length === n));
      const n = length ?? lengths[Math.floor(this.random() * lengths.length)];
      list = list.filter((w) => w.length === n);
    }
    if (!list.length) list = all;
    this.store.db.prepare('INSERT INTO wordle_rooms VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(channelId, randomUUID().slice(0, 8), guildId, owner, lang, list[Math.floor(this.random() * list.length)], '[]');
    return this.room(channelId);
  }

  closeRoom(channelId) { this.store.db.prepare('DELETE FROM wordle_rooms WHERE channel_id = ?').run(channelId); }

  /** { room, won, over, paid } nếu nhận lượt đoán, hoặc { room, error }. `paid` là [người chơi, xu]. */
  guessRoom(channelId, id, userId, text) {
    const room = this.room(channelId);
    if (room?.id !== id) return { room, error: 'closed' };
    const answer = plain(room.answer);
    const word = plain(text);
    const last = room.guesses.at(-1);
    if (word.length !== answer.length) return { room, error: 'length' };
    if (room.guesses.some((g) => g.word === word)) return { room, error: 'again' };
    if (!this.#isWord(room.guild_id, room.lang, word)) return { room, error: 'unknown' };
    if (last?.user === userId && this.now() < last.at + ROOM_WAIT_MS) return { room, error: 'wait', until: last.at + ROOM_WAIT_MS };
    room.guesses.push({ user: userId, word, at: this.now() });
    const won = word === answer;
    const over = won || room.guesses.length >= roomTries(room.lang, answer.length);
    return this.progress.tx(() => {
      if (!over) {
        this.store.db.prepare('UPDATE wordle_rooms SET guesses = ? WHERE channel_id = ?').run(JSON.stringify(room.guesses), channelId);
        return { room, won, over, paid: [] };
      }
      this.closeRoom(channelId);
      const players = won ? [userId, ...new Set(room.guesses.map((g) => g.user).filter((u) => u !== userId))] : [];
      const paid = players.map((u, i) => {
        const coins = this.progress.bump(room.guild_id, u, 'doantu', this.now()) > ROOM_DAILY ? 0 : i === 0 ? ROOM_WIN_COINS : ROOM_HELP_COINS;
        if (coins) this.store.addCoins(room.guild_id, u, coins);
        return [u, coins];
      });
      return { room, won, over, paid };
    });
  }

  /** Bảng chung, cả kênh cùng thấy. */
  roomView(room, t, { won = false, over = false, paid = [] } = {}) {
    const answer = plain(room.answer);
    // Ván mở từ trước khi giảm số lượt có thể đã đoán quá mức mới: cho thêm đúng một lượt.
    const tries = Math.max(roomTries(room.lang, answer.length), room.guesses.length + (over ? 0 : 1));
    const gains = paid.filter(([, coins]) => coins).map(([u, coins]) => `<@${u}> +${t.coins(coins)}`);
    const status = over
      ? [`### ${won ? t`🎉 <@${paid[0][0]}> đoán ra rồi! Đáp án là **${room.answer}**.` : t`Hết lượt. Đáp án là **${room.answer}**.`}`, gains.length && `💰 ${gains.join(', ')} ${COIN}`].filter(Boolean)
      : [t`Ai cũng đoán được. Cả kênh còn **${tries - room.guesses.length}** lượt.`, this.#legend(t)];
    return card(!over ? ACCENT.play : won ? ACCENT.won : ACCENT.lost, [
      this.#head(t('🟩 Cả kênh đoán từ'), room.lang, answer.length, t),
      this.#grid(room.guesses, answer, tries, over, t).join('\n'),
      status.join('\n'),
    ], over
      ? [new ButtonBuilder().setCustomId(`${WORDLE_PREFIX}new:${room.lang}`).setLabel(t('Ván mới')).setStyle(ButtonStyle.Primary), this.#meaningButton(room.lang, room.answer, t)]
      : new ButtonBuilder().setCustomId(`${WORDLE_PREFIX}room:${room.id}`).setLabel(t('Đoán')).setStyle(ButtonStyle.Success));
  }

  #refusal({ error, until }, text, length, t) {
    const typed = `\`${text.replaceAll('`', '').slice(0, 40)}\``;
    return {
      closed: () => t('Ván này đã xong. Gõ `hbwordle` để mở ván mới.'),
      wait: () => t`Nhường người khác một lượt nhé, bạn đoán tiếp được <t:${Math.ceil(until / 1000)}:R>.`,
      length: () => t`⚠️ ${typed} không đủ hoặc thừa chữ, cần đúng ${length} chữ cái.`,
      again: () => t`⚠️ ${typed} đã được đoán rồi.`,
      unknown: () => t`⚠️ ${typed} không có trong từ điển. Lượt này không tính.`,
      unsure: () => t`⚠️ Chưa tra được ${typed} vì mạng chậm, bạn đoán lại sau vài giây nhé. Lượt này không tính.`,
    }[error]?.();
  }

  async #handleRoom(interaction, action, id, t) {
    const { guildId, channelId, user } = interaction;
    const all = speak(this.store, guildId); // bảng chung theo ngôn ngữ của server
    if (action === 'new') return interaction.reply(this.roomView(this.openRoom(channelId, guildId, user.id, id), all));
    const whisper = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    if (action === 'room') {
      const room = this.room(channelId);
      if (room?.id !== id) return whisper(this.#refusal({ error: 'closed' }, '', 0, t));
      return interaction.showModal(this.#modal(`rword:${id}`, plain(room.answer).length, t('🟩 Cả kênh đoán từ'), t));
    }
    const text = interaction.fields.getTextInputValue('word');
    const before = this.room(channelId);
    const sure = before?.id !== id || await this.#lookUp(guildId, before.lang, text, plain(before.answer).length);
    const r = this.guessRoom(channelId, id, user.id, text);
    if (r.error === 'unknown' && !sure) r.error = 'unsure';
    if (r.error) return whisper(this.#refusal(r, text, r.room ? plain(r.room.answer).length : 0, t));
    return renew(interaction, this.roomView(r.room, all, r));
  }

  #modal(action, length, title, t) {
    return new ModalBuilder().setCustomId(WORDLE_PREFIX + action).setTitle(title)
      .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('word').setStyle(TextInputStyle.Short)
        .setLabel(t`Từ có ${length} chữ cái, có dấu hay không đều được`).setRequired(true).setMaxLength(40)));
  }

  /** Lệnh /wordle, các nút và ô nhập từ của cả hai cách chơi. */
  async handle(interaction) {
    const { guildId, user } = interaction;
    const t = speak(this.store, guildId, user.id);
    const [action, day] = interaction.isChatInputCommand() ? ['play'] : interaction.customId.slice(WORDLE_PREFIX.length).split(':');
    if (['new', 'room', 'rword'].includes(action)) return this.#handleRoom(interaction, action, day, t);
    if (action === 'play') return interaction.reply({ ...this.view(guildId, user.id, t), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    const mine = (view) => renew(interaction, view, MessageFlags.Ephemeral);
    const game = this.today(guildId, user.id, t.lang);
    if (day !== game.day) return mine(this.view(guildId, user.id, t, t('Đã sang ngày mới, đây là từ mới.')));
    if (action === 'guess') {
      return game.over ? mine(this.view(guildId, user.id, t)) : interaction.showModal(this.#modal(`word:${day}`, plain(game.answer).length, t('🟩 Từ của ngày'), t));
    }
    const text = interaction.fields.getTextInputValue('word');
    const sure = game.over || await this.#lookUp(guildId, game.lang, text, plain(game.answer).length);
    if (this.today(guildId, user.id, t.lang).day !== day) return mine(this.view(guildId, user.id, t, t('Đã sang ngày mới, đây là từ mới.'))); // sang ngày trong lúc tra
    const r = this.guess(guildId, user.id, t.lang, text);
    if (r.error === 'unknown' && !sure) r.error = 'unsure';
    const note = this.#refusal(r, text, plain(r.game.answer).length, t);
    const paid = r.coins ? t`+${t.coins(r.coins)} ${COIN}${r.streak > 1 ? t`, chuỗi ${r.streak} ngày` : ''}.` : '';
    await mine(this.view(guildId, user.id, t, note ?? paid, r.game));
    if (r.error || !r.game.over) return;
    // Tin khoe là cho cả kênh nên theo ngôn ngữ của server. Không gửi được cũng không sao, xu đã cộng rồi.
    await interaction.followUp(this.share(user.id, r, speak(this.store, guildId))).catch((e) => console.error('Không đăng được kết quả đoán từ:', e.message));
  }
}
