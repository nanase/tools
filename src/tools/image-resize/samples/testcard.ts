/**
 * テストカード: 放送のテストカードの並び。中央に円いゾーンプレート、四隅にジーメンススター、
 * 上にカラーバー、下に細かさの違う縞、左に色の違う斜めの縁、右に明るさの階段
 */
import type { Img } from '../resample';
import { type Col, paint } from './paint';

const BARS: readonly Col[] = [
  [0.75, 0.75, 0.75],
  [0.75, 0.75, 0.03],
  [0.03, 0.75, 0.75],
  [0.03, 0.75, 0.06],
  [0.75, 0.05, 0.75],
  [0.75, 0.05, 0.05],
  [0.05, 0.08, 0.75],
];
const EDGE: readonly Col[] = [
  [0.86, 0.13, 0.1],
  [0.12, 0.3, 0.86],
  [0.96, 0.8, 0.14],
  [0.08, 0.58, 0.26],
];
/** 縞の 1 本の太さ（画素） */
const PITCH = [8, 5, 4, 3, 2, 1];
const g = (v: number): Col => [v, v, v];

export function genTestCard(): Img {
  return paint(
    768,
    512,
    (x, y) => {
      const a = x - 384,
        b = y - 256,
        r = Math.hypot(a, b);
      if (r < 246) {
        if (r > 242) return g(0.97);
        /* 縞の細かさは中心からの距離に比例し、半径 128 で 1 画素おきになる */
        if (r < 126) return g(0.5 + 0.48 * Math.min(1, (126 - r) / 8) * Math.cos((Math.PI * r * r) / 256));
        if (r < 129) return g(0.97);
        if (y < 128) {
          if (y < 56) {
            /* 上の端: 黒地に細い白の線 */
            const u = Math.abs(a);
            return g(y > 53 || (y > 28 && y < 44 && u % 12 < 1 && u < 112) || Math.abs(y - 44) < 0.6 ? 0.97 : 0.04);
          }
          return BARS[Math.min(6, Math.max(0, Math.floor((a + 217) / 62)))];
        }
        if (y > 384) {
          if (y > 456) {
            if (y < 459) return g(0.97);
            /* 下の端: 赤と黄のくさび */
            return Math.abs(a) < (512 - y) * 0.9 ? [0.93, 0.76, 0.12] : [0.62, 0.08, 0.08];
          }
          const u = a + 216,
            i = Math.min(5, Math.max(0, Math.floor(u / 72))),
            v = u - i * 72;
          return i > 0 && v < 4 ? g(0.96) : g(Math.floor(v / PITCH[i]) % 2 ? 0.96 : 0.05);
        }
        if (a < 0) return EDGE[(Math.floor((a + b * 0.6) / 22) + 400) % 4];
        return g(((Math.floor((y - 128) / 25.6) + 0) / 9) * 0.94 + 0.03);
      }
      /* 四隅の星 */
      const p = Math.abs(a) - 306,
        q = Math.abs(b) - 178,
        s = Math.hypot(p, q);
      if (s < 58)
        return s > 55 ? g(0.97) : g(Math.sin(18 * Math.atan2(b < 0 ? -q : q, a < 0 ? -p : p)) > 0 ? 0.05 : 0.95);
      /* 縁の白黒の刻みと、灰色の地の格子 */
      if (x < 12 || x >= 756 || y < 12 || y >= 500)
        return g((Math.floor((x + 0) / 32) + Math.floor(y / 32)) % 2 ? 0.96 : 0.05);
      const gx = Math.abs(((a + 1600) % 32) - 16),
        gy = Math.abs(((b + 1600) % 32) - 16);
      return gx > 15.3 || gy > 15.3 ? g(0.93) : g(0.46);
    },
    3,
  );
}
