/** 1 つの場面: 回路の図・時間の進み・図に重ねる絵・グラフ */

import type { Branch } from '@lib/circuit/board/segments';
import type { Now } from '@lib/circuit/board/stage';
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import type { Pt } from '@lib/circuit/parts';
import type { Parts } from './parts';

export interface Trace {
  /** 凡例の名前。線が 1 本なら空 */
  name: string;
  /** CSS 変数の名前 */
  color: string;
  /** [時刻 [s], 値] */
  hist: readonly (readonly [number, number])[];
}
/** グラフの横線 [値, 名前, 名前を線の下に書くか] */
export type Level = readonly [number, string, boolean?];
/** 右端が今の波形 */
export interface Wave {
  kind: 'wave';
  title: string;
  traces: readonly Trace[];
  now: number;
  /** 横軸の長さと 1 目盛り [s]、目盛りの説明に書く長さ */
  span: number;
  tick: number;
  tickText: string;
  range: readonly [number, number];
  unit: string;
  rule?: Level;
}
/** 2 つの量の関係 */
export interface Curve {
  kind: 'xy';
  title: string;
  x: readonly [number, number];
  y: readonly [number, number];
  xu: string;
  yu: string;
  pts: readonly (readonly [number, number])[];
  /** 今の値 */
  dot: readonly [number, number];
  rule?: Level;
}
export type Chart = Wave | Curve;
/** 組み立てた回路図と、毎フレーム渡す値 */
export interface Built {
  kit: Parts;
  /** 線の名前 → 電圧 [V] */
  volts: () => Record<string, number>;
  /** 経路の名前 → 始めから通った電荷 [C]。電流の流れない経路は null */
  moved: () => NonNullable<Now['q']>;
  /** 線の色の端の電圧 [V] */
  vmax: number;
  /** 文字の id → 中身 */
  texts: () => Record<string, string>;
}
export interface Scene {
  /** 回路図の高さと、拡大図も含めた高さ [px] */
  readonly top: number;
  readonly h: number;
  readonly frame: Frame;
  readonly built: Built | null;
  /** 1 C で粒が進む長さ [回路図の単位] */
  readonly gain: number;
  /** 再生速度の表示 */
  readonly rate: string;
  /** 部品の明るさ・隠す部品・回す角度 */
  readonly lit: Record<string, number>;
  readonly off: readonly string[];
  readonly turn: Record<string, number>;
  /** 時間で変わる場面か。一時停止を出す */
  readonly live: boolean;
  /** 幅 w [px] に合わせて組み立てる */
  place(w: number): void;
  /** dt [s] 進める */
  step(dt: number): void;
  /** 明るさと角度を、今の値に dt [s] の分だけ近づける */
  pose(dt: number): void;
  /** 回路図の上に描く */
  over?(g: G, v: View, w: number): void;
  charts(): readonly Chart[];
}
/** 電流の値の色 */
export const AMP = '#ffd84a';
/** 粒の通り道 */
export const br = (k: string, ...p: Pt[][]): Branch => ({ k, p });
/** 図の大きさ w × h [px] に、回路図の上の端 up から下の端 sy までを収める */
export function frameOf(wide: boolean, w: number, h: number, sy: number, up = 0): Frame {
  const W = wide ? 584.8 : 340,
    hh = Math.max((sy - up) / 2, ((W / 2 + 8) * h) / w),
    hw = (hh * w) / h,
    [cx, cy] = [W / 2, (sy + up) / 2];
  return {
    cx,
    cy,
    hw,
    hh,
    fit: [0, up + 4, W, sy - 4],
    board: [cx - hw - 60, cy - hh - 40, cx + hw + 60, cy + hh + 60],
    least: 0.66,
  };
}
/** 世界の座標の点を、幅 w [px] の図の上の px へ */
export function at3(v: View, w: number, x: number, Y: number, z: number): [number, number] {
  const [a, b] = v.at(x, Y, z),
    s = w / (2 * v.f.hw);
  return [a * s, b * s];
}
