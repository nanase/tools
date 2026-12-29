/**
 * マイクの部品の形 [mm] を組む道具。x の負の側が正面（音が来る側）、z が高さ、膜の中心が原点。
 * 切り口の面（y = 0）から奥の半分だけを作る。手前の半分は描くときに写す（mic-view.ts）
 */
import { lathe } from '../lathe';
import { cross, type M4, unit, type V3 } from '../matrix';
import type { Item } from '../paint';
import { type P2, plate, Shape } from '../shape';

/** 部品の名前。at は指す所、to は文字を置く所で、どちらも切り口の面の x と z */
export interface Tag {
  k: string;
  at: readonly [number, number];
  to: readonly [number, number];
  /** 切り口の面からの奥行き */
  y?: number;
  /** 膜と一緒に動く向き */
  move?: 'x' | 'z';
}
/** 図に入れる範囲: 中心と、縦と横の長さ */
export interface View {
  c: V3;
  size: number;
  wide: number;
}
export interface Mic {
  items: Item[];
  tags: Tag[];
  /** 外観と断面の範囲 */
  out: View;
  cut: View;
  /** 図の中で膜が動く幅 [mm] */
  travel: number;
  /** 床の高さ */
  floor: number;
  /** 音の波を描かない範囲 x0 z0 x1 z1 */
  dead: readonly (readonly [number, number, number, number])[];
  /** 縮尺 [mm]（外観・断面） */
  bar: readonly [number, number];
}
/** モデルの z を x へ、モデルの x を z へ */
export const axle = (x = 0, z = 0): M4 => new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, x, 0, z, 1]);
export const put = (x: number, y: number, z: number): M4 =>
  new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
export const STEEL: V3 = [0.5, 0.52, 0.54],
  CUT: V3 = [0.56, 0.6, 0.64],
  DARK: V3 = [0.045, 0.048, 0.054],
  MAG: V3 = [0.2, 0.21, 0.25],
  COPPER: V3 = [0.86, 0.4, 0.17],
  GOLD: V3 = [0.95, 0.66, 0.22],
  FILM: V3 = [0.78, 0.86, 0.92],
  RUBBER: V3 = [0.03, 0.03, 0.033],
  NICKEL: V3 = [0.62, 0.6, 0.55],
  PCB: V3 = [0.02, 0.2, 0.1];
/** 金属の質感 */
export const METAL = { metal: 0.85, rough: 0.36 };
export type Look = Omit<Item, 'shape' | 'at'>;

/** 角の丸い長方形の奥の半分 */
const half = (x: number, y: number, r: number): P2[] => {
  const turn = (i: number): P2 => [r * Math.cos((i * Math.PI) / 12), r * Math.sin((i * Math.PI) / 12)],
    seven = Array.from({ length: 7 }, (_, i) => i);
  return [
    [x, 0],
    ...seven.map((i): P2 => [x - r + turn(i)[0], y - r + turn(i)[1]]),
    ...seven.map((i): P2 => [-x + r - turn(i)[1], y - r + turn(i)[0]]),
    [-x, 0],
  ];
};

