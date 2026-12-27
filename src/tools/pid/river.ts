/**
 * 川の図（斜め上から見た川・ボート・ブイ・目盛り・矢印）。計算は持たない。
 * 景色は river-gl.ts が立体で描き、WebGL2 を使えないときと用意ができるまでは river-flat.ts が簡略な絵で描く。
 * どちらの絵にも、線・目盛り・文字・矢印をここで同じように重ねる
 */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { onContextLoss } from '@lib/gfx/context-loss';
import { roundStep } from '@lib/plot/axis';
import { cssVars } from '@lib/ui/theme';
import { drawFlat } from './river-flat';
import { RiverGL } from './river-gl';
import { BUOY_DY, rgb, rows, type Scene } from './river-scene';

/** 図の範囲 [m]。出発と目標の両側に、間の距離の 35 %（少なくとも 8 m）の余白を取る */
export function viewOf(x0: number, r: number): { lo: number; hi: number } {
  const a = Math.min(x0, r),
    b = Math.max(x0, r),
    pad = Math.max(8, Math.max(b - a, 20) * 0.35);
  return { lo: a - pad, hi: b + pad };
}

/** 目盛りの間隔（1-2-5）。target 本ほどになる値 */
export function tickStep(span: number, target: number): number {
  return roundStep(span / target);
}

export interface Arrow {
  /** 値 [m/s²]（正なら下流から上流と逆の、x の正の向き） */
  v: number;
  /** 色のトークン名（--ch1 など） */
  col: string;
  name: string;
  /** 太さ */
  lw?: number;
}

export interface Foam {
  /** 位置 [m]・生まれてからの時間 [s]・強さ 0〜1・上下のずれ（−0.5〜0.5） */
  x: number;
  age: number;
  k: number;
  dy: number;
}

export interface Frame {
  lo: number;
  hi: number;
  /** 時刻 [s] */
  t: number;
  /** 流速 [m/s] */
  w: number;
  r: number;
  x0: number;
  x: number;
  /** 水に対する速さ [m/s] */
  v: number;
  /** 実際の推力 [m/s²] */
  th: number;
  arrows: Arrow[];
  foam: readonly Foam[];
  /** ブイをつかんでいるか・ブイに指が乗っているか */
  grab: boolean;
  hot: boolean;
}

/** 泡の寿命 [s] */
export const FOAM_LIFE = 7;
/** 矢印の長さが飽和の 76 %（tanh 1）になる値 [m/s²] */
const ARROW_S = 0.4;
/** 図の左右の余白 [px] */
const PAD = 16;

const TOKENS = ['--ink', '--ink-2', '--surface', '--ch1', '--ch2', '--warn', '--ic-red', '--rv-i', '--rv-thrust'];

export class RiverFig {
  private col: Record<string, string> = {};
  private W = 0;
  private H = 0;
  private lo = 0;
  private hi = 1;
  private mono = 'monospace';
  private sans = 'sans-serif';
  private dark = false;
  /** 立体の絵。使えないときと用意ができるまでは null */
  private gl: RiverGL | null = null;
  /** 一番新しく準備を始めた絵。準備の間に失って戻ると、前の回の結果が後から届くので、それは使わない */
  private latest: RiverGL | null = null;
  /** 前に描いた 1 コマ。立体の絵の用意ができたときと、使えなくなったときに描き直す */
  private last: Frame | null = null;
  /** 流速を変えた瞬間に水の模様が飛ばないよう、進んだ距離 w·t に足す値 [m] */
  private shift = 0;

  constructor(readonly cv: HTMLCanvasElement) {
    this.recolor();
    /* 文脈が戻ったら、同じキャンバスで作り直す */
    const canvas = document.createElement('canvas');
    onContextLoss(canvas, {
      lost: () => this.setGL(null),
      restored: () => this.useGL(canvas),
    });
    this.useGL(canvas);
  }

  private useGL(canvas: HTMLCanvasElement): void {
    let gl: RiverGL;
    try {
      gl = new RiverGL(canvas);
    } catch {
      return;
    }
    this.latest = gl;
    gl.prepare().then(
      () => {
        if (gl === this.latest && !gl.lost) this.setGL(gl);
      },
      (e) => {
        if (gl !== this.latest || gl.lost) return;
        console.warn(e);
        gl.release();
      },
    );
  }

  private setGL(gl: RiverGL | null): void {
    this.gl = gl;
    if (this.last) this.draw(this.last);
  }

  recolor(): void {
    const v = cssVars(this.cv);
    for (const t of TOKENS) this.col[t] = v(t);
    const [r, g, b] = rgb(this.col['--surface']);
    this.dark = 0.3 * r + 0.59 * g + 0.11 * b < 0.5;
    this.mono = v('--mono', 'monospace');
    this.sans = v('--sans', 'sans-serif');
  }

