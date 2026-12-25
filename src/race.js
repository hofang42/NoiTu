import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { BauCua } from './baucua.js';
import { BET_MAX, BET_MIN, COIN } from './economy.js';
import { VI } from './lang.js';

/**
 * `chance` là phần trăm về nhất (tổng 100), `odds` là số lần tiền cược nhận về, tính cả gốc.
 * chance × odds luôn dưới 100, nên cược con nào về lâu dài cũng lỗ khoảng 6 đến 7,5%.
 */
export const DUCKS = [
  { id: 'bau', icon: '🦆', chance: 30, odds: 3.1, name: (t) => t('Vịt Bầu') },
  { id: 'cut', icon: '🐧', chance: 24, odds: 3.9, name: (t) => t('Cánh Cụt') },
  { id: 'nga', icon: '🦢', chance: 18, odds: 5.2, name: (t) => t('Thiên Nga') },
  { id: 'con', icon: '🐣', chance: 13, odds: 7.2, name: (t) => t('Vịt Con') },
  { id: 'caosu', icon: '🐤', chance: 10, odds: 9.4, name: (t) => t('Vịt Cao Su') },
  { id: 'quay', icon: '🍗', chance: 5, odds: 18.5, name: (t) => t('Vịt Quay') },
];
const duckOf = (id) => DUCKS.find((d) => d.id === id);
const times = (duck, t) => `×${duck.odds.toLocaleString(t.locale)}`;
/** Số ô nước từ vạch xuất phát tới đích, và số chặng được chiếu. */
const LANE = 8;
const LEGS = 4;
/** Chặng cuối chỉ có một con chạm đích (còn 0 ô). */
const winnerOf = (legs) => DUCKS[legs.at(-1).indexOf(0)];

export const RACE = {
  button: 'rc:',
  modal: 'rcbet:',
  name: (id, t) => duckOf(id)?.name(t) ?? '',
  closed: (t) => t('Cuộc đua này đã kết thúc. Gõ `hbrace` để mở cuộc mới.'),
  busy: (t) => t('Kênh này đang có cuộc đua vịt. Bấm nút trên bảng để cược.'),
};

/** Đua vịt: cách mở ván và đặt cược giống bầu cua. Mỗi "viên" là một chặng: số ô còn lại tới đích của từng con. */
export class Race extends BauCua {
  kind = 'race';

  throwAll() {
    let n = this.roll(100);
    const winner = DUCKS.find((d) => (n -= d.chance) < 0);
    const ends = DUCKS.map((d) => (d === winner ? 0 : 1 + this.roll(4)));
    let at = DUCKS.map(() => LANE);
    return Array.from({ length: LEGS }, (_, i) => {
      if (i === LEGS - 1) return ends;
      // Bơi nhanh chậm thất thường, nhưng không lùi và chưa ai chạm đích trước chặng cuối.
      at = at.map((from, d) => Math.min(from, Math.max(ends[d], 1, Math.round(LANE - (LANE - ends[d]) * (i + 1) / LEGS) + this.roll(3) - 1)));
      return at;
    });
  }
  isPick(id) { return !!duckOf(id); }
  prize({ animal, amount }, legs) {
    const duck = winnerOf(legs);
    return duck.id === animal ? Math.floor(amount * Math.round(duck.odds * 10) / 10) : 0;
  }
  pickName(id, t) { return `${duckOf(id).icon} ${duckOf(id).name(t)}`; }
  progress(shown, t) { return shown ? t`🌊 Chặng ${shown}/${LEGS}, ai sẽ bứt lên?` : t('🏁 Vào vạch xuất phát...'); }
  headline(legs, t) {
    const duck = winnerOf(legs);
    return t`🏆 ${duck.icon} **${duck.name(t)}** về nhất, trả **${times(duck, t)}**!\n\n`;
  }
  /** Đích ở bên trái vì hình con vịt quay mặt về bên đó. */
  picture(legs, shown, t) {
    const at = shown ? legs[shown - 1] : DUCKS.map(() => LANE);
    return DUCKS.map((d, i) => `🏁${'🟦'.repeat(at[i])}${d.icon}${'🟦'.repeat(LANE - at[i])} ${d.name(t)}`).join('\n');
  }

  board(endsAt, closed = false, t = VI) {
    const embed = new EmbedBuilder()
      .setColor(closed ? 0x4f545c : 0x1abc9c)
      .setTitle(t('🦆 Đua vịt'))
      .setDescription(closed
        ? t('Hết giờ cược. Gõ `hbrace` để mở cuộc mới.')
        : [
          t`Chọn con bạn tin sẽ về nhất rồi nhập số xu (${t.coins(BET_MIN)} đến ${t.coins(BET_MAX)} ${COIN}). Cược được nhiều con.`,
          t('Con càng ít khi thắng trả càng nhiều. Số trên nút là số lần tiền cược nhận về, đã tính cả gốc.'),
          t`⏳ Xuất phát <t:${Math.ceil(endsAt / 1000)}:R>.`,
        ].join('\n'));
    const button = (d) => new ButtonBuilder().setCustomId(RACE.button + d.id).setLabel(`${d.name(t)} ${times(d, t)}`)
      .setEmoji({ name: d.icon }).setStyle(ButtonStyle.Primary).setDisabled(closed);
    const rows = [DUCKS.slice(0, 3), DUCKS.slice(3)].map((r) => new ActionRowBuilder().addComponents(r.map(button)));
    return { embeds: [embed], components: rows, allowedMentions: { parse: [] } };
  }
}
