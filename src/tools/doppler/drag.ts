/** 図の上でつかんで動かした量を、道の上の動きに直す */
import type { Camera, V3 } from './camera';

export type XY = [x: number, y: number];

/**
 * つかんだ位置からの差だけを動きにする関数を返す。乗り物や人は実際の位置とずれて描くことがあるので、見かけの位置は使わない。
 * つかんでいる間は視点と縮尺を止めておくこと
 *
 * @param from つかんだ図の px
 * @param at つかんだものの図の中の位置。start は実際の位置 [m]、unit は 1 m の長さ
 * @param flat 地面に近い高さから見ているか。奥行きが決まらないので、道に沿ってだけ動かす
 */
export function dragger(
  cam: Camera,
  from: XY,
  { at, start, unit, flat }: { at: V3; start: XY; unit: number; flat: boolean },
): (to: XY) => XY {
  const g0 = flat ? null : cam.ground(...from);
  if (g0) {
    let last = start;
    return (to) => {
      const g = cam.ground(...to);
      /* 空へ出たら、最後の位置に留める */
      if (g) last = [start[0] + (g[0] - g0[0]) / unit, start[1] + (g[1] - g0[1]) / unit];
      return last;
    };
  }
  /* 裏側から見ると、図の右は道の左になる。道に沿って見ているときは、横の動きから位置が決まらない */
  const along = cam.right[0],
    { scale } = cam.project(at);
  return ([x]) => [
    Math.abs(along) < 0.2 || !scale ? start[0] : start[0] + (x - from[0]) / scale / unit / along,
    start[1],
  ];
}
