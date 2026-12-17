import test from 'node:test';
import assert from 'node:assert/strict';
import { createLookup } from '../src/online.js';

const lookupOnline = (lang, word, fetchFn) => createLookup({ fetchFn })(lang, word);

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
test('hỏi đủ các kiểu bỏ dấu, gõ kiểu nào cũng như nhau', async () => {
  const titles = async (word) => {
    let seen;
    await lookupOnline('vi', word, async (url) => {
      seen = new URL(url).searchParams.get('titles').split('|').sort();
      return { ok: true, status: 200, json: async () => wiki('{{-vie-}}').body };
    });
    return seen;
  };
  assert.deepEqual(await titles('thuỷ vực'), await titles('thủy vực'));
  assert.equal((await titles('thuỷ hoả')).length, 4);
  assert.deepEqual(await titles('của quý'), ['của quý']);
});
test('nguồn báo 429 thì tạm nghỉ đúng thời gian yêu cầu', async () => {
  let calls = 0, time = 0;
  const lookup = createLookup({
    now: () => time,
    fetchFn: async () => { calls++; return { ok: false, status: 429, headers: new Headers({ 'retry-after': '60' }) }; },
  });
  assert.equal(await lookup('vi', 'a b'), null);
  assert.equal(await lookup('vi', 'c d'), null);
  assert.equal(calls, 2);
  time = 61_000;
  await lookup('vi', 'a b');
  assert.equal(calls, 4);
});
