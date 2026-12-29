/** 1 つの場面: 基板の図・時間の進み・重ねる絵・グラフ 2 枚 */
import type { Frame, View } from '@lib/circuit/board/view';
import { KY } from '@lib/circuit/board/view';
import type { Built, Pt3 } from './boards';
import type { Open } from './charts';
import type { G } from './paint';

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
/** 回路図の点を、幅 w [px] の図の上の px へ */
export function pxOf(v: View, w: number, [x, y, z]: Pt3): [number, number] {
  const [a, b] = v.at(x, y * KY, z),
    s = w / (2 * v.f.hw);
  return [a * s, b * s];
}
/** 角度・明るさなど、ゆっくり追いつく値。rate は 1 秒あたりの速さ */
export function chase(from: number | undefined, to: number, dt: number, rate: number): number {
  const a = from ?? to;
  return Math.abs(to - a) < 0.004 ? to : a + (to - a) * Math.min(1, dt * rate);
}
