import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { FALLBACK, loadReactions } from '../src/emoji.js';

const emoji = (name) => ({ name, id: '1', toString: () => `<a:${name}:1>` });

test('dùng lại emoji đã có, chỉ tải cái còn thiếu', async () => {
  const created = [];
  const reactions = await loadReactions({
    fetch: async () => [emoji('noitu_ok')],
    create: async ({ name, attachment }) => {
      assert.ok(existsSync(attachment));
      created.push(name);
      return emoji(name);
    },
  });
  assert.deepEqual(created, ['noitu_bad', 'noitu_unsure']);
  assert.deepEqual(reactions, { ok: '<a:noitu_ok:1>', bad: '<a:noitu_bad:1>', unsure: '<a:noitu_unsure:1>' });
});
test('tải lên lỗi thì dùng emoji thường', async () => {
  const reactions = await loadReactions({ fetch: async () => [], create: async () => { throw new Error('x'); } });
  assert.deepEqual(reactions, FALLBACK);
});
