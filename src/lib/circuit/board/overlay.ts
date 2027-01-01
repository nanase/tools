/** 立体の回路図に重ねる絵の位置と、表示の値をなめらかに動かす計算 */
import { KY, type View } from './view';

/** 回路図の座標と、基板からの高さ */
export type Pt3 = readonly [x: number, y: number, z: number];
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
