/**
 * 立体を右手前の上から見て描くための投影と、面を塗り分けた部品（SVG の文字列）。
 * X は右、Y は上、Z は手前で、箱は上・手前・右の面が見える。倒立振子（透視投影）とカルマンフィルタ（斜投影）の図で使う
 */

export type P2 = readonly [number, number];
export const f1 = (v: number): string => String(Math.round(v * 10) / 10);

export type V3 = readonly [number, number, number];

/** 点の列を閉じた折れ線にする */
export const poly = (cls: string, ps: readonly P2[]): string =>
  `<path class="${cls}" d="M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z"/>`;

/** 凸包（影の輪郭に使う） */
export function hull(ps: readonly P2[]): P2[] {
  const a = [...ps].sort((p, q) => p[0] - q[0] || p[1] - q[1]),
    half = (L: readonly P2[]) => {
      const h: P2[] = [];
      for (const p of L) {
        while (h.length > 1) {
          const [o, q] = [h[h.length - 2], h[h.length - 1]];
          if ((q[0] - o[0]) * (p[1] - o[1]) - (q[1] - o[1]) * (p[0] - o[0]) > 0) break;
          h.pop();
        }
        h.push(p);
      }
      return h.slice(0, -1);
    };
  return [...half(a), ...half(a.reverse())];
}

/** 点 p が凸多角形 ps の中にあるか */
export function inside(ps: readonly P2[], [x, y]: P2): boolean {
  const side = ps.map(([ax, ay], i) => {
    const [bx, by] = ps[(i + 1) % ps.length];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  });
  return side.every((c) => c >= 0) || side.every((c) => c <= 0);
}

/** 投影した点の上に面を組む部品。投影の式は派生する側が決める */
abstract class Solids {
  /** 点の図の座標 */
  abstract pt: (p: V3) => P2;
  /** 点 p のところでの 1 m の長さ */
  abstract scale(p: V3): number;

  quad(cls: string, ...ps: V3[]): string {
    return poly(cls, ps.map(this.pt));
  }
  /** 材質 m の箱。上（t）・手前（f）・右（r）の面 */
  box(m: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): string {
    return (
      this.quad(`${m}-r`, [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]) +
      this.quad(`${m}-t`, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]) +
      this.quad(`${m}-f`, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1])
    );
  }
  /** 2 点を結ぶ丸い棒（半径 r）。暗い側・中間・明るい筋の 3 段 */
  tube(m: string, a: V3, b: V3, r: number): string {
    const [ax, ay] = this.pt(a),
      [bx, by] = this.pt(b),
      ra = r * this.scale(a),
      rb = r * this.scale(b),
      L = Math.hypot(bx - ax, by - ay) || 1;
    let nx = -(by - ay) / L,
      ny = (bx - ax) / L;
    /* 明るい側は左上 */
    if (nx * 0.55 + ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const strip = (c: string, p: number, q: number) =>
      poly(`${m}-${c}`, [
        [ax + nx * ra * p, ay + ny * ra * p],
        [bx + nx * rb * p, by + ny * rb * p],
        [bx + nx * rb * q, by + ny * rb * q],
        [ax + nx * ra * q, ay + ny * ra * q],
      ]);
    return strip('r', -1, 1) + strip('f', -0.35, 1) + strip('t', 0.25, 0.72);
  }
  /** 手前を向く円柱（厚さは z0〜z1） */
  disc(m: string, x: number, y: number, z0: number, z1: number, r: number, n = 28): string {
    const ring = (z: number, rr = r): V3[] =>
      Array.from({ length: n }, (_, i): V3 => {
        const a = (i * 2 * Math.PI) / n;
        return [x + rr * Math.cos(a), y + rr * Math.sin(a), z];
      });
    return poly(`${m}-r`, hull([...ring(z0), ...ring(z1)].map(this.pt))) + poly(`${m}-f`, ring(z1).map(this.pt));
  }
}

/** 透視投影 */
export class View extends Solids {
  private readonly cy: number;
  private readonly sy: number;
  private readonly cp: number;
  private readonly sp: number;
  private z = 1;
  private ox = 0;
  private oy = 0;

  /** yaw は右へ回り込む角、pitch は見下ろす角 [rad]、dist は原点からの距離 [m] */
  constructor(
    yaw: number,
    pitch: number,
    private readonly dist: number,
  ) {
    super();
    this.cy = Math.cos(yaw);
    this.sy = Math.sin(yaw);
    this.cp = Math.cos(pitch);
    this.sp = Math.sin(pitch);
  }
  /** 拡大の前の投影 */
  private raw([x, y, z]: V3): P2 {
    const a = x * this.cy - z * this.sy,
      b = x * this.sy + z * this.cy,
      q = this.dist / (this.dist - (b * this.cp + y * this.sp));
    return [a * q, (y * this.cp - b * this.sp) * q];
  }
  /** ps がすべて幅 W に余白 pad で収まるよう合わせ、高さを返す */
  fit(ps: readonly V3[], W: number, pad: number, minH: number): number {
    const r = ps.map((p) => this.raw(p)),
      xs = r.map((p) => p[0]),
      ys = r.map((p) => p[1]),
      x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    this.z = (W - 2 * pad) / (x1 - x0);
    const H = Math.max(minH, (y1 - y0) * this.z + 2 * pad);
    this.ox = W / 2 - ((x0 + x1) / 2) * this.z;
    this.oy = H / 2 + ((y0 + y1) / 2) * this.z;
    return H;
  }
  pt = (p: V3): P2 => {
    const r = this.raw(p);
    return [this.ox + r[0] * this.z, this.oy - r[1] * this.z];
  };
  /** 図の点を、奥行き z の面の点へ戻す */
  plane(px: number, py: number, z = 0): P2 {
    const a = (px - this.ox) / this.z,
      c = (this.oy - py) / this.z,
      D = this.dist,
      { cy, sy, cp, sp } = this;
    /* a = (x cy − z sy) q、c = (y cp − (x sy + z cy) sp) q、q = D/(D − (x sy + z cy) cp − y sp) を x・y について解く */
    const m = [cy + (a * sy * cp) / D, (a * sp) / D, -sy * sp + (c * sy * cp) / D, cp + (c * sp) / D],
      f = 1 - (z * cy * cp) / D,
      e = [a * f + z * sy, c * f + z * cy * sp],
      det = m[0] * m[3] - m[1] * m[2];
    return [(e[0] * m[3] - m[1] * e[1]) / det, (m[0] * e[1] - m[2] * e[0]) / det];
  }
  scale(p: V3): number {
    return (this.z * this.dist) / (this.dist - ((p[0] * this.sy + p[2] * this.cy) * this.cp + p[1] * this.sp));
  }
}

/**
 * 斜投影。手前を向く面は形も寸法も変えず、奥へ 1 行くごとに右へ dx・上へ dy ずらす。1 の長さは図の 1 px で、y = 0・z = 0 が図の y0。
 * 遠近を付けないので、同じ絵をずらすだけで左右に動かせる
 */
export class Oblique extends Solids {
  constructor(
    private readonly dx: number,
    private readonly dy: number,
    private readonly y0: number,
  ) {
    super();
  }
  pt = ([x, y, z]: V3): P2 => [x - z * this.dx, this.y0 - y + z * this.dy];
  scale(): number {
    return 1;
  }
}
