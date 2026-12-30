import { strict as assert } from 'node:assert';
import { readdirSync } from 'node:fs';
import { splitShards } from '../../scripts/vitest-shards';

const files = readdirSync('test', { recursive: true, encoding: 'utf8' })
  .filter((p) => p.endsWith('.test.ts'))
  .map((p) => ({
    path: `test/${p.replaceAll('\\', '/')}`,
    project: p.replaceAll('\\', '/').startsWith('pages/') ? 'pages' : 'unit',
  }));
const key = (f: { path: string; project: string }) => `${f.project}:${f.path}`;
const split = splitShards(files, 2);
const a = split[0].map(key),
  b = split[1].map(key);
assert.equal(new Set(a).size, a.length);
assert.equal(new Set(b).size, b.length);
assert.equal(a.filter((x) => b.includes(x)).length, 0);
assert.deepEqual([...a, ...b].sort(), files.map(key).sort());
assert.deepEqual(
  splitShards([...files].reverse(), 2).map((s) => s.map(key)),
  split.map((s) => s.map(key)),
);
console.log(`2 組で ${files.length} ファイルを重複なく網羅`);
