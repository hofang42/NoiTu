import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { COIN, vnDay } from './economy.js';
import { speak } from './lang.js';

export const WORDLE_PREFIX = 'wd:';
export const TRIES = 6;
/** Thưởng theo số lần đoán: đúng ngay lần đầu được nhiều nhất. */
export const WORDLE_COINS = [3_000, 2_000, 1_500, 1_200, 1_000, 800];
/** Mỗi ngày thắng liên tiếp cộng thêm chừng này, tối đa 10 ngày. */
export const WORDLE_STREAK_COINS = 100;
/** Bảng chung của cả kênh: người đoán ra và những người đã góp lượt đều có thưởng. */
export const ROOM_TRIES = 8;
export const ROOM_WIN_COINS = 400;
export const ROOM_HELP_COINS = 100;
/** Mỗi ngày chỉ trả xu cho chừng này ván chung, để không ai cày xu. */
export const ROOM_DAILY = 10;
/** Một người muốn đoán hai lượt liền thì phải chờ, để người khác kịp đoán. */
export const ROOM_WAIT_MS = 15_000;
const DAY = 24 * 3600_000;
const HIT = '🟩';
const NEAR = '🟨';
const MISS = '⬛';

/** Chỉ còn chữ cái a-z: bỏ dấu, bỏ khoảng trắng ("Học sinh" thành "hocsinh"). */
export const plain = (text) => text.toLowerCase().replaceAll('đ', 'd').normalize('NFD').replace(/[^a-z]/g, '');
const readList = (lang) => readFileSync(new URL(`../data/wordle-${lang}.txt`, import.meta.url), 'utf8')
  .split(lang === 'vi' ? /\r?\n/ : /\s+/).filter(Boolean);
export const loadAnswers = () => ({ vi: readList('vi'), en: readList('en') });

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

const row = (button) => [new ActionRowBuilder().addComponents(button)];
const missingOf = (words, answer) => [...new Set(words.join(''))].filter((c) => !answer.includes(c)).sort().join(' ').toUpperCase();

/**
 * Đoán từ kiểu Wordle, có hai cách chơi: bảng chung cả kênh cùng đoán, và từ của ngày mỗi người một bảng.
 * Từ của ngày: Mỗi server một từ mỗi ngày, ai cũng đoán cùng từ đó.
 * Bảng đoán chỉ người chơi thấy, xong thì đăng ô màu (không có chữ) ra kênh để khoe.
 */
export class Wordle {
  #guessable;

  constructor({ store, progress, dict, now = Date.now, random = Math.random, answers = loadAnswers() }) {
    Object.assign(this, { store, progress, dict, now, random, answers });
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

  #isWord(lang, word) {
    if (lang === 'en') return this.dict.has('en', word) || this.answers.en.includes(word);
    this.#guessable ??= new Set([...this.dict.langs.vi.keys, ...this.answers.vi].map(plain));
    return this.#guessable.has(word);
  }

