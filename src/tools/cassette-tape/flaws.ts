/** 送りのむらと、保管や扱いで生まれるテープの傷み。どれも位置だけで決まるので、図と音は同じ所が傷む */
import { mulberry32 } from '@lib/num/rng';
import { SPEED } from './head';

const TAU = 2 * Math.PI;

/* ---------- 回転むら ---------- */
/** むらの成分 [Hz, 割合]（リール・ベルト・クラッチ・キャプスタン・モータ。Philips Tech. Rev. 31 の図 13） */
const TURNS = [
  [0.55, 0.8],
  [3, 0.75],
  [4.6, 0.55],
  [7.5, 0.6],
  [32, 0.25],
] as const;
const RMS = Math.sqrt(TURNS.reduce((a, [, k]) => a + k * k, 0) / 2);
/** 成分 i の位相。g は何台目のデッキか */
const phase = (i: number, g: number): number => i * 1.7 + g * 2.3;
/** 時刻 t の速さのずれ（1 に対する割合）。w は実効値 [%]、top より速い成分は除く */
export const drift = (t: number, w: number, g = 0, top = Number.POSITIVE_INFINITY): number =>
  TURNS.reduce((a, [f, k], i) => a + (f > top ? 0 : k * Math.cos(TAU * f * t + phase(i, g))), 0) * (w / 100 / RMS);
/** 時刻 t に読む位置のずれ [s]（速さのずれを積み上げたもの） */
export const slip = (t: number, w: number, g = 0): number =>
  TURNS.reduce((a, [f, k], i) => a + (k * Math.sin(TAU * f * t + phase(i, g))) / (TAU * f), 0) * (w / 100 / RMS);
/** slip の上限 [s]。w は実効値 [%] */
export const slipMax = (w: number): number => TURNS.reduce((a, [f, k]) => a + k / (TAU * f), 0) * (w / 100 / RMS);

/* ---------- はがれとしわ ---------- */
type Flaw = 'drop' | 'fold';
export interface Spot {
  /** 真ん中 [s]・半分の幅 [s]・深さ（0〜1） */
  at: number;
  w: number;
  deep: number;
  /** トラックの幅の中の位置（0〜1） */
  y: number;
  seed: number;
}
/** この長さ [s] ごとに、傷みがあるかを乱数で決める */
const CELL = 0.25,
  /** 傷みの長さの上限 [s] */
  REACH = 0.2;
const SEED: Record<Flaw, number> = { drop: 11, fold: 77777 };
/** t0〜t1 [s] にかかる傷み。rate は 1 分あたりの数。増やしても、前からある傷みの場所は動かない */
export function spots(kind: Flaw, rate: number, t0: number, t1: number): Spot[] {
  const out: Spot[] = [];
  if (rate <= 0) return out;
  for (let i = Math.floor((t0 - REACH) / CELL); i <= (t1 + REACH) / CELL; i++) {
    const r = mulberry32(Math.imul(i, 0x9e3779b1) + SEED[kind]);
    if (r() > (rate / 60) * CELL) continue;
    const at = (i + r()) * CELL,
      wide = r(),
      deep = r();
    out.push({
      at,
      w: kind === 'drop' ? 0.006 + 0.05 * wide ** 2 : 0.02 + 0.03 * wide,
      deep: kind === 'drop' ? 0.6 + 0.4 * deep : 0.75 + 0.25 * deep,
      y: r(),
      seed: r(),
    });
  }
  return out;
}
/** しわの所で、テープがヘッドから浮く高さの割合 */
export const lift = (s: Spot, t: number): number => {
  const u = (t - s.at) / s.w;
  return Math.abs(u) >= 1 ? 0 : (1 - u * u) * (0.55 + 0.45 * Math.cos(u * 7 + s.seed * 6)) * s.deep;
};
/** はがれた所で、失われる磁気の割合 */
export const hole = (s: Spot, t: number): number => {
  const u = Math.abs((t - s.at) / s.w);
  return u >= 1 ? 0 : s.deep * Math.min(1, (1 - u) * 4);
};
/** はがれ s が、チャンネル ch の通り道にかかるか */
export const onTrack = (s: Spot, ch: number): boolean => Math.abs(s.y - (ch ? 0.75 : 0.25)) < 0.42;

/* ---------- 転写 ---------- */
/** 磁性体の層と、フィルムの厚さ [µm]（C90。Fox C90 の仕様書） */
export const COAT = 5;
export const FILM = 8;
/** 巻いたテープの、1 周の長さを通る時間 [s]。巻きの半径は 18 mm */
export const LAP = (TAU * 18) / SPEED;
/** 周波数 f の音が隣の層へ移る割合。テープの厚さの 2π 倍の波長でいちばん強い（3M の技術資料） */
export const printed = (f: number): number => {
  const k = (TAU * f * (COAT + FILM)) / (SPEED * 1000);
  return k * Math.exp(1 - k);
};
/** 外側の層への転写（本来の音より先に聞こえる）の、内側の層への転写に対する割合。仮の値 */
export const AHEAD = 0.7;

/* ---------- 粒のばらつき ---------- */
/** 乱数をまとめて作る長さ [サンプル] */
const BLOCK = 256;
/** from から n サンプルの、実効値 1 の雑音。同じ位置なら、どこから作っても同じ値になる */
export function grains(from: number, n: number, seed: number): Float32Array {
  const out = new Float32Array(n),
    k = Math.sqrt(12);
  for (let b = Math.floor(from / BLOCK); b * BLOCK < from + n; b++) {
    const r = mulberry32(Math.imul(b, 0x9e3779b1) ^ Math.imul(seed + 1, 0x85ebca6b));
    for (let i = b * BLOCK - from; i < (b + 1) * BLOCK - from; i++) {
      const v = (r() - 0.5) * k;
      if (i >= 0 && i < n) out[i] = v;
    }
  }
  return out;
}
