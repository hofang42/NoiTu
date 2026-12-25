/**
 * Nhịp nghỉ giữa các lần lật kết quả. Xu đã trả xong trước khi lật, nên lúc tắt bot chỉ cần lật nốt cho nhanh,
 * nếu không tin nhắn sẽ kẹt mãi ở giữa chừng.
 */
export class Pace {
  #showing = new Set();
  #hurry;
  #rush = new Promise((r) => { this.#hurry = r; });

  /** Nghỉ `ms`, hoặc tới khi bot sắp tắt. */
  sleep = async (ms) => {
    let timer;
    await Promise.race([this.#rush, new Promise((r) => { timer = setTimeout(r, ms); })]);
    clearTimeout(timer);
  };
  /** Ghi nhớ một màn lật đang chạy để lúc tắt còn chờ. */
  track = (showing) => {
    this.#showing.add(showing);
    const done = () => this.#showing.delete(showing);
    showing.then(done, done);
    return showing;
  };
  /** Lật nốt mọi ván, chờ tối đa `limit`. Docker chỉ cho 10 giây trước khi tắt hẳn. */
  async finish(limit = 7_000) {
    this.#hurry();
    let timer;
    const late = new Promise((r) => { timer = setTimeout(r, limit, true); });
    while (this.#showing.size && !await Promise.race([Promise.allSettled([...this.#showing]).then(() => false), late]));
    clearTimeout(timer);
  }
}
