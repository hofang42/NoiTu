import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { BauCua } from './baucua.js';
import { BET_MAX, BET_MIN, COIN, TOTAL_ODDS, TX_ROUND_MS } from './economy.js';
import { DICE_FALLBACK } from './emoji.js';
import { VI } from './lang.js';

const total = (dice) => dice.reduce((a, b) => a + b, 0);
/** Bốn cửa ăn 1 lần. Các cửa còn lại là tổng cụ thể, mã là chính số đó. */
const SIDES = {
  xiu: { name: (t) => t('Xỉu'), range: ' (3–10)', style: ButtonStyle.Success, wins: (n) => n <= 10 },
  tai: { name: (t) => t('Tài'), range: ' (11–18)', style: ButtonStyle.Success, wins: (n) => n >= 11 },
  chan: { name: (t) => t('Chẵn'), range: '', style: ButtonStyle.Danger, wins: (n) => n % 2 === 0 },
  le: { name: (t) => t('Lẻ'), range: '', style: ButtonStyle.Danger, wins: (n) => n % 2 === 1 },
};
const isSide = (id) => Object.hasOwn(SIDES, id);
const isTotal = (id) => Object.hasOwn(TOTAL_ODDS, id);
const nameOf = (id, t) => (isSide(id) ? SIDES[id].name(t) : isTotal(id) ? t`Số ${id}` : '');

export const TAIXIU = {
  button: 'tx:',
  modal: 'txbet:',
  name: nameOf,
  closed: (t) => t('Ván này đã kết thúc. Gõ `/taixiu` để mở ván mới.'),
  busy: (t) => t('Kênh này đang có ván tài xỉu. Bấm nút trên bảng để cược.'),
};

/** Tài xỉu: cách mở ván, đặt cược, lật và trả thưởng giống bầu cua, chỉ khác bảng và luật ăn. */
export class TaiXiu extends BauCua {
  kind = 'tx';
  roundMs = TX_ROUND_MS;

  throwOne() { return this.roll(6) + 1; }
  isPick(id) { return isSide(id) || isTotal(id); }
  prize({ animal: pick, amount }, dice) {
    const n = total(dice);
    if (isSide(pick)) return SIDES[pick].wins(n) ? amount * 2 : 0;
    return Number(pick) === n ? amount * (TOTAL_ODDS[n] + 1) : 0;
  }
  pickName(id, t) { return `${nameOf(id, t)}:`; }
  progress(shown, t) { return shown ? t`Tài xỉu: mở viên thứ ${shown}...` : t('Tài xỉu: đang lắc...'); }
  icon(face) { return this.emoji(face) ?? DICE_FALLBACK[face]; }
  headline(dice, t) {
    const n = total(dice);
    const won = Object.values(SIDES).filter((s) => s.wins(n)).map((s) => `**${s.name(t)}**`);
    return `${dice.join(' + ')} = **${n}** · ${won.join(' · ')}\n\n`;
  }

  board(endsAt, closed = false, t = VI) {
    const odds = Object.entries(TOTAL_ODDS).filter(([n]) => n <= 10)
      .map(([n, x]) => t`${n} hoặc ${21 - n}: **×${x}**`);
    const embed = new EmbedBuilder()
      .setColor(closed ? 0x4f545c : 0x3498db)
      .setTitle(t('Tài Xỉu 🔥🔥🔥'))
      .setDescription(closed
        ? t('Ván đã kết thúc. Gõ `/taixiu` để mở ván mới.')
        : [
          t`Đoán tổng 3 viên xúc xắc: bấm nút rồi nhập số xu muốn cược (${t.coins(BET_MIN)} đến ${t.coins(BET_MAX)} ${COIN}). Cược được nhiều cửa.`,
          t('**Tài** (11–18), **Xỉu** (3–10), **Chẵn**, **Lẻ**: ăn 1 lần tiền cược.'),
          t('Đúng tổng thì ăn nhiều hơn:'),
          odds.slice(0, 4).join(' · '),
          odds.slice(4).join(' · '),
          t('Thắng thì được hoàn lại cả tiền gốc.'),
          t`⏳ Lắc <t:${Math.ceil(endsAt / 1000)}:R>.`,
        ].join('\n'));
    const button = (id, label, style) => new ButtonBuilder().setCustomId(TAIXIU.button + id).setLabel(label).setStyle(style).setDisabled(closed);
    const sides = Object.entries(SIDES).map(([id, s]) => button(id, s.name(t) + s.range, s.style));
    const totals = Object.keys(TOTAL_ODDS).map((n) => button(n, n, ButtonStyle.Primary));
    // Discord cho tối đa 5 hàng: 1 hàng cửa chính và 16 tổng chia 4 hàng.
    const rows = [sides, ...[0, 4, 8, 12].map((i) => totals.slice(i, i + 4))].map((r) => new ActionRowBuilder().addComponents(r));
    return { embeds: [embed], components: rows, allowedMentions: { parse: [] } };
  }
}
