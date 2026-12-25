import { createHash } from 'node:crypto';
import { vnDay } from './economy.js';

export const QUEST_COINS = 800;
export const ALL_DONE_COINS = 2_000;
/** `key` là tên số đếm trong ngày của Progress. */
const POOL = [
  { key: 'cau', goal: 15, text: 'Câu cá 15 lần' },
  { key: 'san', goal: 15, text: 'Đi săn 15 lần' },
  { key: 'dau', goal: 5, text: 'Thắng 5 trận đấu thú' },
  { key: 'vtv', goal: 3, text: 'Giải đúng 3 câu Vua Tiếng Việt' },
  { key: 'noitu', goal: 10, text: 'Nối đúng 10 từ' },
];

/** Ba nhiệm vụ trong ngày, cả server giống nhau để rủ nhau làm. */
export function questsOf(guildId, now) {
  const order = (q) => createHash('sha256').update(`${guildId}:${vnDay(now)}:${q.key}`).digest('hex');
  return POOL.map((q) => [order(q), q]).sort(([a], [b]) => (a < b ? -1 : 1)).slice(0, 3).map(([, q]) => q);
}

/** Xem tiến độ và nhận thưởng các nhiệm vụ vừa xong. Trả về { list, gained, all }. */
export function claimQuests(progress, g, u, now) {
  return progress.tx(() => {
    let gained = 0;
    const list = questsOf(g, now).map((q) => {
      const count = Math.min(q.goal, progress.today(g, u, q.key, now));
      const done = count >= q.goal;
      if (done && !progress.today(g, u, `xong:${q.key}`, now)) {
        progress.bump(g, u, `xong:${q.key}`, now);
        gained += QUEST_COINS;
      }
      return { ...q, count, done };
    });
    const all = list.every((q) => q.done);
    if (all && !progress.today(g, u, 'xong:het', now)) {
      progress.bump(g, u, 'xong:het', now);
      progress.addStat(g, u, 'box', 1);
      gained += ALL_DONE_COINS;
    }
    if (gained) progress.store.addCoins(g, u, gained);
    return { list, gained, all };
  });
}
