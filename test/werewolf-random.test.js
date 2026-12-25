import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { START_COINS } from '../src/economy.js';
import { board, ids, press, readRoles, text, wolves } from './hb-helpers.js';

const ROUNDS = 300;
const WORKERS = 4;

/** Chơi ngẫu nhiên từ một hạt giống cố định, trả về số ván mỗi phe thắng. */
async function simulate(workerSeed) {
  let seed = workerSeed;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const pick = (a) => a[Math.floor(random() * a.length)];
  const wins = { wolf: 0, village: 0, draw: 0 };
  for (let round = 0; round < ROUNDS / WORKERS; round++) {
    const n = 5 + Math.floor(random() * 11);
    const d = await wolves(n, random);
    await press(d, 'p0', d.start);
    const roles = await readRoles(d, n);
    let steps = 0;
    while (d.werewolf.active('c')) {
      assert.ok(++steps < 200, 'ván bị kẹt');
      const before = d.posts.length;
      const [id] = ids(board(d));
      for (const p of Object.keys(roles)) {
        if (d.posts.length !== before || !d.werewolf.active('c')) break;
        if (random() < 0.1) continue; // có người bỏ lượt
        if (/:(vote|shoot)$/.test(id)) {
          await press(d, p, id, [pick(board(d).components[0].toJSON().components[0].options).value]);
        } else {
          const { whisper } = await press(d, p, id);
          if (whisper.components.length) {
            const menu = whisper.components[0].toJSON().components[0];
            await press(d, p, menu.custom_id, [pick(menu.options).value]);
          }
        }
      }
      if (d.posts.length === before && d.werewolf.active('c')) await d.timers.at(-1)();
    }
    const end = text(board(d));
    const side = /Phe Sói thắng/.test(end) ? 'wolf' : /Dân làng thắng/.test(end) ? 'village' : 'draw';
    wins[side]++;
    for (const [p, role] of Object.entries(roles)) {
      const won = side !== 'draw' && (role === 'soi') === (side === 'wolf');
      assert.equal(d.store.coins('g', p), START_COINS + (won ? 1000 : 0));
    }
    d.store.close();
  }
  return wins;
}

if (isMainThread) {
  test(`Ma Sói: ${ROUNDS} ván ngẫu nhiên đều kết thúc và trả thưởng đúng`, async () => {
    const results = await Promise.all(Array.from({ length: WORKERS }, async (_, i) => {
      const [wins] = await once(new Worker(new URL(import.meta.url), { workerData: 7 + i * 1000 }), 'message');
      return wins;
    }));
    const total = (side) => results.reduce((sum, w) => sum + w[side], 0);
    assert.equal(total('wolf') + total('village') + total('draw'), ROUNDS);
    assert.ok(total('wolf') && total('village'), JSON.stringify(results));
  });
} else {
  parentPort.postMessage(await simulate(workerData));
}
