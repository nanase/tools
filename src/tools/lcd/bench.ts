/** 液晶の 1 桁（2 色）か 1 画素（カラー）を、層に分けて並べた図 */
import { linearToSrgb } from '@lib/gfx/color';
import type { Rods, Sheet, Stack } from '@lib/gfx/rods';
import { Cell, KIND, type Mode, N } from './cell';
import { inside, lean, MID, type P, SEGS } from './digits';
import { AXES, type E4, pass, ray, rgb, through } from './light';

export type Look = 'mono' | 'color';
export const Z = {
  back: 0,
  rear: 0.75,
  com: 1.3,
  lo: 1.38,
  hi: 2.62,
  top: 2.7,
  cf: 3.2,
  front: { mono: 3.35, color: 3.8 },
} as const;
export const HALF: Record<Look, [number, number]> = { mono: [0.74, 1.12], color: [0.96, 0.96] };
const S = 0.1;
/** 2 色の液晶の、光が通る所の色（反射板の色） */
export const PAPER: readonly [number, number, number] = [0.53, 0.58, 0.47];
/** フィルターの色（線形）。計算で掛ける値と、板に塗る色 */
export const FILTER = [
  [1, 0.03, 0.02],
  [0.05, 1, 0.06],
  [0.02, 0.06, 1],
] as const;
export const FCSS = ['#ff4538', '#2fd15b', '#3f78ff'] as const;
const css = (c: readonly number[], a = 1): string =>
  `rgb(${c.map((v) => Math.round(255 * linearToSrgb(Math.min(1, Math.max(0, v))))).join(' ')}/${a})`;
/** 副画素の左右の端と上下の端（板の上の座標） */
export const SUB = [0, 1, 2].map((i) => [-0.9 + i * 0.6 + 0.035, -0.9 + (i + 1) * 0.6 - 0.035] as const);
export const SUBY = 0.86;

export class Part {
  readonly cell: Cell;
  t: [number, number, number];
  out: E4 = [1, 0, 0, 0];
  moving = true;
  /** 向きがつり合ったときの電圧。同じ電圧の間は計算を休む */
  private calm = Number.NaN;
  constructor(mode: Mode) {
    this.cell = new Cell(mode);
    this.t = rgb(this.cell, R0);
    this.read();
  }
  read(): void {
    this.t = rgb(this.cell, R0);
    const p = pass(R0, AXES[this.cell.mode][0]);
    this.out = through(this.cell, R0, 550, [p[0], 0, p[1], 0]);
  }
  /** dt [s] だけ進める。向きが変わっている間は true */
  step(dt: number): boolean {
    const { th, ph, v } = this.cell;
    if (v === this.calm) return false;
    const [a, b, c] = [th[N / 2], ph[N / 2], th[2] + ph[2]];
    this.cell.step(dt);
    const d = Math.abs(th[N / 2] - a) + Math.abs(ph[N / 2] - b) + Math.abs(th[2] + ph[2] - c);
    this.moving = d > 1e-5;
    this.calm = d < 1e-7 ? v : Number.NaN;
    if (this.moving) this.read();
    return this.moving;
  }
}
const R0 = ray(0, 0);
const W = 384;

export class Bench {
  /** 2 色: 電極 a〜g と、電極のない所。カラー: 赤・緑・青 */
  parts: Part[] = [];
  volt: number[] = [];
  mode: Mode = 'tn';
  look: Look = 'mono';
  private cols: { x: number; y: number; k: number }[] = [];
  private data = new Float32Array(0);
  private nz = 7;
  private readonly sheetCv = new Map<string, HTMLCanvasElement>();
  private stale = true;
  /** coarse なら、小さい図のために分子の数を減らして太くする */
  constructor(
    readonly st: Stack,
    private readonly coarse: boolean,
  ) {}

