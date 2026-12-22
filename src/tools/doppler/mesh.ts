/** 三角形を集めて立体の形を作る。頂点は位置・法線・色の 9 つの数で、法線が 0 の面は光を受けずに自分の色で光る */
import type { V3 } from './camera';
import type { RGB } from './palette';

/** 形の座標を置く先の座標へ移す */
export type Put = (x: number, y: number, z: number) => V3;
export const asIs: Put = (x, y, z) => [x, y, z];
/** 上下の面の範囲 */
export type Rect = [x0: number, x1: number, y0: number, y1: number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

export class Mesh {
  readonly data: number[] = [];

  constructor(private readonly put: Put = asIs) {}

  private tri(p: V3, q: V3, r: V3, c: RGB, glow: boolean): void {
    const n = cross(sub(q, p), sub(r, p)),
      m = scale(n, glow ? 0 : 1 / (Math.hypot(...n) || 1));
    for (const s of [p, q, r]) this.data.push(...s, ...m, ...c);
  }
  private quad(a: V3, b: V3, c: V3, d: V3, col: RGB, glow: boolean): void {
    this.tri(a, b, c, col, glow);
    this.tri(a, c, d, col, glow);
  }

  /** 高さ z0 の面 low と、z1 の面 high をつなぐ六面体。見えない底の面は作らない */
  hexa(z0: number, low: Rect, z1: number, high: Rect, c: RGB, glow = false): void {
    const face = ([x0, x1, y0, y1]: Rect, z: number): V3[] => [
        this.put(x0, y0, z),
        this.put(x1, y0, z),
        this.put(x1, y1, z),
        this.put(x0, y1, z),
      ],
      b = face(low, z0),
      t = face(high, z1);
    this.quad(t[0], t[1], t[2], t[3], c, glow);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(b[i], b[j], t[j], t[i], c, glow);
    }
  }
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, c: RGB, glow = false): void {
    const r: Rect = [x0, x1, y0, y1];
    this.hexa(z0, r, z1, r, c, glow);
  }

  /** 球。tall で縦に伸ばす */
  ball(x: number, y: number, z: number, r: number, c: RGB, tall = 1, n = 12, m = 8): void {
    const at = (i: number, j: number): V3 => {
      const a = (i / n) * 2 * Math.PI,
        b = (j / m - 0.5) * Math.PI;
      return this.put(x + r * Math.cos(b) * Math.cos(a), y + r * Math.cos(b) * Math.sin(a), z + r * tall * Math.sin(b));
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) this.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), c, false);
  }

  /** p と q をつなぐ、太さ rp・rq の丸棒。n は角の数 */
  rod(p: V3, q: V3, rp: number, rq: number, c: RGB, n = 10, glow = false): void {
    const d = sub(q, p),
      w = scale(d, 1 / (Math.hypot(...d) || 1)),
      a0 = cross(w, Math.abs(w[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]),
      a = scale(a0, -1 / Math.hypot(...a0)),
      b = cross(w, a),
      at = (o: V3, r: number, i: number): V3 => {
        const g = (i / n) * 2 * Math.PI,
          ca = r * Math.cos(g),
          sa = r * Math.sin(g);
        return this.put(o[0] + a[0] * ca + b[0] * sa, o[1] + a[1] * ca + b[1] * sa, o[2] + a[2] * ca + b[2] * sa);
      };
    for (let i = 0; i < n; i++) {
      this.quad(at(p, rp, i), at(p, rp, i + 1), at(q, rq, i + 1), at(q, rq, i), c, glow);
      this.tri(this.put(...p), at(p, rp, i + 1), at(p, rp, i), c, glow);
      this.tri(this.put(...q), at(q, rq, i), at(q, rq, i + 1), c, glow);
    }
  }
}
