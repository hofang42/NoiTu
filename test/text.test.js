import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, key, head, tail } from '../src/text.js';

test('vi: chỉ nhận đúng 2 tiếng', () => {
  assert.equal(parse('vi', '  May   RỦI '), 'may rủi');
  for (const s of ['may', 'một hai ba', 'https://a.b c', 'may 123', '', '<@123> hi', 'haha :)']) assert.equal(parse('vi', s), null);
});
test('en: chỉ nhận đúng 1 từ chữ cái latin', () => {
  assert.equal(parse('en', 'Apple'), 'apple');
  for (const s of ['two words', 'mèo', "don't", '123', '']) assert.equal(parse('en', s), null);
});
test('hoà = hòa, Unicode tổ hợp = dựng sẵn', () => {
  assert.equal(key('hòa bình'), key('hoà bình'));
  assert.equal(key('thủy thủ'), key('thuỷ thủ'));
  assert.equal(key('may rủi'.normalize('NFD')), key('may rủi'));
  assert.notEqual(key('may rủi'), key('may rui'));
  assert.equal(key('của quý'), 'của quý');
});
test('đầu và cuối', () => {
  assert.equal(tail('vi', 'mẩy may'), head('vi', 'may rủi'));
  assert.equal(tail('en', 'apple'), head('en', 'eagle'));
});
