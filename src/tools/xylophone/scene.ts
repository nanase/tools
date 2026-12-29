/** 楽器の全体の立体: 板・共鳴管・台・ばち。x は低い音から高い音へ、y は上、z は手前 [mm] */
import { dirOf, ident, look, type M4, move, mul, norm, type P3, persp, Solid } from '@lib/gfx/solid';
import { isBlack } from '@lib/music/note';
import { at, type MatId, NE } from './bar';
import { type Bar, barOf, type Kind, type KindId, whites } from './kinds';
import { type Mat, type Part, StageGL } from './stage-gl';
import type { Mallet } from './tone';

export interface Slot {
  bar: Bar;
  x: number;
  y: number;
  z: number;
  /** 板の半分の長さと幅 [mm] */
  hl: number;
  hw: number;
  /** 奥の列（ピアノの黒鍵に当たる板）か */
  acc: boolean;
}
/** 隣の板とのすき間と、奥の列を高くする量 [mm] */
const GAP = 7,
  UP = 16;
/** 板の中央の奥行きの位置 [mm]。2 列の間のすき間を、板の長さによらず同じにする */
const depth = (acc: boolean, hl: number): number => (acc ? -hl : hl) + 6;
/** 板を並べる。bars は低い音からの板。左右の位置は板の幅で決まり、長さを変えた板は外側へ伸び縮みする */
export function layout(k: Kind, bars?: readonly Bar[]): Slot[] {
  const xs = new Map<number, number>();
  let x = 0;
  for (const n of whites(k)) {
    const w = barOf(k, n).b * 1e3;
    xs.set(n, x + w / 2);
    x += w + GAP;
  }
  const mid = (x - GAP) / 2,
    out: Slot[] = [];
  for (let n = k.lo; n <= k.hi; n++) {
    const bar = bars?.[n - k.lo] ?? barOf(k, n),
      acc = isBlack(n),
      hl = bar.L * 500,
      a = xs.get(acc ? n - 1 : n) ?? 0,
      b = xs.get(acc ? n + 1 : n) ?? 0;
    out.push({ bar, x: (a + b) / 2 - mid, y: acc ? UP : 0, z: depth(acc, hl), hl, hw: bar.b * 500, acc });
  }
  return out;
}
/** 裏を削った板。角を少し落とす */
function plank({ hl, hw: w, bar: { h, h0 } }: Slot): Solid {
  const o = new Solid(),
    e = 1.6,
    /** 長さの向きの分け方。揺れの計算の要素 2 つ分ずつ */
    N = 2 * NE,
    z = (i: number): number => -hl + (2 * hl * i) / N,
    d = (i: number): number => -h[Math.abs(i - NE)] * 1e3;
  for (let i = 0; i < N; i += 2) {
    const a = z(i),
      b = z(i + 2),
      p = d(i),
      q = d(i + 2);
    o.quad([-w + e, 0, b], [w - e, 0, b], [w - e, 0, a], [-w + e, 0, a]);
    o.quad([w - e, 0, b], [w, -e, b], [w, -e, a], [w - e, 0, a]);
    o.quad([-w, -e, b], [-w + e, 0, b], [-w + e, 0, a], [-w, -e, a]);
    o.quad([w, -e, b], [w, q, b], [w, p, a], [w, -e, a]);
    o.quad([-w, -e, a], [-w, p, a], [-w, q, b], [-w, -e, b]);
    o.quad([-w, p, a], [w, p, a], [w, q, b], [-w, q, b]);
  }
  for (const f of [1, -1]) {
    const y = -h0 * 1e3,
      zz = f * hl,
      c: P3[] = [
        [-w, y, zz],
        [w, y, zz],
        [w, -e, zz],
        [w - e, 0, zz],
        [-w + e, 0, zz],
        [-w, -e, zz],
      ];
    if (f < 0) c.reverse();
    for (let i = 1; i < 5; i++) o.tri(c[0], c[i], c[i + 1]);
  }
  return o;
}
const up = (u: number, v: number, w: number): P3 => [u, w, -v];
/** 管の長さ [mm]。閉じた管の 4 分の 1 波長から、口の補正を引く */
export const tubeLen = (f: number, r: number): number => (343e3 / f) * 0.25 - 0.61 * r;

