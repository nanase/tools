/**
 * 平面の回路図の中央に置く、手前を切った水晶の立体。
 * WebGL を使わず、CPU で三角形を塗ってキャンバスに出す。動かない所は 1 回だけ塗って奥行きと一緒に残し、
 * 震える板だけを重ねる。板の絵は揺れの段ごとに作って使い回す
 */
import { Mesh, STRIDE, type V3 } from '@lib/gfx/mesh';
import type { Crystal } from './crystals';
import { type Bend, build, type Pack, packOf, STRAP, TIP } from './package';
import { YB } from './schematic';

/** 立体を置く場所（回路図の座標） */
const BOX = { x: 112, y: 148, w: 226, h: 140 } as const;
const RAD = Math.PI / 180;
/** 部品ごとの視点の向き・倍率・描画範囲の中の位置 */
const VIEW: Record<Pack, { az: number; el: number; k: number; x: number; y: number }> = {
  can: { az: 9, el: 40, k: 1.72, x: 113, y: 78 },
  fork: { az: 26, el: 46, k: 1.36, x: 110, y: 70 },
  smd: { az: -16, el: 44, k: 1.62, x: 108, y: 70 },
  ceramic: { az: 10, el: 30, k: 1.72, x: 113, y: 100 },
};
/** 足の穴の位置（中央からの X と Y）。先が線の高さに来るように長さを決める */
const PIN: Partial<Record<Pack, readonly [number, number]>> = { can: [24.4, 0], fork: [19, 48], ceramic: [22, 0] };
/** 立体の外の点の奥行き。何の陰にもならない */
const OUT = Number.POSITIVE_INFINITY;
/** 立体の中に埋まった点の奥行き。どの面の陰にもなる */
const IN = -1e6;
/** 通り道よりこれだけ手前にある面の陰に入る。通り道は部品の中心を通るので、その部品の厚みは数えない */
const NEAR = 5;
/** 粒の見え方を調べる間隔（回路図の単位） */
export const TRACE = 1.5;
/** 1 画素を縦横いくつに分けて塗るか */
const SS = 2;
/** 揺れの段の数（片側） */
const STEPS = 8;
const L: V3 = (() => {
  const l = Math.hypot(0.55, 0.26, 1);
  return [-0.55 / l, -0.26 / l, 1 / l];
})();

interface Layer {
  c: Uint8ClampedArray;
  z: Float32Array;
}
type Box = [x0: number, y0: number, x1: number, y1: number];
type Tile = { cv: HTMLCanvasElement; x: number; y: number };

export class Cutaway {
  private readonly g: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  pack: Pack = 'can';
  /** 動かない所と、震える板 */
  private solid = new Mesh();
  private live = new Mesh();
  private bend!: Bend;
  /** 塗る作業。1 コマに少しずつ進める */
  private job: Generator<void, void> | null = null;
  private until = 0;
  private base: HTMLCanvasElement | null = null;
  private readonly tiles = new Map<number, Tile>();
  private last = Number.NaN;
  private scale = 1;
  private pins: readonly [V3, V3] = [
    [0, 0, 0],
    [0, 0, 0],
  ];

