/** 1 つの場面: 基板の図・時間の進み・重ねる絵・グラフ 2 枚 */
import type { Pt3 } from '@lib/circuit/board/overlay';
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import type { Open } from '@lib/circuit/charts';
import type { Mode } from './bjt';
import type { Parts } from './parts';

export interface Chart {
  title: string;
  /** 凡例: 名前と CSS 変数の色 */
  keys: readonly (readonly [string, string])[];
  draw: (o: Open) => void;
}
/** 組み立てた図と、毎フレームの値 */
export interface Built {
  kit: Parts;
  /** 線の名前 → 電圧 [V] */
  volts: () => Record<string, number>;
  /** 通り道の名前 → 電流 [A] */
  amps: () => Record<string, number>;
  /** 色をいちばん濃くする電圧 [V] */
  vmax: number;
  /** 文字の id → 文字 */
  texts: () => Record<string, string>;
  /** 音の出る位置 */
  ear?: Pt3;
}
/** トランジスタの状態と、その説明 */
export interface State {
  mode: Mode;
  text: string;
}
export interface Scene {
  /** 基板の図の高さと、図の全体の高さ [px] */
  readonly top: number;
  readonly h: number;
  readonly frame: Frame;
  readonly built: Built | null;
  /** 粒の速さを決める、上限とみなす電流 [A] */
  readonly full: number;
  /** 時間で変わるか。変わる場面にだけ、一時停止と再生の速さを出す */
  readonly live: boolean;
  readonly rate: string;
  /** 部品の明るさ・隠す部品・部品の角度 */
  readonly lit: Record<string, number>;
  readonly off: readonly string[];
  readonly turn: Record<string, number>;
  /** 状態を 1 つに決められない場面では null */
  readonly state: State | null;
  /** 幅 w [px] に合わせて組み立てる */
  place(w: number): void;
  /** 画面の時間で dt [s] 進める */
  step(dt: number): void;
  /** 条件が変わった後の、落ち着いた所まで進める */
  settle(): void;
  /** 基板の図の上に重ねる絵 */
  over(g: G, v: View, w: number): void;
  charts(): readonly [Chart, Chart];
}