const BARMAT: Record<MatId, Mat> = {
  wood: { c: [0.2, 0.05, 0.024], metal: 0, rough: 0.3, kind: 1 },
  alu: { c: [0.9, 0.9, 0.87], metal: 1, rough: 0.4, kind: 2 },
  steel: { c: [0.56, 0.63, 0.73], metal: 1, rough: 0.2, kind: 2 },
  glass: { c: [0.3, 0.55, 0.58], metal: 0.25, rough: 0.08 },
};
const SILVER: Mat = { c: [0.55, 0.57, 0.6], metal: 0.55, rough: 0.33, kind: 3 };
const TUBE: Record<KindId, Mat> = {
  xylo: SILVER,
  marimba: { c: [0.66, 0.44, 0.17], metal: 0.55, rough: 0.33, kind: 3 },
  vibes: SILVER,
  glock: SILVER,
};
const FRAME: Mat = { c: [0.16, 0.085, 0.045], metal: 0, rough: 0.5, kind: 4 };
const DARK: Mat = { c: [0.05, 0.052, 0.056], metal: 0, rough: 0.6 };
const SHAFT: Mat = { c: [0.72, 0.5, 0.25], metal: 0, rough: 0.45 };

/** ばちの頭の下の端の位置と、柄の左右の傾き */
export interface Swing {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
/** 視野の角度の半分 [rad] と、見下ろす角度 [rad] */
const HALF = 0.17,
  PITCH = 0.5;
export class Stage {
  private readonly gl: StageGL;
  slots: Slot[] = [];
  private kind: Kind | null = null;
  private fixed: Part[] = [];
  private tubes: Part[] = [];
  private bars: Part[] = [];
  /** 楽器の左右の幅 [mm] */
  span = 1000;
  /** 見ている範囲の中央と幅 [mm] */
  cx = 0;
  wide = 1000;
  tube = true;
  private w = 1;
  private h = 1;
  private vp: M4 = ident();
  private eye: P3 = [0, 0, 1000];
  constructor(cv: HTMLCanvasElement) {
    this.gl = new StageGL(cv);
  }
  async init(): Promise<void> {
    await this.gl.init();
    this.gl.mesh('ball', new Solid().lathe(ball(), 28, up, dirOf(up)));
    const rod = new Solid().lathe(
      [
        [0, 1],
        [1, 1],
      ],
      14,
      (u, v, w) => [u, v, w],
    );
    this.gl.mesh('rod', rod);
  }
  load(k: Kind, bars: readonly Bar[]): void {
    this.kind = k;
    this.slots = layout(k, bars);
    const { gl, slots } = this,
      last = slots[slots.length - 1];
    this.span = last.x + last.hw - (slots[0].x - slots[0].hw);
    gl.shade(this.span / 2 + 160, slots[0].hl * 1.5 + 260);
    this.bars = slots.map((s, i) => {
      gl.mesh(`b${i}`, plank(s));
      return {
        mesh: `b${i}`,
        mat: { ...BARMAT[s.bar.mat.id] },
        at: move(s.x, s.y, s.z),
        half: s.hl,
        seed: ((i * 0.618) % 1) + 0.1,
      };
    });
    this.tubes = k.tube ? slots.map((s, i) => this.pipe(s, i, TUBE[k.id])) : [];
    this.frame();
  }
  /** 板 i を作り替える。支える台はもとのまま */
  swap(i: number, bar: Bar): void {
    const s = this.slots[i];
    s.bar = bar;
    s.hl = bar.L * 500;
    s.z = depth(s.acc, s.hl);
    this.bars[i].at = move(s.x, s.y, s.z);
    this.gl.mesh(`b${i}`, plank(s));
    this.bars[i].half = s.hl;
    this.bars[i].mat = { ...BARMAT[bar.mat.id] };
  }
  private pipe(s: Slot, i: number, mat: Mat): Part {
    const r = Math.min(24, s.hw * 0.86),
      L = Math.max(14, tubeLen(s.bar.f0, r));
    this.gl.mesh(
      `t${i}`,
      new Solid().lathe(
        [
          [-L, 0],
          [-L, r],
          [0, r],
          [0, r - 1.8],
          [-L * 0.96, r - 1.8],
        ],
        24,
        up,
        dirOf(up),
      ),
    );
    return { mesh: `t${i}`, mat, at: move(s.x, s.y - s.bar.h0 * 1e3 - 9, s.z) };
  }
  /** 板を支える 4 本の台と、両端の板 */
  private frame(): void {
    const { slots, gl } = this,
      first = slots[0],
      last = slots[slots.length - 1],
      s = new Solid(),
      p = new Solid(),
      x0 = first.x - first.hw - 14,
      x1 = last.x + last.hw + 14,
      w = 7;
    for (const acc of [false, true]) {
      const g = slots.filter((q) => q.acc === acc),
        a = g[0],
        b = g[g.length - 1],
        t = a.y - a.bar.h0 * 1e3 - 5,
        y = t - 22;
      for (const sg of [-1, 1]) {
        const z0 = a.z + sg * a.hl * 0.55,
          k = (b.z + sg * b.hl * 0.55 - z0) / (b.x - a.x),
          za = z0 + k * (x0 - a.x),
          zb = z0 + k * (x1 - a.x);
        s.quad([x0, t, za + w], [x1, t, zb + w], [x1, t, zb - w], [x0, t, za - w]);
        s.quad([x0, y, za + w], [x1, y, zb + w], [x1, t, zb + w], [x0, t, za + w]);
        s.quad([x1, y, zb - w], [x0, y, za - w], [x0, t, za - w], [x1, t, zb - w]);
        for (const q of g) {
          const zz = z0 + k * (q.x + q.hw - a.x);
          p.box(q.x + q.hw + 1.6, q.x + q.hw + 5, t, a.y - 4, zz - 1.7, zz + 1.7);
        }
      }
    }
    for (const [q, e] of [
      [first, -1],
      [last, 1],
    ] as const) {
      const x = q.x + e * (q.hw + 20);
      s.box(x - 9, x + 9, -46, 6, -q.hl * 2 - 10, q.hl * 2 + 14);
    }
    gl.mesh('frame', s);
    gl.mesh('posts', p);
    this.fixed = [
      { mesh: 'frame', mat: FRAME, at: ident() },
      { mesh: 'posts', mat: DARK, at: ident() },
    ];
  }
  /** 視点を決める。w・h は画面の大きさ [px] */
  aim(w: number, h: number): void {
    const { slots, kind } = this;
    if (!kind) return;
    this.w = w;
    this.h = h;
    const a = w / h,
      hl = slots[0].hl,
      t = Math.tan(HALF),
      low = kind.tube && this.tube,
      /* 手前の板は近くて大きく写るので、その分だけ離れる */
      need = (this.wide * 1.04) / 2 / (t * a) + hl * 2 * Math.cos(PITCH),
      tall = (hl * (low ? 3.4 : 3)) / 2 / t,
      d = Math.max(need, tall),
      /* 縦に余る狭い画面では、管の下の空きより板を中央に寄せる */
      to: P3 = [this.cx, low ? -hl * (a < 2.4 ? 0.1 : 0.8) : -hl * 0.25, hl * 0.12];
    this.eye = [to[0], to[1] + d * Math.sin(PITCH), to[2] + d * Math.cos(PITCH)];
    this.vp = mul(persp(1 / t, a, 200, 14000), look(this.eye, to));
  }
  /** bends: 板ごとのたわみ [mm] と光り方 */
  draw(
    dpr: number,
    bends: ReadonlyMap<number, readonly [Float32Array, number]>,
    sw: readonly Swing[],
    m: Mallet,
  ): void {
    const ps: Part[] = [...this.fixed];
    this.bars.forEach((b, i) => {
      const q = bends.get(i);
      b.bend = q?.[0];
      b.mat.glow = q?.[1] ?? 0;
      ps.push(b);
    });
    if (this.tube) ps.push(...this.tubes);
    for (const s of sw) ps.push(...stick(s, m));
    this.gl.draw(this.vp, this.eye, ps, this.w, this.h, dpr);
  }
  project(p: P3): [number, number] {
    const { vp } = this,
      q = [0, 1, 3].map((i) => vp[i] * p[0] + vp[4 + i] * p[1] + vp[8 + i] * p[2] + vp[12 + i]);
    return [((q[0] / q[2] + 1) * this.w) / 2, ((1 - q[1] / q[2]) * this.h) / 2];
  }
  /** 画面の点が指す板と、板の上の位置 u（−1 が奥、1 が手前） */
  pick(px: number, py: number): { i: number; u: number } | null {
    for (const acc of [true, false])
      for (let i = 0; i < this.slots.length; i++) {
        const s = this.slots[i];
        if (s.acc !== acc) continue;
        const w = s.hw + GAP / 2,
          q = (dx: number, dz: number): [number, number] => this.project([s.x + dx, s.y, s.z + dz]);
        if (!inside([q(-w, -s.hl), q(w, -s.hl), q(w, s.hl), q(-w, s.hl)], px, py)) continue;
        /* 上端と下端の間を、遠近を直して読む */
        let lo = -1,
          hi = 1;
        for (let k = 0; k < 14; k++) {
          const m = (lo + hi) / 2;
          if (q(0, m * s.hl)[1] < py) lo = m;
          else hi = m;
        }
        return { i, u: (lo + hi) / 2 };
      }
    return null;
  }
}
/** ばち 1 本の頭と柄 */
function stick(s: Swing, m: Mallet): Part[] {
  const r = m.r * 1e3,
    y0 = s.y + r,
    head: Mat = { c: m.color, metal: m.id === 'brass' ? 1 : 0, rough: m.id === 'yarn' ? 0.85 : 0.3 },
    /* 柄は頭から手前へ伸ばす */
    d = norm([Math.sin(s.yaw), 0.3, 1]),
    x = norm([d[2], 0, -d[0]]),
    y: P3 = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]],
    col = (v: P3, k: number): number[] => [v[0] * k, v[1] * k, v[2] * k, 0];
  return [
    { mesh: 'ball', mat: head, at: new Float32Array([r, 0, 0, 0, 0, r, 0, 0, 0, 0, r, 0, s.x, y0, s.z, 1]) },
    {
      mesh: 'rod',
      mat: SHAFT,
      at: new Float32Array([...col(x, 3.1), ...col(y, 3.1), ...col(d, 340), s.x, y0, s.z, 1]),
    },
  ];
}
/** 点が凸な四角形の中にあるか */
function inside(p: readonly (readonly [number, number])[], x: number, y: number): boolean {
  const side = p.map(([ax, ay], i) => {
    const [bx, by] = p[(i + 1) % p.length];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  });
  return side.every((c) => c >= 0) || side.every((c) => c <= 0);
}
const ball = (): [number, number][] =>
  Array.from({ length: 19 }, (_, i) => {
    const a = -Math.PI / 2 + (Math.PI * i) / 18;
    return [Math.sin(a), Math.cos(a)];
  });
/** 揺れの形の和を、板の 17 点のたわみにする */
export function sample(ws: readonly Float64Array[], a: readonly number[], scale: number): Float32Array {
  return Float32Array.from({ length: 17 }, (_, i) => scale * ws.reduce((s, w, k) => s + a[k] * at(w, -1 + i / 8), 0));
}
