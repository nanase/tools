/** 三角形の並び。1 頂点は位置 3・法線 3・色 3・材質 1・画面の座標 2 の 12 個の数 */
import { add, cross, mul, type P3, sub, unit } from './vec';

/** 1 頂点の数 */
export const FLOATS = 12;
/** 材質 */
export const PLAIN = 0;
/** 自分で光る */
export const GLOW = 1;
/** テレビの画面 */
export const SCREEN = 2;
/** つやがある */
export const SHINY = 3;
type Kind = typeof PLAIN | typeof GLOW | typeof SCREEN | typeof SHINY;

/** 部品の中の点を、部屋の点に移す */
export type Place = (x: number, y: number, z: number) => P3;
export const HERE: Place = (x, y, z) => [x, y, z];
/** 原点を c に置き、縦の軸のまわりに yaw だけ回す */
export const at = (c: P3, yaw = 0): Place => {
  const s = Math.sin(yaw);
  const k = Math.cos(yaw);
  return (x, y, z) => [c[0] + x * k - z * s, c[1] + y, c[2] + x * s + z * k];
};

type Four = readonly [P3, P3, P3, P3];
const four = (v: P3 | Four): Four => (typeof v[0] === 'number' ? [v, v, v, v] : v) as Four;
/** 4 点の画面の座標 */
const UV = [
  [0, 1],
  [1, 1],
  [1, 0],
  [0, 0],
] as const;

interface Post {
  /** 下と上の半径 */
  r: readonly [number, number];
  /** 下と上の高さ */
  y: readonly [number, number];
  /** 円を何角形で表すか */
  n: number;
  k?: Kind;
  /** 上のふたを付けない */
  open?: boolean;
}

export class Mesh {
  readonly d: number[] = [];

  private vert(p: P3, n: P3, c: P3, k: Kind, u = 0, v = 0): void {
    this.d.push(...p, ...n, ...c, k, u, v);
  }

  /** 4 点の面。n を省くと並びから求める */
  quad(p: Four, col: P3 | Four, k: Kind = PLAIN, n?: P3 | Four): void {
    const N = four(n ?? unit(cross(sub(p[1], p[0]), sub(p[2], p[0]))));
    const C = four(col);
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(p[i], N[i], C[i], k, ...UV[i]);
  }
  /** 平らな多角形 */
  flat(p: readonly P3[], col: P3, k: Kind = PLAIN): void {
    const n = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    for (let i = 1; i < p.length - 1; i++) for (const q of [p[0], p[i], p[i + 1]]) this.vert(q, n, col, k);
  }

  /** 角を r で丸めた箱。c は q の中での中央、h は半分の大きさ、seg は丸みの分け方 */
  box(q: Place, c: P3, h: P3, col: P3, r = 0, k: Kind = PLAIN, seg = r < 0.007 ? 1 : 2): void {
    const o = q(0, 0, 0);
    const R = Math.min(r, ...h);
    /* 端に寄せた目盛り */
    const marks = (m: number): number[] => {
      if (!R) return [-m, m];
      const L = Array.from({ length: seg + 1 }, (_, i) => R * (1 - Math.cos((i / seg) * Math.PI * 0.5)) - m);
      return [...L, ...L.map((v) => -v).reverse()];
    };
    for (let ax = 0; ax < 3; ax++)
      for (const s of [-1, 1]) {
        const [a, b] = [(ax + 1) % 3, (ax + 2) % 3];
        const [A, B] = [marks(h[a]), marks(h[b])];
        /** 面の点と法線。丸みの中心から R だけ離す */
        const point = (i: number, j: number): [P3, P3] => {
          const e: P3 = [0, 0, 0];
          e[ax] = s * h[ax];
          e[a] = A[i];
          e[b] = B[j];
          if (!R) {
            const n: P3 = [0, 0, 0];
            n[ax] = s;
            return [e, n];
          }
          const m = e.map((v, t) => Math.max(R - h[t], Math.min(h[t] - R, v))) as P3;
          const n = unit(sub(e, m));
          return [add(m, n, R), n];
        };
        for (let i = 0; i < A.length - 1; i++)
          for (let j = 0; j < B.length - 1; j++) {
            const P = [point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)];
            if (s < 0) P.reverse();
            this.quad(
              P.map(([p]) => q(...add(c, p))) as unknown as Four,
              col,
              k,
              P.map(([, n]) => sub(q(...n), o)) as unknown as Four,
            );
          }
      }
  }

  /** 縦の円柱か円すい台。(x, z) は q の中での中心 */
  post(q: Place, [x, z]: readonly [number, number], col: P3, { r, y, n, k = PLAIN, open = false }: Post): void {
    const o = q(0, 0, 0);
    const dir = (t: number): P3 => sub(q(Math.cos(t), 0, Math.sin(t)), o);
    const point = (t: number, i: 0 | 1): P3 => add(q(x, y[i], z), mul(dir(t), r[i]));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      const b = ((i + 1) / n) * 2 * Math.PI;
      const [u, v] = [dir(a), dir(b)];
      this.quad([point(b, 0), point(a, 0), point(a, 1), point(b, 1)], col, k, [v, u, u, v]);
      if (!open) this.flat([q(x, y[1], z), point(b, 1), point(a, 1)], col, k);
    }
  }
}
