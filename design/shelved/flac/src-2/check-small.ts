/**
 * 図に出す小さな例を、ビットの列だけから戻し、元の値と比べる。見本の音の大きさも出す。
 *
 *   bun src/tools/flac/check-small.ts
 *
 * build.ts で 2 回目の案を重ねた後の、リポジトリの写しで動かす。
 */
import { mulberry32 } from '@lib/num/rng';
import { encode, FIXED, predict, unfold } from './codec';
import { build } from './small';
import { FS, SOUNDS, sound } from './sounds';

const rnd = mulberry32(9);
let bad = 0;
const n = 20000;
for (let t = 0; t < n; t++) {
  const order = t % 5,
    k = (t >> 2) % 7,
    wide = t % 2 === 1,
    depth = wide ? 16 : 6,
    v = Array.from({ length: 10 }, () => (wide ? Math.floor(rnd() * 3000 - 1500) : Math.floor(rnd() * 64))),
    s = build(v, order, k, depth)
      .map((x) => (x.r === null ? x.raw : `${'0'.repeat(x.q)}1${x.low}`))
      .join(''),
    w: number[] = [];
  let p = 0;
  for (let i = 0; i < 10; i++) {
    if (i < order) {
      const x = Number.parseInt(s.slice(p, p + depth), 2);
      w.push(wide && x > 32767 ? x - 65536 : x);
      p += depth;
      continue;
    }
    let q = 0;
    for (; s[p] === '0'; p++) q++;
    p++;
    const u = q * 2 ** k + (k ? Number.parseInt(s.slice(p, p + k), 2) : 0);
    p += k;
    w.push(predict(w, i, FIXED[order], 0) + unfold(u));
  }
  if (w.join() !== v.join() || p !== s.length) bad++;
}
console.log(`小さな例 ${n}・不一致 ${bad}`);
for (const [id, name] of SOUNDS) {
  const ch = await sound(id),
    b = encode(ch, { fs: FS, block: 4096, method: { kind: 'auto' }, pair: true }).bytes;
  console.log(name, `${((100 * b.length) / (44 + ch.length * ch[0].length * 2)).toFixed(1)} %`);
}
if (bad) process.exit(1);
