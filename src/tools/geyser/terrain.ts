/** 地面の形と、林の木・見物の人の置き場所 */
import { parkMiller } from '@lib/num/rng';

/** 地面の高さ [m]。口のまわりは、湯の花が積もった丘になっている */
export function groundAt(x: number, y: number): number {
  const r = Math.hypot(x, y * 1.05);
  return (
    -3.1 +
    2.5 * Math.exp(-((r / 13) ** 2)) +
    0.6 * Math.exp(-((r / 3.2) ** 2)) +
    0.16 * Math.sin(x * 0.5 + 1.3) * Math.sin(y * 0.43) * Math.min(1, r / 8) +
    0.5 * Math.min(1, Math.max(0, (y - 42) / 30)) * (1 + Math.sin(x * 0.07))
  );
}

/** -1〜1 を、中ほどほど細かい刻みにする */
const fine = (u: number, k: number): number => Math.sinh(u * k) / Math.sinh(k);
const XS = Array.from({ length: 141 }, (_, i) => fine((i - 70) / 70, 4.2) * 170),
  YS = Array.from({ length: 71 }, (_, j) => fine(j / 70, 4) * 200);

/** 地面の頂点（位置と法線）と、三角形の番号 */
export function groundMesh(): { data: Float32Array; index: Uint32Array } {
  const data: number[] = [],
    index: number[] = [],
    e = 0.05,
    w = XS.length;
  for (const y of YS)
    for (const x of XS) {
      const nx = (groundAt(x - e, y) - groundAt(x + e, y)) / (2 * e),
        ny = (groundAt(x, y - e) - groundAt(x, y + e)) / (2 * e),
        l = Math.hypot(nx, ny, 1);
      data.push(x, y, groundAt(x, y), nx / l, ny / l, 1 / l);
    }
  for (let j = 0; j < YS.length - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const a = j * w + i;
      index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  return { data: new Float32Array(data), index: new Uint32Array(index) };
}

/** 切り口の面。地面の縁と深さ 60 m を結ぶ、続いた三角形の頂点 */
export const cutMesh = (): Float32Array => new Float32Array(XS.flatMap((x) => [x, 0, groundAt(x, 0), x, 0, -60]));

/** 木と人の板 1 枚の数の個数。位置 3・高さ・種類（0 木、1 人）・幅の割合・個体の値 */
export const BOARD_FLOATS = 7;
export function boards(): Float32Array {
  const rnd = parkMiller(11),
    out: number[][] = [];
  for (let i = 0; i < 620; i++) {
    const y = 48 + 105 * rnd() ** 1.3,
      x = (rnd() * 2 - 1) * (62 + y * 0.95);
    if (Math.hypot(x, y) < 47) continue;
    out.push([x, y, groundAt(x, y) - 0.3, 8 + 8 * rnd() + (y > 90 ? 2 : 0), 0, 0.13 + 0.05 * rnd(), rnd()]);
  }
  for (let i = 0; i < 85; i++) {
    const a = 0.16 + 2.82 * rnd(),
      r = 37 + 1.1 * rnd(),
      x = Math.cos(a) * r,
      y = Math.sin(a) * r;
    out.push([x, y, groundAt(x, y) + 0.1, 1.6 + 0.25 * rnd(), 1, 0.2, rnd()]);
  }
  return new Float32Array(out.sort((a, b) => b[1] - a[1]).flat());
}