  constructor(private readonly cv: HTMLCanvasElement) {
    this.g = cv.getContext('2d') as CanvasRenderingContext2D;
  }
  /** 立体の点 → 箱の座標（回路図の単位）と奥行き */
  private at(p: V3): V3 {
    const v = VIEW[this.pack],
      [c, s] = [Math.cos(v.az * RAD), Math.sin(v.az * RAD)],
      [sp, cp] = [Math.sin(v.el * RAD), Math.cos(v.el * RAD)];
    return [
      v.x + v.k * (c * p[0] + s * p[1]),
      v.y + v.k * (-s * sp * p[0] + c * sp * p[1] - cp * p[2]),
      -s * cp * p[0] + c * cp * p[1] + sp * p[2],
    ];
  }
  /** 回路図の上の点と奥行き */
  private point(p: V3): V3 {
    const q = this.at(p);
    return [BOX.x + q[0], BOX.y + q[1], q[2]];
  }
  /** 足の先の高さ。画面で線と同じ高さ（YB）に来る */
  private footZ(s: number): number {
    const q = PIN[this.pack];
    if (!q) return -0.5;
    const v = VIEW[this.pack],
      y = this.at([s * q[0], q[1], 0])[1];
    return -(YB - BOX.y - y) / (v.k * Math.cos(v.el * RAD));
  }
  /** 測定点 5 の引き出し線の先。震える板の上（粒の通り道は避ける） */
  tip(): V3 {
    return this.point(TIP[this.pack]);
  }
  /**
   * 足までの線（根元から）と、粒が通る点。3 つ目の数は奥行き。
   * 粒は右の足の先 → 板の表の電極（on）→ 板の裏（under）→ 左の足の先（off）と進む
   */
  route(): { on: V3[]; under: V3[]; off: V3[]; legs: [V3[], V3[]] } {
    const [l, r] = this.pins,
      zc = this.bend.o[2],
      P = (x: number, y: number, z: number) => this.point([x, y, z]),
      /* 床や壁に埋まった点 */
      sunk = (x: number, y: number, z: number): V3 => {
        const p = P(x, y, z);
        return [p[0], p[1], IN];
      };
    if (this.pack === 'smd') {
      const pad = P(-30, 34, 1),
        end = P(42, -23, 1),
        /* 左手前の端子は下から、右奥の端子は箱の右の外から入れる */
        a: V3 = [pad[0], YB, OUT],
        b: V3 = [end[0] + 9, YB, OUT],
        b1: V3 = [b[0], end[1], OUT];
      return {
        /* 右奥の端子 → 奥の棚の配線 → 奥の接着剤 → 表の電極 */
        on: [b, b1, end, P(33, -20, 11), P(-28, -20, 11), P(-26, -8, zc + 2), P(0, -4, zc + 2)],
        under: [P(0, -4, zc - 2), P(-8, 8, zc - 2), P(-24, 9, zc - 2)],
        /* 手前の接着剤 → 箱の中の配線 → 左手前の端子 */
        off: [P(-28, 12, 14), P(-30, 14, 10.8), sunk(-30, 27, 1), pad, a],
        legs: [
          [a, pad],
          [b, b1, end],
        ],
      };
    }
    const foot = (q: V3) => P(q[0], q[1], this.footZ(q[0] < 0 ? -1 : 1)),
      left = foot(l),
      right = foot(r);
    if (this.pack === 'fork') {
      const leg = (s: number) => [
          P(s * 19, 48, this.footZ(s)),
          P(s * 19, 48, 5),
          P(s * 17, 47, 10),
          P(s * 10, 44, 15),
          P(s * 5, 39, 17),
          P(s * 5, 34.5, 17),
        ],
        [a, b] = [leg(-1), leg(1)];
      return { on: [...b, P(5, 14, 20), P(-5, 14, 20), ...[...a].reverse()], under: [], off: [], legs: [a, b] };
    }
    /* 線で描く足は、本体の手前の縁より下だけ。中に見える足は立体が描く */
    const leg = (q: V3, f: V3, y: number, z: number): V3[] => [f, [f[0], Math.min(P(q[0], y, z)[1], f[1]), OUT]];
    if (this.pack === 'can') {
      /* 足 → 床のガラス → 支え。支えは板の端を上から押さえる */
      const post = (s: number) => [
        foot([s * 24.4, 0, 0]),
        P(s * 24.4, 0, 0),
        sunk(s * 24.4, 0, 4.4),
        P(s * 24.4, 6, STRAP + 1.8),
        P(s * 44, 8, STRAP + 1.8),
        P(s * 44, 8, zc + 3),
        P(s * 43, 5, zc + 4.4),
      ];
      return {
        on: [...post(1), P(33, 0, zc + 2.8), P(0, 0, zc + 2.8)],
        under: [P(0, 0, zc - 2.5), P(-33, 0, zc - 2.5)],
        off: post(-1).reverse(),
        legs: [leg(l, left, 23, 0.6), leg(r, right, 23, 0.6)],
      };
    }
    /* 足 → 樹脂の中 → 板の端を持つ金属 */
    const post = (s: number) => [
      foot([s * 22, 0, 0]),
      P(s * 22, 0, 8),
      sunk(s * 22, 0, 12),
      P(s * 22, 1.5, 12.2),
      P(s * 22, 1.5, zc - 9),
      P(s * 28, 6.6, zc - 9),
      P(s * 28, 6.6, zc + 2),
    ];
    return {
      on: [...post(1), P(20, 4.3, zc), P(0, 4.3, zc)],
      under: [P(0, 0, zc), P(-24, 0, zc)],
      off: post(-1).reverse(),
      legs: [leg(l, left, 14, 9), leg(r, right, 14, 9)],
    };
  }
  /**
   * 粒の見え方。道に沿って TRACE ごとに区切り、0 は陰で見えない、1 は見える、2 は板の裏で薄く見える。
   * 縁の陰に入る手前でも隠し、縁に重なって欠けた粒を出さない
   */
  trace(on: readonly V3[], under: readonly V3[], off: readonly V3[]): Uint8Array {
    const path = [...on, ...under, ...off],
      lens = path.slice(1).map((q, i) => Math.hypot(q[0] - (path[i] as V3)[0], q[1] - (path[i] as V3)[1])),
      n = Math.ceil(lens.reduce((a, b) => a + b, 0) / TRACE) + 1,
      ps: V3[] = [],
      back = new Uint8Array(n);
    for (let k = 0, i = 0, s = 0; k < n; k++, s += TRACE) {
      while (i < lens.length - 1 && s > (lens[i] as number)) s -= lens[i++] as number;
      const [p, q] = [path[i], path[i + 1]] as [V3, V3],
        f = Math.min(1, s / (lens[i] || 1)),
        z = p[2] === OUT || q[2] === OUT ? OUT : p[2] + (q[2] - p[2]) * f;
      ps.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, z]);
      if (under.length && i >= on.length - 1 && i < on.length + under.length) back[k] = 1;
    }
    const hid = new Uint8Array(n);
    for (const { data: d } of [this.solid, this.live])
      for (let i = 0; i < d.length; i += STRIDE * 3) {
        const v = (k: number) => this.point([d[i + k] as number, d[i + k + 1] as number, d[i + k + 2] as number]),
          [a, b, c] = [v(0), v(STRIDE), v(STRIDE * 2)],
          s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(s) < 1e-6) continue;
        const x0 = Math.min(a[0], b[0], c[0]),
          x1 = Math.max(a[0], b[0], c[0]);
        ps.forEach(([x, y, z], j) => {
          if (x < x0 || x > x1 || hid[j]) return;
          const u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / s,
            w = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / s,
            r = 1 - u - w;
          if (u >= 0 && w >= 0 && r >= 0 && u * a[2] + w * b[2] + r * c[2] > z + NEAR) hid[j] = 1;
        });
      }
    return hid.map((_, k) => (back[k] ? 2 : hid[k - 1] || hid[k] || hid[k + 1] ? 0 : 1));
  }

  set(x: Crystal): void {
    this.pack = packOf(x);
    this.solid = new Mesh();
    this.live = new Mesh();
    const f = build(this.pack, this.solid, this.live, [this.footZ(-1), this.footZ(1)]);
    this.bend = f.bend;
    this.pins = f.pins;
    this.reset();
  }
  /** 塗り直す。前の絵は消しておく */
  private reset(): void {
    this.job = null;
    this.base = null;
    this.tiles.clear();
    this.last = Number.NaN;
    this.g.clearRect(0, 0, this.w, this.h);
  }

  /** 三角形を塗る。戻り値は塗った範囲 */
  private *fill(m: Mesh, to: Layer, W: number, H: number, amp: number): Generator<void, Box> {
    const d = m.data,
      k = this.scale * SS,
      v = VIEW[this.pack],
      eye: V3 = [
        -Math.sin(v.az * RAD) * Math.cos(v.el * RAD),
        Math.cos(v.az * RAD) * Math.cos(v.el * RAD),
        Math.sin(v.el * RAD),
      ],
      hl = Math.hypot(L[0] + eye[0], L[1] + eye[1], L[2] + eye[2]),
      half: V3 = [(L[0] + eye[0]) / hl, (L[1] + eye[1]) / hl, (L[2] + eye[2]) / hl],
      { o, n: bn, l: bl, mode } = this.bend,
      box: Box = [W, H, 0, 0],
      P: V3[] = [
        [0, 0, 0],
        [0, 0, 0],
        [0, 0, 0],
      ];
    for (let i = 0; i < d.length; i += STRIDE * 3) {
      if (performance.now() > this.until) yield;
      for (let j = 0; j < 3; j++) {
        const q = i + j * STRIDE;
        let x = d[q] as number;
        const y = d[q + 1] as number,
          z = d[q + 2] as number;
        if (amp) {
          if (mode === 2) {
            const s = Math.max(0, (o[1] - y) / bl);
            x += amp * Math.sign(x - o[0]) * s * s;
          } else {
            const s = (x - o[0]) / bl;
            x += amp * ((y - o[1]) * bn[1] + (z - o[2]) * bn[2]) * Math.exp(-s * s);
          }
        }
        const t = this.at([x, y, z]);
        P[j] = [t[0] * k, t[1] * k, t[2]];
      }
      const [a, b, c] = P as [V3, V3, V3],
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-6) continue;
      const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))),
        x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))),
        y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))),
        y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
      if (x1 < x0 || y1 < y0) continue;
      box[0] = Math.min(box[0], x0);
      box[1] = Math.min(box[1], y0);
      box[2] = Math.max(box[2], x1);
      box[3] = Math.max(box[3], y1);
      const n = (j: number, e: number) => d[i + j * STRIDE + 3 + e] as number,
        [n0, n1, n2, n3, n4, n5, n6, n7, n8] = [
          n(0, 0),
          n(0, 1),
          n(0, 2),
          n(1, 0),
          n(1, 1),
          n(1, 2),
          n(2, 0),
          n(2, 1),
          n(2, 2),
        ],
        flat = !n0 && !n1 && !n2,
        gl = (d[i + 12] as number) * 0.5 * 255,
        [cr, cg, cb] = [(d[i + 6] as number) * 255, (d[i + 7] as number) * 255, (d[i + 8] as number) * 255],
        /* 重みは x に比例して変わる。1 行ごとに、三角形に入る範囲だけを塗る */
        du = (b[1] - c[1]) / area,
        dw = (c[1] - a[1]) / area,
        dr = -du - dw,
        { c: col, z: dep } = to;
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5,
          u0 = ((b[0] - 0.5) * (c[1] - py) - (b[1] - py) * (c[0] - 0.5)) / area,
          w0 = ((c[0] - 0.5) * (a[1] - py) - (c[1] - py) * (a[0] - 0.5)) / area;
        let [lo, hi] = [x0, x1];
        for (const [v0, dv] of [
          [u0, du],
          [w0, dw],
          [1 - u0 - w0, dr],
        ] as const) {
          if (dv > 0) lo = Math.max(lo, Math.ceil((-1e-4 - v0) / dv));
          else if (dv < 0) hi = Math.min(hi, Math.floor((-1e-4 - v0) / dv));
          else if (v0 < -1e-4) hi = -1;
        }
        for (let x = lo; x <= hi; x++) {
          const u = u0 + du * x,
            w = w0 + dw * x,
            r = 1 - u - w,
            z = u * a[2] + w * b[2] + r * c[2],
            at = y * W + x;
          if (z <= (dep[at] as number)) continue;
          dep[at] = z;
          let f = 1,
            sp = 0;
          if (!flat) {
            const nx = u * n0 + w * n3 + r * n6,
              ny = u * n1 + w * n4 + r * n7,
              nz = u * n2 + w * n5 + r * n8,
              il = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1),
              df = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) * il) / 0.854;
            f = 0.5 + 0.5 * df + 0.14 * Math.max(ny * il, 0) + 0.05 * nz * il;
            if (gl) {
              const s = (nx * half[0] + ny * half[1] + nz * half[2]) * il;
              if (s > 0.8) sp = s ** 30 * gl;
            }
          }
          const o4 = at * 4;
          col[o4] = cr * f + sp;
          col[o4 + 1] = cg * f + sp;
          col[o4 + 2] = cb * f + sp;
          col[o4 + 3] = 255;
        }
      }
    }
    return box;
  }
  /** 細かく塗った絵を縮めて、キャンバスにする */
  private *shrink(
    c: Uint8ClampedArray,
    W: number,
    x0: number,
    y0: number,
    w: number,
    h: number,
  ): Generator<void, HTMLCanvasElement> {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d') as CanvasRenderingContext2D,
      im = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      if (performance.now() > this.until) yield;
      for (let x = 0; x < w; x++) {
        let r = 0,
          gg = 0,
          b = 0,
          a = 0;
        for (let j = 0; j < SS; j++)
          for (let i = 0; i < SS; i++) {
            const q = (((y0 + y) * SS + j) * W + (x0 + x) * SS + i) * 4,
              t = c[q + 3] as number;
            r += (c[q] as number) * t;
            gg += (c[q + 1] as number) * t;
            b += (c[q + 2] as number) * t;
            a += t;
          }
        const p = (y * w + x) * 4;
        if (!a) continue;
        im.data[p] = r / a;
        im.data[p + 1] = gg / a;
        im.data[p + 2] = b / a;
        im.data[p + 3] = a / (SS * SS);
      }
    }
    g.putImageData(im, 0, 0);
    return cv;
  }

  /** 動かない所を塗ってから、揺れの段ごとの板の絵を、小さい揺れから順に作る */
  private *paint(w: number, h: number): Generator<void, void> {
    const [W, H] = [w * SS, h * SS],
      back: Layer = { c: new Uint8ClampedArray(W * H * 4), z: new Float32Array(W * H).fill(-1e9) };
    yield* this.fill(this.solid, back, W, H, 0);
    const base = yield* this.shrink(back.c, W, 0, 0, w, h);
    yield;
    const lay: Layer = { c: back.c.slice(), z: back.z.slice() };
    for (let i = 0; i <= STEPS * 2; i++) {
      const step = i % 2 ? (i + 1) / 2 : -i / 2,
        [x0, y0, x1, y1] = yield* this.fill(this.live, lay, W, H, (step / STEPS) * this.bend.amp),
        [a, b] = [Math.floor(x0 / SS), Math.floor(y0 / SS)],
        cv = yield* this.shrink(lay.c, W, a, b, Math.ceil((x1 + 1) / SS) - a, Math.ceil((y1 + 1) / SS) - b);
      this.tiles.set(step + 0, { cv, x: a, y: b });
      this.base = base;
      /* 塗った所だけを元に戻す */
      for (let y = y0; y <= y1; y++) {
        const [p, q] = [y * W + x0, y * W + x1 + 1];
        lay.c.set(back.c.subarray(p * 4, q * 4), p * 4);
        lay.z.set(back.z.subarray(p, q), p);
      }
    }
  }

  /** 揺れ d（−1〜1）の絵を出す。まだない段は、できている一番近い段で代える */
  draw(d: number, width: number, dpr: number): void {
    const w = Math.round(width * dpr),
      h = Math.round((w * BOX.h) / BOX.w);
    if (!w) return;
    if (w !== this.w || h !== this.h) {
      /* 塗り直すまでは、前の絵を伸び縮みさせて出しておく */
      const old = document.createElement('canvas');
      [old.width, old.height] = [this.cv.width, this.cv.height];
      old.getContext('2d')?.drawImage(this.cv, 0, 0);
      this.cv.width = this.w = w;
      this.cv.height = this.h = h;
      this.scale = w / BOX.w;
      this.reset();
      this.g.drawImage(old, 0, 0, w, h);
    }
    if (!this.base && !this.job) this.job = this.paint(w, h);
    if (this.job) {
      this.until = performance.now() + (this.base ? 4 : 8);
      if (this.job.next().done) this.job = null;
    }
    if (!this.base) return;
    const want = Math.round(d * STEPS);
    let step = 0;
    for (const k of this.tiles.keys()) if (Math.abs(k - want) < Math.abs(step - want)) step = k;
    if (step === this.last) return;
    this.last = step;
    const t = this.tiles.get(step) as Tile;
    this.g.clearRect(0, 0, w, h);
    this.g.drawImage(this.base, 0, 0);
    this.g.clearRect(t.x, t.y, t.cv.width, t.cv.height);
    this.g.drawImage(t.cv, t.x, t.y);
  }
}