  /** 位置 [m] → 図の x [CSS px] */
  px(m: number): number {
    return PAD + ((m - this.lo) / (this.hi - this.lo)) * (this.W - 2 * PAD);
  }

  /** 図の x [CSS px] → 位置 [m] */
  meter(px: number): number {
    return this.lo + ((px - PAD) / (this.W - 2 * PAD)) * (this.hi - this.lo);
  }

  /** ブイの近く（つかめる所）か。x は図の左端からの CSS px */
  nearBuoy(px: number, r: number): boolean {
    return Math.abs(px - this.px(r)) < 22;
  }

  draw(f: Frame): void {
    const cv = this.cv,
      W = cv.clientWidth,
      H = cv.clientHeight,
      dpr = pixelRatio(2);
    if (this.last && this.last.w !== f.w) this.shift += (this.last.w - f.w) * f.t;
    this.last = f;
    this.lo = f.lo;
    this.hi = f.hi;
    if (!W || !H) return;
    this.W = W;
    this.H = H;
    const g = fitContext(cv, W, H, dpr);
    if (!g) return;
    const view = { W, H, dpr, dark: this.dark },
      scene = this.scene(f);
    if (this.gl && !this.gl.lost) {
      this.gl.draw(view, scene);
      /* 画素の数は同じなので、そのまま写す */
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this.gl.cv, 0, 0);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else drawFlat(g, view, scene);
    this.scale(g, f);
    this.lines(g, f, this.flowLabel(g, f.w));
    this.forces(g, f);
  }

  /** ボートが図の中にあるか */
  private inside(f: Frame): boolean {
    const x = this.px(f.x);
    return x >= -4 && x <= this.W + 4;
  }

  private scene(f: Frame): Scene {
    const pxm = (this.W - 2 * PAD) / (f.hi - f.lo);
    return {
      flow: (f.w * f.t + this.shift) * pxm,
      t: f.t,
      streak: Math.abs(f.w) < 1e-9 ? 0 : Math.sign(f.w) * Math.min(80, 14 + Math.abs(f.w) * 14),
      boat: this.inside(f) ? { x: this.px(f.x), v: Math.tanh(f.v / 4), th: Math.tanh(f.th / ARROW_S) } : null,
      buoy: { x: this.px(f.r), grow: f.grab ? 1.2 : f.hot ? 1.1 : 1 },
      start: this.px(f.x0),
      foam: f.foam.map((b) => ({ x: this.px(b.x), age: b.age / FOAM_LIFE, k: b.k, dy: b.dy })),
    };
  }

