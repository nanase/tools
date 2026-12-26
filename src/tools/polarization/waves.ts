/** 光の区間を、波の線と面の三角形にする */
import { type E, power } from './jones';
import type { Seg } from './train';
import { add, type P3, SIDE, TAU, upOf } from './vec';

/** 1 頂点は点 3・次の点 3・横の向き 1・色 4 */
export const LINE_STRIDE = 11;
export interface Ribbon {
  data: Float32Array;
  /** 線の太さ [px] */
  w: number;
}
/** 図での波の長さと、1 秒に進む長さ。どちらも見やすい値 */
const WAVE = 1.15;
const SPEED = 0.8;
/** 偏光していない光は、向きの違う波を重ねて描く。[向き, 位相] */
const MIXED: readonly (readonly [number, number])[] = [
  [0.12, 0],
  [0.9, 2.1],
  [1.69, 4],
  [2.47, 0.9],
];
const YELLOW: P3 = [1, 0.8, 0.3];
/** 色ごとに分けて描く波。train.ts の RGB3 の順 */
export const SPLIT: readonly P3[] = [
  [1, 0.36, 0.26],
  [0.3, 0.9, 0.4],
  [0.36, 0.58, 1],
];
/** ほぼ 1 つの向きだけに振動している光を、1 本の波で描く境目 */
const ALONE = 0.08;

/** 光の振動。c 番目の波の、位相 ph での [横, 縦] の振れ */
export function swingAt(g: Pick<Seg, 'un' | 'at'>, c: number, s: number, ph: number): readonly [number, number] {
  if (g.un) {
    const [a, b] = g.un;
    const [w, q] = alone(g.un) ? [a >= b ? 0 : Math.PI / 2, 0] : MIXED[c];
    return [Math.cos(w) * Math.cos(ph + q) * a, Math.sin(w) * Math.cos(ph + q) * b];
  }
  const e = g.at?.(s)[c] ?? ([0, 0, 0, 0] satisfies E);
  return [e[0] * Math.cos(ph) + e[1] * Math.sin(ph), e[2] * Math.cos(ph) + e[3] * Math.sin(ph)];
}
const alone = (un: readonly [number, number]): boolean => Math.min(...un) < ALONE * Math.max(...un);
/** 何本の波で描くか */
export const countOf = (g: Pick<Seg, 'un' | 'at'>): number =>
  g.un ? (alone(g.un) ? 1 : MIXED.length) : (g.at?.(0).length ?? 0);

/** a から b への太さのある線 */
function stroke(o: number[], a: P3, b: P3, c: P3, al: number): void {
  const v = (p: P3, q: P3, s: number): void => {
    o.push(p[0], p[1], p[2], q[0], q[1], q[2], s, c[0], c[1], c[2], al);
  };
  v(a, b, 1);
  v(a, b, -1);
  v(b, a, -1);
  v(a, b, 1);
  v(b, a, -1);
  v(b, a, 1);
}

/** 区間ごとに、軸・面・縦の線・波の順で返す。t は時刻 [s] */
export function waves(segs: readonly Seg[], t: number): Ribbon[][] {
  let base = 0;
  return segs.map((g) => {
    const start = g.from ?? base;
    base = start + g.len;
    const v = g.v ?? upOf(g.d);
    const h = g.h ?? SIDE;
    const n = Math.max(6, Math.ceil(g.len * 46));
    const [axis, sheet, stems, lines]: number[][] = [[], [], [], []];
    stroke(axis, g.p, add(g.p, g.d, g.len), [0.75, 0.8, 0.85], 0.28);
    const count = countOf(g);
    const e0 = g.at?.(0)[0];
    const al = (g.dim ? 0.6 : 1) * (e0 ? 0.3 + 0.7 * Math.min(1, 2 * power(e0)) : count > 1 ? 0.62 : 1);
    for (let c = 0; c < count; c++) {
      const col = g.col ?? (g.at && count > 1 ? SPLIT[c] : YELLOW);
      let last: P3 | null = null;
      let foot = g.p;
      for (let i = 0; i <= n; i++) {
        const s = (i / n) * g.len;
        const [x, y] = swingAt(g, c, s, (TAU / WAVE) * (start + s - t * SPEED));
        const o = add(g.p, g.d, s);
        const p = add(add(o, h, x * g.k), v, y * g.k);
        if (last) {
          stroke(lines, last, p, col, al);
          if (count === 1)
            for (const q of [foot, o, p, foot, p, last])
              sheet.push(q[0], q[1], q[2], 0, 0, 0, 0, col[0], col[1], col[2], 0.17 * al);
        }
        if (count === 1 && i % 5 === 0 && Math.hypot(x, y) * g.k > 0.02) stroke(stems, o, p, col, 0.6 * al);
        last = p;
        foot = o;
      }
    }
    return (
      [
        [axis, 2],
        [sheet, 1],
        [stems, 1.4],
        [lines, g.col ? 3 : 3.6],
      ] as const
    )
      .filter(([d]) => d.length)
      .map(([d, w]) => ({ data: new Float32Array(d), w }));
  });
}