export class Kit {
  readonly items: Item[] = [];
  /** 軸のまわりに回した部品 */
  turn(at: M4, prof: readonly P2[], o: Look, cap?: V3, from = 0, to = 180): this {
    const { skin, cap: face } = lathe(prof, from, to);
    this.items.push(
      { ...o, shape: skin, at },
      {
        ...o,
        mesh: 0,
        see: undefined,
        col: cap ?? o.col,
        shape: face,
        at,
        flat: true,
        rough: 0.8,
        metal: cap ? 0 : o.metal,
        glow: cap ? 0.12 : 0,
      },
    );
    return this;
  }
  /** 直方体。y0 が 0 なら切り口も塗る */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: Look, cap?: V3): this {
    const q: P2[] = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    this.items.push({ ...o, shape: plate(q, z0, z1) });
    if (y0 === 0)
      this.face(
        [
          [x0, z0],
          [x1, z0],
          [x1, z1],
          [x0, z1],
        ],
        { ...o, col: cap ?? o.col },
      );
    return this;
  }
  /** 切り口の面に置く平らな色 */
  face(p: readonly P2[], o: Look): this {
    const s = new Shape();
    for (let i = 1; i + 1 < p.length; i++)
      s.tri([p[0][0], -0.01, p[0][1]], [p[i][0], -0.01, p[i][1]], [p[i + 1][0], -0.01, p[i + 1][1]], [0, -1, 0]);
    this.items.push({ ...o, shape: s, flat: true, metal: 0, rough: 0.8, glow: 0.12, mesh: 0, see: undefined });
    return this;
  }
  /** x-y の角の丸い輪郭を z へ伸ばした殻（奥の半分）。r は角の丸み、t は厚み */
  shell(x: number, y: number, r: number, t: number, z0: number, z1: number, o: Look, cap?: V3): this {
    const a = half(x, y, r),
      b = half(x - t, y - t, Math.max(0.2, r - t));
    this.items.push({ ...o, shape: plate([...a, ...b.reverse()], z0, z1, [], true) });
    for (const s of [-1, 1])
      this.face(
        [
          [s * x, z0],
          [s * (x - t), z0],
          [s * (x - t), z1],
          [s * x, z1],
        ],
        { ...o, col: cap ?? o.col },
      );
    return this;
  }
  /** 殻のふた */
  lid(x: number, y: number, r: number, z0: number, z1: number, o: Look, cap?: V3): this {
    this.items.push({ ...o, shape: plate(half(x, y, r), z0, z1) });
    return this.face(
      [
        [-x, z0],
        [x, z0],
        [x, z1],
        [-x, z1],
      ],
      { ...o, col: cap ?? o.col },
    );
  }
  /** 折れ線に沿う細い線 */
  wire(p: readonly V3[], r: number, o: Look): this {
    const s = new Shape(),
      n = 8;
    for (const [i, b] of p.slice(1).entries()) {
      const a = p[i],
        u = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]),
        e = unit(cross(u, Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])),
        f = cross(u, e),
        /** 線の軸に直角な、k 番目の向き */
        out = (k: number): V3 => {
          const c = Math.cos((k * 2 * Math.PI) / n),
            d = Math.sin((k * 2 * Math.PI) / n);
          return [e[0] * c + f[0] * d, e[1] * c + f[1] * d, e[2] * c + f[2] * d];
        },
        at = (q: V3, k: number): V3 => {
          const v = out(k);
          return [q[0] + r * v[0], q[1] + r * v[1], q[2] + r * v[2]];
        };
      for (let k = 0; k < n; k++)
        s.quad(at(a, k), at(a, k + 1), at(b, k + 1), at(b, k), out(k), out(k + 1), out(k + 1), out(k));
    }
    this.items.push({ ...o, shape: s, solo: true });
    return this;
  }
}
/** 折れ線 (r, x) に厚みを付けた閉じた輪郭 */
export function strip(line: readonly P2[], t: number): P2[] {
  const n = line.length,
    side = (k: number): P2[] =>
      line.map((p, i) => {
        const a = line[Math.max(0, i - 1)],
          b = line[Math.min(n - 1, i + 1)],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [Math.max(0, p[0] + ((b[1] - a[1]) / l) * k), p[1] - ((b[0] - a[0]) / l) * k];
      });
  return [...side(t / 2), ...side(-t / 2).reverse()];
}
/** u = 0〜1 の n 等分の点 */
export const path = (n: number, f: (u: number) => P2): P2[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
/** 机に置くスタンド: 柱の上端 (x, z) から床 f まで */
export function stand(k: Kit, x: number, z: number, f: number, base = 48): void {
  k.turn(
    put(x, 0, 0),
    [
      [0, f + 6],
      [4, f + 6],
      [4, z],
      [0, z],
    ],
    { col: DARK, metal: 0.7, rough: 0.4 },
    [0.2, 0.21, 0.23],
  );
  k.turn(
    put(x, 0, 0),
    [
      [0, f],
      [base, f],
      [base, f + 4],
      [base - 5, f + 7],
      [7, f + 10],
      [0, f + 10],
    ],
    { col: DARK, metal: 0.5, rough: 0.45 },
    [0.16, 0.17, 0.19],
  );
}
