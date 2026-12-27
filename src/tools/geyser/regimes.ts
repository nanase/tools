/**
 * 熱と水の量の組み合わせごとの、温泉の種類と噴出の間隔。
 * 格子点の値は scripts/geyser-regimes.ts がモデルを動かして測り、regimes.json に置く。間の値は格子点から補う
 */
import { clamp } from '@lib/num/clamp';
import { CELLS, HEAT, INFLOW, KINDS, type Kind } from './range';
import DATA from './regimes.json';

const { log, exp } = Math;

interface Cell {
  kind: number;
  /** 噴出の間隔の対数 [分]。間欠泉でなければ 0 */
  gap: number;
}
const at = (row: number, col: number): Cell | undefined => {
  if (row < 0 || col < 0 || row >= CELLS || col >= CELLS) return undefined;
  const [kind, gap] = DATA[row * CELLS + col];
  return { kind, gap: gap > 0 ? log(gap) : 0 };
};
/** 行が熱、列が水の格子点 */
const GRID: readonly (readonly Cell[])[] = Array.from({ length: CELLS }, (_, row) =>
  Array.from({ length: CELLS }, (_, col) => at(row, col) as Cell),
);
const GEYSER = KINDS.indexOf('geyser');

/** 間隔を近くの格子点とならした値。塗り分けに格子の跡が出ないようにする */
const SMOOTH: readonly (readonly number[])[] = GRID.map((cells, row) =>
  cells.map((cell, col) => {
    if (cell.kind !== GEYSER) return 0;
    let sum = 0,
      weight = 0;
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++) {
        const c = at(row + a, col + b),
          w = (2 - Math.abs(a)) * (2 - Math.abs(b));
        if (c?.kind !== GEYSER) continue;
        sum += c.gap * w;
        weight += w;
      }
    return sum / weight;
  }),
);

/** (u, v) を囲む 4 つの格子点と、その重み */
function corners(u: number, v: number, ease = (t: number): number => t): [row: number, col: number, w: number][] {
  const x = u * (CELLS - 1),
    y = v * (CELLS - 1),
    i = clamp(Math.floor(x), 0, CELLS - 2),
    j = clamp(Math.floor(y), 0, CELLS - 2),
    a = ease(x - i),
    b = ease(y - j);
  return [
    [j, i, (1 - a) * (1 - b)],
    [j, i + 1, a * (1 - b)],
    [j + 1, i, (1 - a) * b],
    [j + 1, i + 1, a * b],
  ];
}

export interface Regime {
  kind: Kind;
  /** 間欠泉の噴出の間隔 [分]。ほかは 0 */
  gap: number;
  /** 間欠泉である度合い（0〜1）。1 なら囲む格子点がすべて間欠泉 */
  sure: number;
}

/** 水の割合 u・熱の割合 v の場所 */
export function regimeAt(u: number, v: number): Regime {
  const share = KINDS.map(() => 0);
  let gap = 0;
  for (const [row, col, w] of corners(u, v)) {
    const c = GRID[row][col];
    share[c.kind] += w;
    if (c.kind === GEYSER) gap += c.gap * w;
  }
  const sure = share[GEYSER];
  return { kind: KINDS[share.indexOf(Math.max(...share))], gap: sure ? exp(gap / sure) : 0, sure };
}
export const regimeOf = (inflow: number, heat: number): Regime => regimeAt(INFLOW.share(inflow), HEAT.share(heat));

/** 塗り分けに使う、ならした間隔 [分]。間欠泉の格子点が近くになければ 0 */
export function smoothGap(u: number, v: number): number {
  let sum = 0,
    weight = 0;
  for (const [row, col, w] of corners(u, v, (t) => 0.5 * t + 0.5 * t * t * (3 - 2 * t))) {
    if (GRID[row][col].kind !== GEYSER) continue;
    sum += SMOOTH[row][col] * w;
    weight += w;
  }
  return weight ? exp(sum / weight) : 0;
}
