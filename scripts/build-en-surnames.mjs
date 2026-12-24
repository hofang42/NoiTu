import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import englishWords from 'an-array-of-english-words' with { type: 'json' };

const input = process.argv[2];
if (!input?.endsWith('.jsonl.gz')) {
  throw new Error('Usage: node scripts/build-en-surnames.mjs <Kaikki English .jsonl.gz>');
}

const offline = new Set(englishWords);
const surnames = new Set();
const otherMeanings = new Set();
const lines = createInterface({
  input: createReadStream(input).pipe(createGunzip()), crlfDelay: Infinity,
});

for await (const line of lines) {
  if (!line) continue;
  const entry = JSON.parse(line);
  const word = entry.word?.toLowerCase();
  if (entry.lang_code !== 'en' || !/^[a-z]{2,}$/.test(word) || !offline.has(word)) continue;
  for (const sense of entry.senses ?? []) {
    const glosses = sense.glosses ?? [];
    if (!glosses.length) continue;
    const surname = entry.pos === 'name' && (
      sense.tags?.includes('surname') ||
      glosses.some((gloss) => /^(?:a|an|the) (?:[\w-]+ ){0,4}surname\b/i.test(gloss))
    );
    if (surname) surnames.add(word);
    else otherMeanings.add(word);
  }
}

if (!surnames.size) throw new Error('No surname entries matched the offline dictionary');
const removed = [...surnames].filter((word) => !otherMeanings.has(word)).sort();
writeFileSync(new URL('../data/en-surnames.txt', import.meta.url), removed.join('\n') + '\n');
console.log(`Excluded ${removed.length} surname-only entries out of ${surnames.size} surname matches.`);