  set(look: Look, mode: Mode): void {
    this.look = look;
    this.mode = mode;
    const n = look === 'mono' ? 8 : 3;
    this.parts = Array.from({ length: n }, () => new Part(mode));
    this.volt = Array(n).fill(0);
    this.cols = [];
    const [hx, hy] = HALF[look];
    const { coarse } = this;
    this.nz = coarse ? 5 : 7;
    const [nx, ny] = look === 'mono' ? (coarse ? [7, 10] : [9, 14]) : coarse ? [6, 6] : [9, 9];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = look === 'mono' ? -hx + ((i + 0.5) / nx) * 2 * hx : -0.9 + ((i + 0.5) / nx) * 1.8;
        const y = look === 'mono' ? -hy + ((j + 0.5) / ny) * 2 * hy : -SUBY + ((j + 0.5) / ny) * 2 * SUBY;
        this.cols.push({ x, y, k: look === 'mono' ? this.segOf([x, y]) : Math.floor((i * 3) / nx) });
      }
    this.data = new Float32Array(this.cols.length * this.nz * 10);
    this.fixed();
    this.stale = true;
  }
  /** 板の上の点の下にある電極。なければ 7（電極のない所） */
  segOf([x, y]: P): number {
    const p: P = [x / S + 5, 9 - y / S];
    const i = SEGS.findIndex((s) => inside(s.map(lean), p));
    return i < 0 ? 7 : i;
  }
  step(dt: number): boolean {
    let on = false;
    for (const [i, p] of this.parts.entries()) {
      p.cell.v = this.volt[i];
      if (p.step(dt)) on = true;
    }
    if (on) this.stale = true;
    return on;
  }
  private cv(k: string): CanvasRenderingContext2D {
    let c = this.sheetCv.get(k);
    if (!c) {
      c = document.createElement('canvas');
      this.sheetCv.set(k, c);
    }
    const [hx, hy] = HALF[this.look];
    c.width = W;
    c.height = Math.round((W * hy) / hx);
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.scale(W / 2 / hx, W / 2 / hx);
    g.translate(hx, hy);
    return g;
  }
  private up(k: string): void {
    this.st.image(k, this.sheetCv.get(k) as HTMLCanvasElement);
  }
  /** 電極の形を g に引く */
  path(g: CanvasRenderingContext2D, i: number): void {
    g.beginPath();
    SEGS[i].forEach((p, j) => {
      const [x, y] = lean(p);
      g[j ? 'lineTo' : 'moveTo']((x - 5) * S, (y - 9) * S);
    });
    g.closePath();
  }
  private edge(g: CanvasRenderingContext2D, c: string): void {
    const [hx, hy] = HALF[this.look];
    g.strokeStyle = c;
    g.lineWidth = 0.014;
    g.strokeRect(-hx + 0.008, -hy + 0.008, 2 * hx - 0.016, 2 * hy - 0.016);
  }
  /** 値で変わらない板 */
  private fixed(): void {
    const { look } = this;
    const [hx, hy] = HALF[look];
    const b = this.cv('back');
    if (look === 'mono') {
      const l = b.createLinearGradient(-hx, -hy, hx, hy);
      l.addColorStop(0, '#d3d8c9');
      l.addColorStop(0.5, '#b3baa6');
      l.addColorStop(1, '#cfd4c4');
      b.fillStyle = l;
    } else {
      const l = b.createRadialGradient(0, 0, 0.1, 0, 0, 1.4);
      l.addColorStop(0, '#ffffff');
      l.addColorStop(1, '#cfe0f2');
      b.fillStyle = l;
    }
    b.fillRect(-hx, -hy, 2 * hx, 2 * hy);
    this.up('back');
    for (const [k, a] of [
      ['rear', AXES[this.mode][0]],
      ['front', AXES[this.mode][1]],
    ] as const) {
      const g = this.cv(k);
      g.fillStyle = 'rgb(88 104 120/.34)';
      g.fillRect(-hx, -hy, 2 * hx, 2 * hy);
      g.save();
      g.beginPath();
      g.rect(-hx, -hy, 2 * hx, 2 * hy);
      g.clip();
      g.rotate(-a);
      g.strokeStyle = 'rgb(206 226 240/.42)';
      g.lineWidth = 0.011;
      for (let y = -2; y <= 2; y += 0.085) {
        g.beginPath();
        g.moveTo(-2, y);
        g.lineTo(2, y);
        g.stroke();
      }
      g.restore();
      this.edge(g, 'rgb(214 230 240/.75)');
      this.up(k);
    }
    const c = this.cv('com');
    c.fillStyle = 'rgb(150 200 225/.1)';
    c.fillRect(-hx, -hy, 2 * hx, 2 * hy);
    /* 後ろの電極は 1 枚につながっている */
    c.fillStyle = 'rgb(255 178 92/.1)';
    c.fillRect(-hx + 0.05, -hy + 0.05, 2 * hx - 0.1, 2 * hy - 0.1);
    this.edge(c, 'rgb(170 215 235/.6)');
    if (this.mode !== 'ips') this.up('com');
    const w = this.cv('white');
    w.fillStyle = look === 'mono' ? css(PAPER) : '#fff';
    w.fillRect(-hx, -hy, 2 * hx, 2 * hy);
    this.up('white');
    if (look === 'color') {
      const f = this.cv('cf');
      f.fillStyle = 'rgb(6 8 10/.82)';
      f.fillRect(-hx, -hy, 2 * hx, 2 * hy);
      SUB.forEach(([a, e], i) => {
        f.clearRect(a, -SUBY, e - a, 2 * SUBY);
        f.globalAlpha = 0.62;
        f.fillStyle = FCSS[i];
        f.fillRect(a, -SUBY, e - a, 2 * SUBY);
        f.globalAlpha = 1;
      });
      this.edge(f, 'rgb(220 225 230/.5)');
      this.up('cf');
    }
  }
  /** 値で変わる板: 電極と、出てくる光 */
  private live(): void {
    const { look, volt } = this;
    const [hx, hy] = HALF[look];
    const { vmax } = KIND[this.mode];
    const e = this.cv('top');
    e.fillStyle = 'rgb(150 200 225/.08)';
    e.fillRect(-hx, -hy, 2 * hx, 2 * hy);
    const paint = (i: number): void => {
      const v = Math.min(1, volt[i] / vmax);
      e.fillStyle = `rgb(255 ${Math.round(190 - 40 * v)} 90/${0.08 + 0.34 * v})`;
      e.fill();
      e.strokeStyle = v > 0.02 ? `rgb(255 178 92/${0.5 + 0.5 * v})` : 'rgb(190 215 228/.55)';
      e.lineWidth = 0.012;
      e.stroke();
    };
    if (look === 'mono')
      SEGS.forEach((_, i) => {
        this.path(e, i);
        paint(i);
      });
    else
      SUB.forEach(([a, b], i) => {
        e.beginPath();
        e.rect(a, -SUBY, b - a, 2 * SUBY);
        paint(i);
      });
    this.edge(e, 'rgb(170 215 235/.6)');
    if (this.mode === 'ips') {
      /* IPS の電極は後ろの板だけにあり、細い線が向かい合う。前の板には電極がない */
      const c = this.cv('com');
      c.fillStyle = 'rgb(150 200 225/.08)';
      c.fillRect(-hx, -hy, 2 * hx, 2 * hy);
      SUB.forEach(([a, b], i) => {
        const v = Math.min(1, volt[i] / vmax);
        for (let j = 0; j < 9; j++) {
          c.fillStyle = j % 2 ? `rgb(255 ${Math.round(190 - 40 * v)} 90/${0.25 + 0.7 * v})` : 'rgb(170 215 235/.5)';
          c.fillRect(a + 0.02, -SUBY + 0.06 + j * 0.2, b - a - 0.04, 0.05);
        }
      });
      this.edge(c, 'rgb(170 215 235/.6)');
      this.up('com');
      const t = this.cv('top');
      t.fillStyle = 'rgb(150 200 225/.08)';
      t.fillRect(-hx, -hy, 2 * hx, 2 * hy);
      this.edge(t, 'rgb(170 215 235/.6)');
    }
    this.up('top');
    const o = this.cv('out');
    this.face(o);
    this.up('out');
    if (look === 'color') {
      const m = this.cv('mid');
      SUB.forEach(([a, b], i) => {
        m.fillStyle = css(FILTER[i]);
        m.fillRect(a, -SUBY, b - a, 2 * SUBY);
      });
      this.up('mid');
    }
  }
  /** 前の偏光板を通って目に届く光を g に描く。明るさは表示の値（反射板の液晶は 2 回通る） */
  face(g: CanvasRenderingContext2D): void {
    const { look, parts } = this;
    const [hx, hy] = HALF[look];
    if (look === 'mono') {
      const c = (i: number): string => css(PAPER.map((p, k) => 0.018 + p * parts[i].t[k] ** 2));
      g.fillStyle = c(7);
      g.fillRect(-hx, -hy, 2 * hx, 2 * hy);
      SEGS.forEach((_, i) => {
        this.path(g, i);
        g.fillStyle = c(i);
        g.fill();
      });
      return;
    }
    g.fillStyle = '#050607';
    g.fillRect(-hx, -hy, 2 * hx, 2 * hy);
    SUB.forEach(([a, b], i) => {
      g.fillStyle = css(FILTER[i].map((f, k) => f * parts[i].t[k]));
      g.fillRect(a, -SUBY, b - a, 2 * SUBY);
    });
  }
  private rods(): Rods {
    const { parts, cols, nz, data, mode } = this;
    let o = 0;
    for (let j = 0; j < nz; j++) {
      const u = (j + 0.5) / nz;
      const z = Z.lo + (Z.hi - Z.lo) * u;
      const ds = parts.map((p) => {
        const n = p.cell.at(u);
        const { th, ph } = p.cell;
        const m = Math.round(u * N);
        const go = mode === 'ips' ? (ph[m] - KIND.ips.p0) / 1.1 : th[m] / 1.45;
        return { n, go: Math.min(1, Math.max(0, go)) };
      });
      for (const c of cols) {
        const { n, go } = ds[c.k];
        data[o++] = c.x;
        data[o++] = c.y;
        data[o++] = z;
        data[o++] = n[0];
        data[o++] = n[1];
        data[o++] = n[2];
        data[o++] = 0.13 + 0.87 * go;
        data[o++] = 0.36 + 0.11 * go;
        data[o++] = 0.5 - 0.44 * go;
        data[o++] = 1;
      }
    }
    return {
      data,
      n: cols.length * nz,
      r: this.coarse ? 0.034 : 0.021,
      l: this.coarse ? 0.112 : 0.074,
      after: (Z.lo + Z.hi) / 2,
    };
  }
  draw(dpr: number, open = 1): void {
    if (this.stale) {
      this.live();
      this.stale = false;
    }
    const { look } = this;
    const sz = HALF[look];
    const fz = Z.front[look];
    const sheets: Sheet[] = [
      { tex: 'back', z: Z.back, sz },
      { tex: 'rear', z: Z.rear, sz },
      { tex: 'com', z: Z.com, sz },
      { tex: 'top', z: Z.top, sz },
      { tex: 'front', z: fz, sz },
      { tex: 'out', z: fz + 0.012, sz, a: 0.93 },
    ];
    if (look === 'color') sheets.push({ tex: 'cf', z: Z.cf, sz });
    /* 光の通り道。薄い板を重ねて、通る所をうっすら明るくする */
    const fill = (tex: string, a: number, b: number, n: number, al: number): void => {
      for (let i = 0; i < n; i++) sheets.push({ tex, z: a + ((b - a) * (i + 0.5)) / n, sz, a: al, add: true });
    };
    const k = (look === 'mono' ? 0.011 : 0.008) * open;
    fill('white', Z.back + 0.03, Z.rear, 22, k);
    fill('white', Z.rear, Z.com, 16, k * 0.8);
    if (look === 'mono') fill('white', Z.top, fz, 18, k * 0.8);
    else {
      fill('white', Z.top, Z.cf, 14, k * 0.8);
      fill('mid', Z.cf, fz, 18, k * 2.4);
    }
    this.st.draw(sheets, [this.rods()], dpr);
  }
  /** 矢印を置く所: 板の上の点と、その下の部品 */
  spots(): { x: number; y: number; k: number }[] {
    if (this.look === 'color') return SUB.map(([a, b], k) => ({ x: (a + b) / 2, y: 0, k }));
    return MID.map((m, k) => {
      const [x, y] = lean(m);
      return { x: (x - 5) * S, y: (9 - y) * S, k };
    });
  }
}
