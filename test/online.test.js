import test from 'node:test';
import assert from 'node:assert/strict';
import { lookupOnline } from '../src/online.js';

const wiki = (content) => ({ status: 200, body: { query: { pages: [content === null ? { missing: true } : { revisions: [{ slots: { main: { content } } }] }] } } });
const fake = (routes) => async (url) => {
  const r = routes[new URL(url).host];
  if (!r) throw new Error('mạng lỗi');
  return { status: r.status, ok: r.status === 200, json: async () => r.body };
};
const VI = 'vi.wiktionary.org', EN = 'en.wiktionary.org', API = 'api.dictionaryapi.dev';

test('vi: có ở bất kỳ nguồn nào là được', async () => {
  assert.equal(await lookupOnline('vi', 'con mèo', fake({ [VI]: wiki('{{-vie-}}\nx'), [EN]: wiki(null) })), true);
  assert.equal(await lookupOnline('vi', 'trà sữa', fake({ [VI]: wiki(null), [EN]: wiki('==Vietnamese==\n') })), true);
});
test('vi: trang của ngôn ngữ khác không tính', async () => {
  assert.equal(await lookupOnline('vi', 'machine learning', fake({ [VI]: wiki('=={{langname|en}}=='), [EN]: wiki('==English==') })), false);
});
test('en: 404 là không có', async () => {
  assert.equal(await lookupOnline('en', 'asdf', fake({ [API]: { status: 404 }, [EN]: wiki(null) })), false);
  assert.equal(await lookupOnline('en', 'rizz', fake({ [API]: { status: 404 }, [EN]: wiki('==English==\n') })), true);
});
test('nguồn lỗi: null nếu chưa tìm thấy, true nếu nguồn khác có', async () => {
  assert.equal(await lookupOnline('vi', 'x y', fake({ [VI]: { status: 429 }, [EN]: wiki(null) })), null);
  assert.equal(await lookupOnline('vi', 'x y', fake({ [EN]: wiki('==Vietnamese==') })), true);
});
