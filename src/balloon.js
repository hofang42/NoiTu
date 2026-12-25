import { randomInt } from 'node:crypto';
import { ButtonBuilder, ButtonStyle, MessageFlags } from 'discord.js';
import { card } from './card.js';
import { COIN } from './economy.js';
import { speak } from './lang.js';
import { LiveBoard } from './live.js';

export const BALLOON_PREFIX = 'bb:';
export const BALLOON_STAKE = 500;
export const BALLOON_MIN = 100;
export const BALLOON_MAX = 5_000;
/** Tổng tiền góp mỗi người mỗi ngày. Cố tình thua để chuyển xu cho người khác cũng chỉ được chừng này. */
export const BALLOON_DAILY = 40_000;
export const BALLOON_PLAYERS = 10;
export const LOBBY_MS = 30_000;
export const TURN_MS = 12_000;
/** Phần tiền của người làm nổ được chia cho người khác, còn lại bot giữ. */
const SHARE = 0.95;
/** Bóng nổ ở một hơi bất kỳ từ SAFE + 1 đến SAFE + PER_PLAYER × số người. Lượt đầu tiên không bao giờ nổ. */
const SAFE = 4;
const PER_PLAYER = 5;
const SOFT = 1;
const HARD = 3;
const COLORS = { lobby: 0x3498db, play: 0xe84393, over: 0x4f545c };
const POT = 'balloon';
const DAY_KEY = 'bongbong';

/** Thổi bóng bay chuyền tay: ai làm nổ thì mất tiền góp, người khác chia nhau theo số hơi đã thổi. */
export class Balloon {
  #games = new Map();
  #serial = 0;

