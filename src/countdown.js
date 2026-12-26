/** Mỗi kênh cách ngần này mới sửa một lần. Discord cho khoảng 5 lần sửa mỗi 5 giây, phần còn lại để dành cho trò chơi. */
export const TICK_MS = 2_000;
/** Từ số này trở xuống thì đếm từng giây, nếu kênh chỉ có một bảng và Discord đang nhận nhanh. */
export const LAST_SECONDS = 5;
/** Một lần sửa lâu hơn mức này là Discord đang bắt chờ, bảng đó quay về nhịp thường. */
const SLOW_MS = 700;
/** Mốc xa hơn mức này (nghỉ săn, bẫy...) thì để Discord tự hiện. */
const SOON_MS = 120_000;
const FAILS_MAX = 2;
const MARK = /<t:(\d+):R>/g;

/**
 * Đếm ngược thấy được trên mọi máy. Mốc giờ `<t:…:R>` chỉ tự chạy trên máy tính và web, còn trên điện thoại thì đứng yên,
 * nên bot thay bằng số giây rồi tự sửa tin nhắn. Các trò vẫn chỉ viết `<t:…:R>` trong bảng của mình.
 */
export class Countdown {
  /** Tin đang đếm, theo id tin nhắn. */
  #boards = new Map();
  /** Kênh đang có đồng hồ chạy. */
  #timers = new Map();
  /** Lượt sửa đang gửi của từng tin, để bảng cũ không đè lên bảng mới. */
  #sending = new Map();

  constructor({ now = Date.now, setTimer = setTimeout } = {}) { Object.assign(this, { now, setTimer }); }

  /** Bọc cách gửi và sửa tin. `speakIn(channelId)` trả về hàm dịch của kênh đó. */
  wrap({ post, edit }, speakIn) {
    return {
      post: async (channelId, view) => {
        const board = this.#read(channelId, view, edit, speakIn);
        const id = await post(channelId, board ? this.#render(board) : view);
        if (board) this.#watch(id, board);
        return id;
      },
      edit: async (channelId, id, view) => {
        // Đổi bảng ngay, trước khi chờ, để đồng hồ không vẽ lại bảng cũ.
        const board = this.#read(channelId, view, edit, speakIn);
        if (board) this.#watch(id, board);
        else this.#boards.delete(id);
        await this.#sending.get(id);
        await edit(channelId, id, board ? this.#render(board) : view);
      },
    };
  }

  /** null nếu tin không có mốc giờ nào sắp tới. */
  #read(channelId, view, edit, speakIn) {
    const text = JSON.stringify(view);
    const soon = [...text.matchAll(MARK)].map((m) => m[1] * 1000).filter((at) => at > this.now() && at - this.now() <= SOON_MS);
    return soon.length ? { channelId, text, edit, speakIn, endsAt: Math.max(...soon), at: this.now(), fails: 0 } : null;
  }
  #render({ channelId, text, speakIn }) {
    const t = speakIn(channelId);
    return JSON.parse(text.replace(MARK, (mark, at) => {
      const left = at * 1000 - this.now();
      return left > SOON_MS ? mark : t`sau **${Math.max(1, Math.floor(left / 1000))} giây**`;
    }));
  }

  #watch(id, board) {
    this.#boards.set(id, board);
    if (!this.#timers.has(board.channelId)) this.#later(board.channelId);
  }
  #later(channelId) {
    const timer = this.setTimer(() => this.#tick(channelId), this.#delay(channelId));
    timer?.unref?.();
    this.#timers.set(channelId, timer);
  }
  /** Chờ bao lâu tới nhịp sau. Ở những giây cuối thì canh đúng lúc con số đổi. */
  #delay(channelId) {
    const [board, other] = [...this.#boards.values()].filter((b) => b.channelId === channelId);
    if (!board || other || board.slow) return TICK_MS;
    const left = board.endsAt - this.now();
    const last = (LAST_SECONDS + 1) * 1_000;
    return left < last ? Math.max(0, left % 1_000) + 1 : Math.min(TICK_MS, left - last + 1);
  }
  /** Mỗi nhịp chỉ sửa một tin, tin nào lâu chưa sửa nhất thì trước. Gửi xong mới hẹn nhịp sau. */
  async #tick(channelId) {
    let next;
    for (const [id, board] of this.#boards) {
      if (board.channelId !== channelId) continue;
      if (board.endsAt - this.now() < 1_000) this.#boards.delete(id); // trò chơi sắp tự đổi bảng
      else if (!next || board.at < next[1].at) next = [id, board];
    }
    if (!next) { this.#timers.delete(channelId); return; }
    const [id, board] = next;
    board.at = this.now();
    const sending = (async () => {
      try {
        await board.edit(channelId, id, this.#render(board));
        board.fails = 0;
        board.slow = this.now() - board.at > SLOW_MS;
      } catch (e) {
        // Tin bị xoá hoặc mất quyền thì thôi đếm. Trò chơi vẫn chạy bình thường.
        if (++board.fails >= FAILS_MAX && this.#boards.get(id) === board) {
          this.#boards.delete(id);
          console.error('Không đếm ngược được:', e.message);
        }
      }
    })();
    this.#sending.set(id, sending);
    await sending;
    this.#sending.delete(id);
    this.#later(channelId);
  }
}
