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
  assert.equal(created.length, 12);
  assert.ok(!created.includes('noitu_ok'));
  assert.deepEqual(reactions, Object.fromEntries(Object.keys(FALLBACK).map((k) => [k, `<a:noitu_${k}:1>`])));
});
test('tải lên lỗi thì dùng emoji thường', async () => {
  const reactions = await loadReactions({ fetch: async () => [], create: async () => { throw new Error('x'); } });
  assert.deepEqual(reactions, FALLBACK);
});
test('emoji con vật bầu cua đều có file', async () => {
  const { ANIMAL_FALLBACK, loadAnimals } = await import('../src/emoji.js');
  const created = [];
  const animals = await loadAnimals({ fetch: async () => [], create: async ({ name, attachment }) => {
    assert.ok(existsSync(attachment), attachment);
    created.push(name);
    return emoji(name);
  } });
  assert.deepEqual(created, Object.keys(ANIMAL_FALLBACK).map((k) => `baucua_${k}`));
  assert.equal(animals.cua, '<a:baucua_cua:1>');
  assert.equal(animals.xoc3, '<a:baucua_xoc3:1>');
});