  constructor({ store, progress, pot, post, edit, roll = randomInt, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    Object.assign(this, { store, progress, pot, post, edit, roll, now, setTimer, clearTimer });
  }

  /** Mở phòng, người mở góp tiền luôn. Trả về câu báo lỗi, hoặc null nếu đã mở. */
  async open(channelId, guildId, host, stake, t) {
    if (this.#games.has(channelId)) return t('Kênh này đang có ván thổi bóng bay.');
    const game = {
      id: `${this.now().toString(36)}${++this.#serial}`, channelId, guildId, host, stake,
      players: [], puffs: new Map(), turn: -1, total: 0, endsAt: this.now() + LOBBY_MS,
    };
    const problem = this.#join(game, host, t);
    if (problem) return problem;
    this.#games.set(channelId, game);
    game.board = new LiveBoard({ post: this.post, edit: this.edit, channelId, render: () => game.result ?? (game.turn < 0 ? this.#lobby(game) : this.#board(game)) });
    try {
      await game.board.open();
    } catch (e) {
      this.#cancel(game);
      throw e;
    }
    // Trong lúc gửi bảng có thể chủ phòng đã kịp bấm bắt đầu.
    if (this.#live(game) && game.turn < 0) this.#later(game, () => { this.#begin(game); return game.board.draw(); }, game.endsAt - this.now());
    return null;
  }

  #live(game) { return this.#games.get(game.channelId) === game; }
  #drop(game) {
    this.clearTimer(game.timer);
    if (this.#live(game)) this.#games.delete(game.channelId);
  }
  #cancel(game) {
    if (!this.#live(game)) return;
    this.#drop(game);
    this.pot.refund(POT, game.channelId);
  }
  #later(game, fn, ms) {
    this.clearTimer(game.timer);
    game.timer = this.setTimer(() => Promise.resolve().then(fn).catch((e) => {
      console.error('Lỗi thổi bóng bay:', e);
      this.#cancel(game);
    }), Math.max(0, ms));
  }
  /** Tiền đã góp hôm nay, gồm cả phòng đang chờ. Chỉ ghi vào database khi ván bắt đầu. */
  #staked(guildId, userId) {
    const waiting = [...this.#games.values()].filter((g) => g.turn < 0 && g.guildId === guildId && g.players.includes(userId));
    return this.progress.today(guildId, userId, DAY_KEY, this.now()) + waiting.reduce((n, g) => n + g.stake, 0);
  }

  #join(game, userId, t) {
    if (game.players.includes(userId)) return t('Bạn đã ở trong phòng rồi.');
    if (game.players.length >= BALLOON_PLAYERS) return t('Phòng đã đầy.');
    const left = BALLOON_DAILY - this.#staked(game.guildId, userId);
    if (game.stake > left) return t`Mỗi ngày góp tối đa ${t.coins(BALLOON_DAILY)} ${COIN} cho thổi bóng bay, hôm nay bạn còn góp được ${t.coins(left)} ${COIN}.`;
    if (!this.pot.take(POT, game.channelId, game.guildId, userId, game.stake)) return t`Cần góp ${t.coins(game.stake)} ${COIN}, bạn chỉ còn ${t.coins(this.store.coins(game.guildId, userId))} ${COIN}.`;
    game.players.push(userId);
    game.puffs.set(userId, 0);
    return null;
  }

  /** Hết giờ chờ hoặc chủ phòng bấm bắt đầu. Đổi trạng thái ngay, người gọi tự vẽ lại bảng. */
  #begin(game) {
    if (!this.#live(game) || game.turn >= 0) return;
    const t = speak(this.store, game.guildId);
    if (game.players.length < 2) {
      this.#cancel(game);
      game.result = card(COLORS.over, [t('## 🎈 Thổi bóng bay'), t`Không đủ 2 người nên đã trả lại xu. Gõ \`hbballoon ${game.stake}\` để rủ lại.`]);
      return;
    }
    for (let i = game.players.length - 1; i > 0; i--) {
      const j = this.roll(i + 1);
      [game.players[i], game.players[j]] = [game.players[j], game.players[i]];
    }
    game.most = SAFE + PER_PLAYER * game.players.length;
    game.burst = SAFE + 1 + this.roll(game.most - SAFE);
    this.progress.tx(() => { for (const u of game.players) this.progress.bump(game.guildId, u, DAY_KEY, this.now(), game.stake); });
    this.#next(game);
  }
  #next(game) {
    const turn = ++game.turn;
    game.endsAt = this.now() + TURN_MS;
    this.#later(game, () => {
      if (!this.#live(game) || game.turn !== turn) return null;
      this.#blow(game, SOFT);
      return game.board.draw();
    }, TURN_MS);
  }
  #current(game) { return game.players[game.turn % game.players.length]; }

  #blow(game, air) {
    const user = this.#current(game);
    game.total += air;
    if (game.total >= game.burst) return this.#finish(game, user);
    game.puffs.set(user, game.puffs.get(user) + air);
    game.last = { user, air };
    this.#next(game);
  }

  /** Chia tiền trong một giao dịch rồi mới dựng bảng kết quả. */
  #finish(game, loser) {
    const t = speak(this.store, game.guildId);
    const rest = game.players.filter((u) => u !== loser);
    const air = rest.reduce((n, u) => n + game.puffs.get(u), 0);
    const pool = Math.floor(game.stake * SHARE);
    const wins = rest.map((u) => ({ u, puffs: game.puffs.get(u), coins: Math.floor(pool * game.puffs.get(u) / air) }));
    this.progress.tx(() => {
      this.pot.clear(POT, game.channelId);
      for (const w of wins) this.store.addCoins(game.guildId, w.u, game.stake + w.coins);
    });
    this.#drop(game);
    game.result = card(COLORS.over, [
      t`# 💥 BÙM!\n<@${loser}> làm nổ bóng ở hơi thứ **${game.burst}** và mất **${t.coins(game.stake)}** ${COIN}.`,
      wins.sort((a, b) => b.coins - a.coins).map((w) => t`<@${w.u}> thổi ${w.puffs} hơi, lời **${t.coins(w.coins)}** ${COIN}`).join('\n'),
      t`-# Gõ \`hbballoon ${game.stake}\` để chơi ván nữa.`,
    ]);
  }