  /** { game, coins?, streak? } nếu nhận lượt đoán, hoặc { game, error }. */
  guess(guildId, userId, lang, text) {
    const game = this.today(guildId, userId, lang);
    const word = plain(text);
    const { length } = plain(game.answer);
    if (game.over) return { game, error: 'over' };
    if (word.length !== length) return { game, error: 'length' };
    if (game.guesses.includes(word)) return { game, error: 'again' };
    if (!this.#isWord(game.lang, word)) return { game, error: 'unknown' };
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

  /** Tin mời chơi trong kênh, không lộ gì về đáp án. */
  invite(t) {
    return {
      embeds: [new EmbedBuilder().setColor(0x538d4e).setTitle(t('🟩 Từ của ngày'))
        .setDescription(t`Mỗi ngày một từ, đoán tối đa ${TRIES} lần. Chỉ bạn thấy bảng đoán của mình, đoán đúng được tới **${t.coins(WORDLE_COINS[0])}** ${COIN}.`)],
      components: [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${WORDLE_PREFIX}play`).setLabel(t('Chơi')).setStyle(ButtonStyle.Success))],
      allowedMentions: { parse: [] },
    };
  }

  #rules(lang, length, t) {
    return [
      lang === 'vi' ? t`Từ tiếng Việt có 2 tiếng, viết liền không dấu là **${length} chữ cái**.` : t`Từ tiếng Anh có **${length} chữ cái**.`,
      `${HIT} ${t('đúng chỗ')} · ${NEAR} ${t('có nhưng sai chỗ')} · ${MISS} ${t('không có')}`,
    ];
  }

  /** Bảng đoán riêng của một người. */
  view(guildId, userId, t, note = '', game = this.today(guildId, userId, t.lang)) {
    const answer = plain(game.answer);
    const rows = game.guesses.map((w) => `${tiles(w)}\n${paint(w, answer).join(' ')}`);
    const missing = missingOf(game.guesses, answer);
    const left = TRIES - game.guesses.length;
    const lines = [...this.#rules(game.lang, answer.length, t), '', ...rows];
    if (!game.over) lines.push(Array(answer.length).fill('⬜').join(' '), '', t`Còn **${left}** lượt.`);
    if (missing.length && !game.over) lines.push(t`Chữ không có: ${missing}`);
    if (game.over) {
      lines.push('', game.won ? t`🎉 Đúng rồi! Từ hôm nay là **${game.answer}**.` : t`Hết lượt. Từ hôm nay là **${game.answer}**.`, t('Từ mới có lúc 0 giờ (giờ Việt Nam).'));
    }
    if (note) lines.push('', note);
    return {
      embeds: [new EmbedBuilder().setColor(game.won ? 0x538d4e : 0xb59f3b).setTitle(t('🟩 Từ của ngày')).setDescription(lines.join('\n'))],
      components: game.over ? [] : [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${WORDLE_PREFIX}guess:${game.day}`).setLabel(t('Đoán')).setStyle(ButtonStyle.Success))],
    };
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
      components: this.invite(t).components,
      allowedMentions: { parse: [] },
    };
  }

  // --- Bảng chung của kênh
  room(channelId) {
    const found = this.store.db.prepare('SELECT * FROM wordle_rooms WHERE channel_id = ?').get(channelId);
    return found ? { ...found, guesses: JSON.parse(found.guesses) } : null;
  }

  /** Ván đang chơi của kênh, chưa có thì mở ván mới. */
  openRoom(channelId, guildId, owner) {
    const open = this.room(channelId);
    if (open) return open;
    const lang = speak(this.store, guildId).lang;
    // Bảng chung ai cũng thấy, nên tránh trùng từ của ngày kẻo lộ đáp án.
    const daily = this.answerOf(guildId, lang);
    const others = this.answers[lang].filter((w) => w !== daily);
    const list = others.length ? others : this.answers[lang];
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
    if (!this.#isWord(room.lang, word)) return { room, error: 'unknown' };
    if (last?.user === userId && this.now() < last.at + ROOM_WAIT_MS) return { room, error: 'wait', until: last.at + ROOM_WAIT_MS };
    room.guesses.push({ user: userId, word, at: this.now() });
    const won = word === answer;
    const over = won || room.guesses.length >= ROOM_TRIES;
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
    const missing = missingOf(room.guesses.map((g) => g.word), answer);
    const lines = [...this.#rules(room.lang, answer.length, t), ''];
    for (const g of room.guesses) lines.push(`${tiles(g.word)}  <@${g.user}>`, paint(g.word, answer).join(' '));
    if (over) {
      lines.push('', won ? t`🎉 <@${paid[0][0]}> đoán ra rồi! Đáp án là **${room.answer}**.` : t`Hết lượt. Đáp án là **${room.answer}**.`);
      const gains = paid.filter(([, coins]) => coins).map(([u, coins]) => `<@${u}> +${t.coins(coins)}`);
      if (gains.length) lines.push(`💰 ${gains.join(', ')} ${COIN}`);
    } else {
      lines.push(Array(answer.length).fill('⬜').join(' '), '', t`Ai cũng đoán được. Cả kênh còn **${ROOM_TRIES - room.guesses.length}** lượt.`);
      if (missing) lines.push(t`Chữ không có: ${missing}`);
    }
    return {
      embeds: [new EmbedBuilder().setColor(won ? 0x538d4e : 0xb59f3b).setTitle(t('🟩 Cả kênh đoán từ')).setDescription(lines.join('\n'))],
      components: row(over
        ? new ButtonBuilder().setCustomId(`${WORDLE_PREFIX}new`).setLabel(t('Ván mới')).setStyle(ButtonStyle.Primary)
        : new ButtonBuilder().setCustomId(`${WORDLE_PREFIX}room:${room.id}`).setLabel(t('Đoán')).setStyle(ButtonStyle.Success)),
      allowedMentions: { parse: [] },
    };
  }

  #refusal({ error, until }, text, length, t) {
    const typed = `\`${text.replaceAll('`', '').slice(0, 40)}\``;
    return {
      closed: () => t('Ván này đã xong. Gõ `hbwordle` để mở ván mới.'),
      wait: () => t`Nhường người khác một lượt nhé, bạn đoán tiếp được <t:${Math.ceil(until / 1000)}:R>.`,
      length: () => t`⚠️ ${typed} không đủ hoặc thừa chữ, cần đúng ${length} chữ cái.`,
      again: () => t`⚠️ ${typed} đã được đoán rồi.`,
      unknown: () => t`⚠️ ${typed} không có trong từ điển. Lượt này không tính.`,
    }[error]?.();
  }

  async #handleRoom(interaction, action, id, t) {
    const { guildId, channelId, user } = interaction;
    const all = speak(this.store, guildId); // bảng chung theo ngôn ngữ của server
    if (action === 'new') return interaction.reply(this.roomView(this.openRoom(channelId, guildId, user.id), all));
    const whisper = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });
    if (action === 'room') {
      const room = this.room(channelId);
      if (room?.id !== id) return whisper(this.#refusal({ error: 'closed' }, '', 0, t));
      return interaction.showModal(this.#modal(`rword:${id}`, plain(room.answer).length, t('🟩 Cả kênh đoán từ'), t));
    }
    const text = interaction.fields.getTextInputValue('word');
    const r = this.guessRoom(channelId, id, user.id, text);
    if (r.error) return whisper(this.#refusal(r, text, r.room ? plain(r.room.answer).length : 0, t));
    return interaction.update(this.roomView(r.room, all, r));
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
    if (action === 'play') return interaction.reply({ ...this.view(guildId, user.id, t), flags: MessageFlags.Ephemeral });
    const game = this.today(guildId, user.id, t.lang);
    if (day !== game.day) return interaction.update(this.view(guildId, user.id, t, t('Đã sang ngày mới, đây là từ mới.')));
    if (action === 'guess') {
      return game.over ? interaction.update(this.view(guildId, user.id, t)) : interaction.showModal(this.#modal(`word:${day}`, plain(game.answer).length, t('🟩 Từ của ngày'), t));
    }
    const text = interaction.fields.getTextInputValue('word');
    const r = this.guess(guildId, user.id, t.lang, text);
    const note = this.#refusal(r, text, plain(r.game.answer).length, t);
    const paid = r.coins ? t`+${t.coins(r.coins)} ${COIN}${r.streak > 1 ? t`, chuỗi ${r.streak} ngày` : ''}.` : '';
    await interaction.update(this.view(guildId, user.id, t, note ?? paid, r.game));
    if (r.error || !r.game.over) return;
    // Tin khoe là cho cả kênh nên theo ngôn ngữ của server. Không gửi được cũng không sao, xu đã cộng rồi.
    await interaction.followUp(this.share(user.id, r, speak(this.store, guildId))).catch((e) => console.error('Không đăng được kết quả đoán từ:', e.message));
  }
}
