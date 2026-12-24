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

test('đọc nghĩa và trả link đúng ngôn ngữ trên Wiktionary', async () => {
  const vi = '{{-vie-}}\n{{-pron-}}\n{{-dfn-}}\n# [[May]] theo [[kích thước]].\n#: ví dụ';
  assert.deepEqual(await createLookup({ fetchFn: fake({ [VI]: wiki(vi), [EN]: wiki(null) }) }).definitions('vi', 'may đo'), [{
    url: 'https://vi.wiktionary.org/wiki/may%20%C4%91o', definitions: ['May theo kích thước.'],
  }]);
  const en = '==English==\n===Noun===\n# The name of the letter [[Г]].\n==Swedish==\n===Verb===\n# Give.';
  assert.deepEqual(await createLookup({ fetchFn: fake({ [EN]: wiki(en), [API]: { status: 429 } }) })
    .definitions('en', 'ge', 'https://en.wiktionary.org/wiki/ge#English'), [{
    url: 'https://en.wiktionary.org/wiki/ge#English', definitions: ['The name of the letter Г.'],
  }]);
});

test('lấy nghĩa từ cả hai nguồn kể cả khi nguồn ưu tiên đã trả kết quả', async () => {
  const api = [{ word: 'err', meanings: [{ partOfSpeech: 'verb', definitions: [{ definition: 'To sin.' }] }] }];
  const online = createLookup({ fetchFn: fake({
    [API]: { status: 200, body: api }, [EN]: wiki('==English==\n===Verb===\n# To sin.\n# To stray.'),
  }) });
  const entries = await online.definitions('en', 'err', 'https://en.wiktionary.org/wiki/err#English');
  assert.deepEqual(entries.map(({ definitions }) => definitions), [['To sin.', 'To stray.'], ['To sin.']]);
});

function batch(titles, more) {
  const pages = titles.map(([title, content]) => ({ title, ...wiki(content).body.query.pages[0] }));
  return { ok: true, status: 200, json: async () => ({
    batchcomplete: true, query: { pages }, continue: more,
  }) };
}

test('tìm đường tiếng Việt qua nhiều trang và hai cách đặt dấu, bỏ từ khóa và sai ngôn ngữ', async () => {
  const lookup = createLookup({ fetchFn: async (url) => {
    const params = new URL(url).searchParams;
    assert.equal(params.has('redirects'), false);
    if (params.get('gapprefix') === 'hoà ') return batch([['hoà bình', '{{-vie-}}']]);
    assert.equal(params.get('gapprefix'), 'hòa ');
    if (!params.has('gapcontinue')) {
      return batch([['hòa khí', '==English=='], ['hòa bình an', '{{-vie-}}']], { gapcontinue: 'hòa_nhã' });
    }
    return batch([['hòa nhã', '{{-vie-}}']]);
  } });
  const found = await lookup.findNext('vi', 'hoà', (word) => word === 'hoà bình');
  assert.equal(found.word, 'hòa nhã');
  assert.ok(found.url.includes(encodeURIComponent('hòa nhã')));
});

test('tìm đường tiếng Anh kiểm tra chữ hoa và loại từ không chơi được', async () => {
  const lookup = createLookup({ fetchFn: async (url) =>
    new URL(url).searchParams.get('gapprefix') === 'o'
      ? batch([['o', '==English=='], ['o-k', '==English=='], ['october', '==Dutch==']])
      : batch([['October', '==English==\n===Proper noun===\n# A month']]) });
  assert.deepEqual(await lookup.findNext('en', 'o', () => false),
    { word: 'october', url: 'https://en.wiktionary.org/wiki/October#English' });
  assert.equal(await lookup.findNext('en', 'o', () => true), false);
});

test('phản hồi thiếu dữ liệu không được xem là xác nhận hay phủ nhận từ', async () => {
  const lookup = createLookup({ fetchFn: fake({
    [API]: { status: 200, body: {} }, [EN]: { status: 200, body: { query: { pages: [{}] } } },
  }) });
  assert.equal(await lookup('en', 'october'), null);
});

test('vi: có ở bất kỳ nguồn nào là được', async () => {
  assert.equal(await lookupOnline('vi', 'con mèo', fake({ [VI]: wiki('{{-vie-}}\nx'), [EN]: wiki(null) })), true);
  assert.equal(await lookupOnline('vi', 'trà sữa', fake({ [VI]: wiki(null), [EN]: wiki('==Vietnamese==\n') })), true);
});
test('vi: trang của ngôn ngữ khác không tính', async () => {
  assert.equal(await lookupOnline('vi', 'machine learning', fake({ [VI]: wiki('=={{langname|en}}=='), [EN]: wiki('==English==') })), false);
});
test('en: 404 là không có', async () => {
  assert.equal(await lookupOnline('en', 'asdf', fake({ [API]: { status: 404 }, [EN]: wiki(null) })), false);
  assert.equal(await lookupOnline('en', 'rizz', fake({ [API]: { status: 404 }, [EN]: wiki('==English==\n===Noun===\n# Charm') })), true);
});
test('en: tra cả tiêu đề viết hoa và trả link mục tiếng Anh đã khớp', async () => {
  let source;
  const lookup = createLookup({ fetchFn: async (url) => {
    const { host, searchParams } = new URL(url);
    if (host === API) return { status: 404, ok: false };
    assert.equal(searchParams.get('titles'), 'october|October');
    const pages = ['october', 'October'].map((title) => ({
      ...wiki(title === 'October' ? '==English==\n===Proper noun===\n# A month' : '==Dutch==').body.query.pages[0], title,
    }));
    return { status: 200, ok: true, json: async () => ({ query: { pages } }) };
  } });
  assert.equal(await lookup('en', 'october', (url) => { source = url; }), true);
  assert.equal(source, 'https://en.wiktionary.org/wiki/October#English');
});
test('Ek chỉ là họ, bỏ cả khi tìm đường, vẫn chấp nhận từ có thêm nghĩa thường', async () => {
  const surname = '==English==\n===Proper noun===\n# A surname\n==Swedish==\n===Noun===\n# Oak';
  const lookup = createLookup({ fetchFn: async (url) => {
    if (new URL(url).host === API) return { status: 404 };
    return batch([['Ek', surname]]);
  } });
  assert.equal(await lookup('en', 'ek'), false);
  assert.equal(await lookup.findNext('en', 'e', () => false), false);
  const mixed = '==English==\n===Proper noun===\n# A surname\n===Noun===\n# A flower';
  assert.equal(await lookupOnline('en', 'rose', fake({ [API]: { status: 404 }, [EN]: wiki(mixed) })), true);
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
