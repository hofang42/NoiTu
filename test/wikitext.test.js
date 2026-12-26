import test from 'node:test';
import assert from 'node:assert/strict';
import { plainSense, plainSenses } from '../src/wikitext.js';

const read = (sense) => plainSense(sense).text;

test('chữ nằm trong mẫu của Wiktionary không bị rơi mất', () => {
  assert.equal(read('{{lb|en|uncountable|slang}} {{1|semen}}; the [[generative]] substance of male animals.'),
    'Semen; the generative substance of male animals.');
  assert.equal(read('{{lb|en|{{w|Tyndale Bible}}|obsolete}} {{U|charity}}.'), 'Charity.');
  assert.equal(read('{{sid|en|Felidae}} Any of the family {{taxfmt|Felidae|family}} of [[mammal#Noun|mammals]].'), 'Any of the family Felidae of mammals.');
  assert.equal(read("A thing, activity{{,}} etc. ''liked''."), 'A thing, activity, etc. liked.');
  assert.equal(read('A [[red light]] {{gloss|a traffic signal}}'), 'A red light (a traffic signal)');
  assert.equal(read('To turn a mill.<ref>{{cite-book|title=X|passage={{...}}if}}</ref>'), 'To turn a mill.');
  assert.equal(read('{{l|vi|bàn tay}} của người'), 'bàn tay của người');
  assert.equal(read('Like a flag ({{senseno|en|x}}).'), 'Like a flag.');
});

test('dạng khác của từ được ghi rõ là dạng gì', () => {
  assert.equal(read('{{plural of|en|bialy}}'), 'Plural of bialy');
  assert.equal(read('{{alt form|en|sunn||the plant}}'), 'Alternative form of sunn');
  assert.equal(read('{{infl of|en|rede||ed-form}}'), 'Form of rede');
  assert.equal(read('{{en-comparative of|antsy}}'), 'Comparative of antsy');
  assert.equal(read('{{synonym of|en|heart<id:show approval><pos:verb>}}'), 'Synonym of heart');
});

test('nghĩa có mẫu lạ bị bỏ, trừ khi không còn nghĩa nào khác', () => {
  assert.deepEqual(plainSenses(['{{mystery|x}}; the rest.', 'A whole meaning.']), ['A whole meaning.']);
  assert.deepEqual(plainSenses(['{{mystery|x}}; the rest.']), ['the rest.']);
});
