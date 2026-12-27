/** 部屋の床・壁・天井と、窓・カーテン・幅木 */
import { GLOW, HERE, Mesh, SHINY } from './mesh';
import { ROOM } from './room';
import { add, mul, type P3 } from './vec';

export const mix = (a: P3, b: P3, k: number): P3 => add(mul(a, 1 - k), b, k);
/** 部品ごとに決まるばらつき（0〜1） */
export const hash = (i: number, j = 0): number => {
  const x = Math.sin(i * 127.1 + j * 311.7 + 7.3) * 43758.5453;
  return x - Math.floor(x);
};
/** 点 p、向き n の面の明るさ。家具に囲まれた所ほど小さい */
export type Shade = (p: P3, n: P3) => number;

/** 右の壁の窓 */
export const WINDOW = { y0: 0.95, y1: 2.15, z0: 1.5, z1: 3.7 } as const;
const BACK: P3 = [0.33, 0.4, 0.42];
const SIDE: P3 = [0.6, 0.58, 0.53];
const CEIL: P3 = [0.7, 0.69, 0.66];
const TRIM: P3 = [0.62, 0.61, 0.57];
const CURTAIN: P3 = [0.44, 0.42, 0.36];

type Four = [P3, P3, P3, P3];
class Shell extends Mesh {
  constructor(private readonly shade: Shade) {
    super();
  }
  /** 角 o から u・v の向きに広がる面。nu × nv に分けて、点ごとに明るさを変える */
  face(o: P3, u: P3, v: P3, n: P3, nu: number, nv: number, col: P3): void {
    const at = (i: number, j: number): P3 => add(add(o, u, i / nu), v, j / nv);
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) this.tile([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], n, col);
  }
  tile(p: Four, n: P3, col: P3, shiny = false): void {
    this.quad(p, p.map((q) => mul(col, this.shade(q, n))) as Four, shiny ? SHINY : 0, n);
  }
}

/** 床板。長さと色をばらつかせる */
function floor(m: Shell): void {
  const [W, , L] = ROOM;
  const rows = 36;
  const dz = L / rows;
  for (let j = 0; j < rows; j++) {
    let x = -hash(j, 3) * 1.4;
    for (let i = 0; x < W; i++) {
      const next = x + 1.15 + 0.5 * hash(i, j);
      const a = Math.max(0, x);
      const b = Math.min(W, next);
      const col = mix([0.36, 0.225, 0.13], [0.5, 0.34, 0.21], hash(j * 7 + i, 5));
      if (b > a) m.face([a, 0, (j + 1) * dz], [b - a, 0, 0], [0, 0, -dz], [0, 1, 0], Math.ceil((b - a) / 0.25), 1, col);
      x = next;
    }
  }
}

function windows(m: Shell, day: boolean): void {
  const [W] = ROOM;
  const { y0, y1, z0, z1 } = WINDOW;
  const zc = (z0 + z1) / 2;
  const yc = (y0 + y1) / 2;
  const sky = (k: number): P3 =>
    day ? mix([1.5, 1.65, 1.75], [0.62, 1.05, 1.75], k) : mix([0.03, 0.045, 0.1], [0.012, 0.018, 0.05], k);
  const N = 6;
  for (let j = 0; j < N; j++) {
    const [a, b] = [j / N, (j + 1) / N];
    const [p, q] = [y0 + (y1 - y0) * a, y0 + (y1 - y0) * b];
    const x = W + 0.05;
    m.quad(
      [
        [x, p, z0],
        [x, p, z1],
        [x, q, z1],
        [x, q, z0],
      ],
      [sky(a), sky(a), sky(b), sky(b)],
      GLOW,
    );
  }
  for (const z of [z0, zc, z1]) m.box(HERE, [W, yc, z], [0.03, (y1 - y0) / 2 + 0.03, 0.022], TRIM, 0.005);
  for (const y of [y0, y1]) m.box(HERE, [W - 0.005, y, zc], [0.045, 0.022, (z1 - z0) / 2 + 0.04], TRIM, 0.005);
  /* 両端に寄せたカーテンと、そのカーテンレール */
  for (const a of [z0 - 0.34, z1 - 0.12]) {
    const n = 46;
    const at = (i: number, y: number): P3 => {
      const z = (0.46 * i) / n;
      return [W - 0.1 + 0.032 * Math.sin(z * 62) * (1.25 - 0.3 * y), y, a + z];
    };
    for (let i = 0; i < n; i++) m.quad([at(i, 0.72), at(i + 1, 0.72), at(i + 1, 2.24), at(i, 2.24)], CURTAIN);
  }
  m.box(HERE, [W - 0.1, 2.26, zc], [0.012, 0.012, 1.5], [0.2, 0.17, 0.14], 0.01);
}

export function shell(day: boolean, shade: Shade): Mesh {
  const m = new Shell(shade);
  const [W, H, L] = ROOM;
  floor(m);
  m.face([0, 0, 0], [W, 0, 0], [0, H, 0], [0, 0, 1], 28, 13, BACK);
  m.face([0, 0, L], [0, 0, -L], [0, H, 0], [1, 0, 0], 26, 13, SIDE);
  m.face([0, H, 0], [W, 0, 0], [0, 0, L], [0, -1, 0], 14, 14, CEIL);
  m.face([W, 0, L], [-W, 0, 0], [0, H, 0], [0, 0, -1], 12, 8, SIDE);
  /* 右の壁は、窓のまわりの 4 つに分ける */
  const { y0, y1, z0, z1 } = WINDOW;
  for (const [za, zb, ya, yb, nu, nv] of [
    [0, z0, 0, H, 7, 13],
    [z1, L, 0, H, 8, 13],
    [z0, z1, 0, y0, 10, 5],
    [z0, z1, y1, H, 10, 2],
  ])
    m.face([W, ya, za], [0, 0, zb - za], [0, yb - ya, 0], [-1, 0, 0], nu, nv, SIDE);
  m.box(HERE, [W / 2, 0.035, 0.008], [W / 2, 0.035, 0.008], TRIM, 0.003);
  for (const x of [0.008, W - 0.008]) m.box(HERE, [x, 0.035, L / 2], [0.008, 0.035, L / 2], TRIM, 0.003);
  windows(m, day);
  return m;
}
