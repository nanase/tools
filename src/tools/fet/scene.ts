/** 1 つの場面: 基板の図・時間の進み・重ねる絵・グラフ */
import type { Pt3 } from '@lib/circuit/board/overlay';
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import type { Open } from '@lib/circuit/charts';
import type { Mode } from './mos';
import type { Parts } from './parts';

/** グラフ 1 枚。keys は線の名前と色 */
export interface Chart {
  title: string;
  keys: readonly (readonly [string, string])[];
  draw: (o: Open) => void;
}
/** 基板に並べた図と、配線の名前ごとの値 */
export interface Built {
  kit: Parts;
  /** 電圧 [V]・電流 [A] */
  volts: () => Record<string, number>;
  amps: () => Record<string, number>;
  /** 配線の色がいちばん明るくなる電圧 [V] */
  vmax: number;
  /** 図の中の文字 */
  texts: () => Record<string, string>;
  /** 音の輪が広がるイヤホンの位置 */
  ear?: Pt3;
}
/** 図の下に出す状態。領域を示さない場面では mode が null */
export interface State {
  mode: Mode | null;
  text: string;
}
export interface Scene {
  /** 立体の図の高さと、断面を含めた図の高さ [px] */
  readonly top: number;
  readonly h: number;
  readonly frame: Frame;
  readonly built: Built | null;
  /** 粒の速さの基準にする電流 [A] */
  readonly full: number;
  /** 時間で変わるので、一時停止のボタンを出すか */
  readonly live: boolean;
  /** 見せる速さの説明。狭い幅では区切りごとに折り返す */
  readonly rate: readonly string[];
  /** 部品の明るさ・隠す部品・部品の角度 */
  readonly lit: Record<string, number>;
  readonly off: readonly string[];
  readonly turn: Record<string, number>;
  readonly state: State | null;
  /** 図を幅 w [px] で組み立てる */
  place(w: number): void;
  /** dt [s] 進める */
  step(dt: number): void;
  /** 変化の途中を省き、落ち着いた状態にする */
  settle(): void;
  /** 立体の図の上と下に重ねる絵 */
  over(g: G, v: View, w: number): void;
  charts(): readonly Chart[];
}
