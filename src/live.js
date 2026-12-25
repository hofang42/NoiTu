/**
 * Bảng của một ván đang chơi. Mọi lần vẽ đi lần lượt và luôn vẽ trạng thái mới nhất, nên người bấm nút
 * và đồng hồ cùng sửa một lúc thì bảng cũ cũng không đè lên bảng mới.
 */
export class LiveBoard {
  #pending = null;
  #running = null;

  constructor({ post, edit, channelId, render }) { Object.assign(this, { post, edit, channelId, render }); }

  /** Đăng bảng lần đầu. */
  async open() {
    this.ready = this.post(this.channelId, this.render());
    this.messageId = await this.ready;
  }

  /** Vẽ lại. Đang bận gửi thì gộp với lần vẽ kế tiếp. Không bao giờ ném lỗi. */
  draw() {
    this.#pending = true;
    this.#running ??= this.#flush().finally(() => { this.#running = null; });
    return this.#running;
  }
  async #flush() {
    try {
      await this.ready;
      while (this.#pending) {
        this.#pending = null;
        const view = this.render();
        // Không sửa được (tin bị xoá) thì đăng bảng mới.
        await this.edit(this.channelId, this.messageId, view).catch(async () => { this.messageId = await this.post(this.channelId, view); });
      }
    } catch (e) {
      this.#pending = null;
      console.error('Không vẽ được bảng:', e.message);
    }
  }

  /** Báo Discord đã nhận nút bấm rồi vẽ lại. Báo không kịp thì bảng vẫn được vẽ, vì lượt bấm đã tính. */
  async answer(interaction) {
    await Promise.all([
      interaction.deferUpdate().catch((e) => console.error('Không báo nhận được nút bấm:', e.message)),
      this.draw(),
    ]);
  }
}
