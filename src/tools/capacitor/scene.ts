/** 1 つの場面: 回路の図・時間の進み・図に重ねる絵・波形 */
import type { Now } from '@lib/circuit/board/stage';
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import type { Parts } from './parts';

export interface Trace {
  name: string;
  /** CSS 変数の名前 */
  color: string;
  /** [時刻 [s], 値] */
  hist: readonly (readonly [number, number])[];
}
export interface Chart {
  title: string;
  traces: readonly Trace[];
  now: number;
  /** 横軸の長さと 1 目盛り [s]、目盛りの説明に書く長さ */
  span: number;
  tick: number;
  tickText: string;
  range: readonly [number, number];
  unit: string;
  /** 点で示す時刻と値、その横の文字 */
  mark?: { t: number; v: number; s: string } | null;
  /** 点の意味。凡例に出す */
  dot?: string;
}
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
  /** 幅 w [px] に合わせて組み立てる */
  place(w: number): void;
  /** dt [s] 進める */
  step(dt: number): void;
  /** 明るさと角度を、今の値に dt [s] の分だけ近づける */
  pose(dt: number): void;
  /** 回路図の上に描く */
  over?(g: G, v: View, w: number): void;
  charts(): readonly Chart[];
  /** 図の部品 k を押した */
  press(k: string): void;
}