  /** 護岸の目盛り。端で切れる数字は出さない */
  private scale(g: CanvasRenderingContext2D, f: Frame): void {
    const { W, H, col: c } = this,
      { y1 } = rows(H),
      st = tickStep(f.hi - f.lo, Math.max(3, Math.min(9, W / 90)));
    g.strokeStyle = g.fillStyle = c['--ink'];
    g.lineWidth = 1;
    g.lineCap = 'butt';
    g.font = `13px ${this.mono}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.beginPath();
    for (let m = Math.ceil(f.lo / st) * st; m <= f.hi; m += st) {
      const x = Math.round(this.px(m)) + 0.5,
        s = `${Math.abs(m) < 1e-9 ? '0' : String(+m.toPrecision(6)).replace('-', '−')} m`,
        half = g.measureText(s).width / 2;
      g.moveTo(x, y1);
      g.lineTo(x, y1 + 7);
      if (x - half >= 1 && x + half <= W - 1) g.fillText(s, x, H - 7);
    }
    g.stroke();
  }

  /** 流れの速さと向きのラベル。右端の x を返す */
  private flowLabel(g: CanvasRenderingContext2D, w: number): number {
    const v = `${Math.abs(w).toFixed(1)} m/s`,
      s = Math.abs(w) < 1e-9 ? '流れ 0 m/s' : w < 0 ? `◀ 流れ ${v}` : `流れ ${v} ▶`;
    g.font = `13px ${this.sans}`;
    g.textAlign = 'left';
    const width = g.measureText(s).width + 14;
    g.fillStyle = this.col['--surface'];
    g.globalAlpha = 0.82;
    g.beginPath();
    g.roundRect(6, 5, width, 20, 4);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = this.col['--ink'];
    g.fillText(s, 13, 19.5);
    return 6 + width;
  }

  /** 出発・目標・ボートの位置を目盛りへ下ろす線。flowR は流れのラベルの右端 */
  private lines(g: CanvasRenderingContext2D, f: Frame, flowR: number): void {
    const { W, H, col: c } = this,
      { y1, yc } = rows(H),
      red = c['--ic-red'],
      rx = this.px(f.r),
      by = yc + BUOY_DY,
      lw = f.grab || f.hot ? 2.2 : 1.5,
      /* ラベルと重なる目標の線と文字は、ラベルの下から始める */
      top = rx < flowR + 4 ? 28 : 4;
    /* 出発と目標が重なるときは、目標の線だけにする */
    const sx = this.px(f.x0);
    if (Math.abs(sx - rx) >= 10) this.line(g, sx, yc - 8, y1, c['--ink-2'], 1, true);
    if (this.inside(f)) {
      const x = this.px(f.x),
        hit = Math.abs(x - rx) < 10;
      this.line(g, x, yc - 3, hit ? by - 9 : y1 - 6, c['--ch1'], 1.5);
      this.mark(g, x, y1 - 8, y1, c['--ch1']);
    }
    this.line(g, rx, top, by - 9, red, lw, true);
    this.line(g, rx, by + 9, y1, red, lw, true);
    this.mark(g, rx, y1 + 9, y1 + 1, red);
    g.font = `italic 600 15px ${this.mono}`;
    const left = rx > W - 20;
    g.textAlign = left ? 'right' : 'left';
    this.text(g, 'r', rx + (left ? -6 : 6), top + 13, red);
  }

  /** P・I・D などの矢印。ボートの上に積み、長さは飽和する目盛り。ボートが図の外なら端にマークを出す */
  private forces(g: CanvasRenderingContext2D, f: Frame): void {
    const { W, H, col: c } = this,
      { yc } = rows(H),
      x = this.px(f.x);
    if (!this.inside(f)) {
      const right = x > W + 4,
        ex = right ? W - 6 : 6,
        s = right ? -12 : 12;
      g.fillStyle = c['--warn'];
      g.beginPath();
      g.moveTo(ex, yc);
      g.lineTo(ex + s, yc - 8);
      g.lineTo(ex + s, yc + 8);
      g.closePath();
      g.fill();
      return;
    }
    const L = Math.min(110, W * 0.14);
    let y = yc - 21;
    for (const a of f.arrows) {
      this.arrow(g, x, y, L * Math.tanh(a.v / ARROW_S), c[a.col] || c['--ink'], a.name, a.lw ?? 3);
      y -= 15;
    }
  }

  /** 縦の線。水の模様に紛れないよう、背景色で縁を取る */
  private line(
    g: CanvasRenderingContext2D,
    x: number,
    y0: number,
    y1: number,
    col: string,
    lw: number,
    dash = false,
  ): void {
    g.lineCap = 'butt';
    g.setLineDash(dash ? [4, 3] : []);
    g.beginPath();
    g.moveTo(x, y0);
    g.lineTo(x, y1);
    g.globalAlpha = 0.45;
    g.strokeStyle = this.col['--surface'];
    g.lineWidth = lw + 2;
    g.stroke();
    g.globalAlpha = 1;
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.stroke();
    g.setLineDash([]);
  }

  /** 目盛りを指す三角。tip が先の縦の位置 */
  private mark(g: CanvasRenderingContext2D, x: number, base: number, tip: number, col: string): void {
    g.beginPath();
    g.moveTo(x, tip);
    g.lineTo(x - 5, base);
    g.lineTo(x + 5, base);
    g.closePath();
    this.edged(g, col);
  }

  /** 今の図形を、背景色の縁を付けて塗る */
  private edged(g: CanvasRenderingContext2D, col: string): void {
    g.strokeStyle = this.col['--surface'];
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.stroke();
    g.fillStyle = col;
    g.fill();
  }

  /** 縁取りした文字 */
  private text(g: CanvasRenderingContext2D, s: string, x: number, y: number, col: string): void {
    g.strokeStyle = this.col['--surface'];
    g.lineWidth = 3.5;
    g.lineJoin = 'round';
    g.strokeText(s, x, y);
    g.fillStyle = col;
    g.fillText(s, x, y);
  }

  private arrow(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    len: number,
    col: string,
    name: string,
    lw: number,
  ): void {
    g.beginPath();
    if (Math.abs(len) >= 2) {
      const s = Math.sign(len),
        h = Math.min(9, Math.abs(len)),
        e = x + len,
        /* 軸と先をつないだ 1 つの形にして、縁を外側だけに付ける */
        neck = e - s * h,
        w = Math.min(lw / 2, 5);
      g.moveTo(x, y - w);
      g.lineTo(neck, y - w);
      g.lineTo(neck, y - 5);
      g.lineTo(e, y);
      g.lineTo(neck, y + 5);
      g.lineTo(neck, y + w);
      g.lineTo(x, y + w);
      g.closePath();
    } else g.arc(x, y, 2.5, 0, 2 * Math.PI);
    this.edged(g, col);
    g.font = `600 13px ${this.mono}`;
    g.textBaseline = 'middle';
    g.textAlign = len >= 0 ? 'right' : 'left';
    this.text(g, name, x + (len >= 0 ? -7 : 7), y + 0.5, col);
    g.textBaseline = 'alphabetic';
  }
}
