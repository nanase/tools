/**
 * src/tools/xylophone/tuned.ts（板の長さと裏の削り方の表）を作る。bun run data:xylophone-bars で実行する（30 秒ほどかかる）。
 * 楽器の音域・寸法・調律の比（kinds.ts）、材料と振動の計算（bar.ts）を変えたら作り直す。
 *
 * 削る楽器は、板の寸法を kinds.ts の値のままにし、中央の厚さで 1 つ目の振動を音の高さに合わせる。
 * 削る範囲と曲がり方は、2 つ目と 3 つ目の振動が調律の比に最も近くなるものを探す。削らない楽器は、長さで高さを合わせる
 */
import { writeFileSync } from 'node:fs';
import { noteHz } from '../src/lib/music/note';
import { carve, flat, MATS, type Material, modesOf } from '../src/tools/xylophone/bar';
import { KIND_IDS, KINDS, type Kind, read } from '../src/tools/xylophone/kinds';
import { biomeFormat } from './lib/emit';

type Row = [L: number, h1: number, c: number, q: number];
/** 削らない板を作り替えるときの、削る範囲と曲がり方 */
const PLAIN = { c: 0.7, q: 2 };

/** 1 つ目の振動が f になる中央の厚さ */
function middle(m: Material, L: number, b: number, h0: number, f: number, c: number, q: number): number {
  let lo = h0 * 0.08,
    hi = h0;
  for (let i = 0; i < 24; i++) {
    const h1 = Math.sqrt(lo * hi);
    if (modesOf(m, L, b, carve(h0, h1, c, q), 1)[0].f > f) hi = h1;
    else lo = h1;
  }
  return Math.sqrt(lo * hi);
}
function tune(k: Kind, n: number): Row {
  const m = MATS[k.mat],
    b = read(k.wid, n),
    h0 = read(k.thick, n),
    f = noteHz(n);
  let L = read(k.len, n);
  if (!k.r2) {
    for (let i = 0; i < 8; i++) L *= Math.sqrt(modesOf(m, L, b, flat(h0), 1)[0].f / f);
    return [L, h0, PLAIN.c, PLAIN.q];
  }
  /* 3 つ目の振動は、低い方の半分ほどの板だけで合わせる */
  const w3 = n < k.lo + (k.hi - k.lo) * 0.55 ? 0.25 : 0.02;
  let best = Number.POSITIVE_INFINITY,
    row: Row = [L, h0, 0.75, 2],
    sc = 0.25,
    sq = 1.2;
  for (let round = 0; round < 4; round++) {
    const [, , c0, q0] = row;
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const c = Math.min(0.98, Math.max(0.25, c0 + (i * sc) / 2)),
          q = Math.min(8, Math.max(1.8, q0 * (1 + (j * sq) / 5))),
          h1 = middle(m, L, b, h0, f, c, q),
          v = modesOf(m, L, b, carve(h0, h1, c, q), 3),
          e = Math.abs(Math.log(v[1].f / f / k.r2)) + w3 * Math.abs(Math.log(v[2].f / f / k.r3));
        if (e < best) {
          best = e;
          row = [L, h1, c, q];
        }
      }
    sc *= 0.45;
    sq *= 0.45;
  }
  return row;
}

const out = new URL('../src/tools/xylophone/tuned.ts', import.meta.url);
const table = KIND_IDS.map((id) => {
  const k = KINDS[id],
    rows: string[] = [];
  for (let n = k.lo; n <= k.hi; n++) rows.push(`[${tune(k, n).map((v) => Number(v.toPrecision(6)))}]`);
  console.log(`${k.name}: ${rows.length} 枚`);
  return `${id}: [${rows.join(',')}]`;
});
writeFileSync(
  out,
  `/** 板の寸法の表 [長さ m, 中央の厚さ m, 削る範囲, 曲がり方]。低い音から並べる。scripts/xylophone-bars.ts で作る（直接編集しない） */
import type { KindId } from './kinds';

export const TUNED: Record<KindId, readonly (readonly [number, number, number, number])[]> = {${table.join(',')}};
`,
);
biomeFormat([out]);