  #lobby(game) {
    const t = speak(this.store, game.guildId);
    const button = (action, label, style) => new ButtonBuilder().setCustomId(`${BALLOON_PREFIX}${action}:${game.id}`).setLabel(label).setStyle(style);
    return card(COLORS.lobby, [
      t`## 🎈 Thổi bóng bay\nMỗi người góp **${t.coins(game.stake)}** ${COIN}, rồi chuyền tay nhau thổi một quả bóng.`,
      t('Ai làm nổ thì mất tiền góp. Những người khác lấy lại tiền và chia nhau phần đó: thổi càng nhiều hơi được chia càng nhiều.'),
      t`**Người chơi (${game.players.length}/${BALLOON_PLAYERS})**: ${game.players.map((u) => `<@${u}>`).join(', ')}\n⏳ Bắt đầu <t:${Math.ceil(game.endsAt / 1000)}:R>, cần ít nhất 2 người.`,
    ], [button('join', t`Góp ${t.coins(game.stake)} xu`, ButtonStyle.Success), button('start', t('Bắt đầu luôn'), ButtonStyle.Secondary)]);
  }

  #board(game) {
    const t = speak(this.store, game.guildId);
    const now = this.#current(game);
    // Bóng to dần theo cỡ tiêu đề.
    const size = '#'.repeat(3 - Math.min(2, Math.floor(3 * game.total / game.most)));
    const blow = (air, label, style) => new ButtonBuilder().setCustomId(`${BALLOON_PREFIX}${air}:${game.id}:${game.turn}`).setLabel(label).setStyle(style);
    return card(COLORS.play, [
      t`${size} 🎈 Đã thổi ${game.total} hơi\nBóng sẽ nổ ở một hơi nào đó từ **${Math.max(SAFE, game.total) + 1}** đến **${game.most}**.`,
      game.players.map((u) => t`${u === now ? '👉' : '▫️'} <@${u}>: ${game.puffs.get(u)} hơi`).join('\n'),
      `${game.last ? t`<@${game.last.user}> vừa thổi ${game.last.air} hơi, chưa nổ!\n` : ''}${t`Tới lượt <@${now}>. Không bấm thì tự thổi 1 hơi <t:${Math.ceil(game.endsAt / 1000)}:R>.`}`,
    ], [blow(SOFT, t('Thổi nhẹ (1 hơi)'), ButtonStyle.Primary), blow(HARD, t('Thổi mạnh (3 hơi)'), ButtonStyle.Danger)]);
  }

  async handle(interaction) {
    const [action, id, turn] = interaction.customId.slice(BALLOON_PREFIX.length).split(':');
    const { user, channelId, guildId } = interaction;
    const t = speak(this.store, guildId, user.id);
    const whisper = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
    const game = this.#games.get(channelId);
    if (game?.id !== id) return whisper(t('Ván này đã kết thúc. Gõ `hbballoon` để mở ván mới.'));
    if (['join', 'start'].includes(action)) {
      if (game.turn >= 0) return whisper(t('Ván đã bắt đầu, chờ ván sau nhé.'));
      if (action === 'join') {
        const problem = this.#join(game, user.id, t);
        return problem ? whisper(problem) : game.board.answer(interaction);
      }
      if (user.id !== game.host) return whisper(t`Chỉ <@${game.host}> được bắt đầu sớm.`);
      if (game.players.length < 2) return whisper(t('Cần ít nhất 2 người.'));
      this.#begin(game);
      return game.board.answer(interaction);
    }
    if (!game.players.includes(user.id)) return whisper(t('Bạn không ở trong ván này.'));
    if (Number(turn) !== game.turn || user.id !== this.#current(game)) return whisper(t('Chưa tới lượt bạn.'));
    this.#blow(game, Number(action) === HARD ? HARD : SOFT);
    return game.board.answer(interaction);
  }
}
