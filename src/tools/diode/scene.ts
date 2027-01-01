/** 1 つの場面: 基板の図・時間の進み・重ねる絵・グラフ 2 枚 */
import type { Frame, View } from '@lib/circuit/board/view';
import type { G } from '@lib/circuit/carrier';
import type { Open } from '@lib/circuit/charts';
import type { Built } from './boards';

export interface Chart {
  title: string;
  /** 凡例: 名前と CSS 変数の色 */
  keys: readonly (readonly [string, string])[];
  draw: (o: Open) => void;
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
  /** 幅 w [px] に合わせて組み立てる */
  place(w: number): void;
  /** 画面の時間で dt [s] 進める */
  step(dt: number): void;
  /** 条件が変わった後の、落ち着いた所まで進める */
  settle(): void;
  /** 基板の図の上に重ねる絵 */
  over(g: G, v: View, w: number): void;
  charts(): readonly [Chart, Chart];
  /** 図の中の部品 k を押した */
  press(k: string): void;
}
