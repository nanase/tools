import type { Hold } from './hold';
import { type Found, film, type Grid, PITCH, peaks, SELF_THRESH, selfRise } from './model';

/** 検出した位置。ghost は、触れていない位置（誤検出） */
export interface Point {
  x: number;
  y: number;
  ghost: boolean;
}
export interface Sense {
  /** 抵抗膜・自己容量・相互容量の順 */
  all: readonly [Point[], Point[], Point[]];
  /** 縦の電極と横の電極の、自己容量の増加量 */
  cols: number[];
  rows: number[];
}
/** 触れているものからこの距離以上離れた位置を、誤検出とする [mm] */
const FAR = 4;

/** 3 つの方式で検出した位置。found は、相互容量の計算の結果 */
export function sense(hold: Hold, grid: Grid, found: readonly Found[]): Sense {
  const { list } = hold,
    press = list.filter((f) => f.kind !== 'water' && f.z < 0.05),
    x = film(press.map((f) => f.x / grid.w)),
    y = film(press.map((f) => f.y / grid.h)),
    cols = Array.from({ length: grid.nx }, (_, i) => selfRise((c) => c.x - (i + 0.5) * PITCH, list)),
    rows = Array.from({ length: grid.ny }, (_, j) => selfRise((c) => c.y - (j + 0.5) * PITCH, list)),
    point = (px: number, py: number): Point => ({
      x: px,
      y: py,
      ghost: !list.some((f) => Math.hypot(f.x - px, f.y - py) < FAR),
    });
  const xs = peaks(cols, SELF_THRESH);
  return {
    all: [
      x === null || y === null ? [] : [point(x * grid.w, y * grid.h)],
      peaks(rows, SELF_THRESH).flatMap((b) => xs.map((a) => point(a, b))),
      found.map((f) => point(f.x, f.y)),
    ],
    cols,
    rows,
  };
}

const NAMES = ['抵抗膜方式', '自己容量方式', '相互容量方式'] as const;
/** 検出した結果の読み上げの文。every なら 3 つの方式、そうでなければ相互容量方式だけを読む */
export function spoken(all: Sense['all'], every: boolean): string {
  const count = (ps: readonly Point[]): string => {
    const bad = ps.filter((p) => p.ghost).length;
    return ps.length ? `${ps.length} 点を検出${bad ? `、うち ${bad} 点は誤検出` : ''}` : '検出なし';
  };
  if (every) return all.map((ps, i) => `${NAMES[i]}は${count(ps)}。`).join('');
  const at = all[2].map((p) => `x ${p.x.toFixed(1)}、y ${p.y.toFixed(1)} mm`).join('。');
  return `${count(all[2])}。${at}`;
}
