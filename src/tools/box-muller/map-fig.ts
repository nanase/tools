/** 分布の地図。横が曲線の形、縦が点の散らばり方で、色が遠い値の出やすさ、小さな山がその場所の分布を表す */
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { cssVars } from '@lib/ui/theme';
import { COS, N, P_INF, SIN, superellipse } from './curve';
import { farShare } from './density';
import { KNOWN, pOf, type Spot, vOf, xOf, yOf } from './place';
import { EDGE_Y, radiusOf } from './radius';
import { crest, peak } from './relief';

/** 色を計算する格子の数と、塗る絵の画素の数 */
const CELLS = 25,
  TINT_PX = 120;
/** 並べる小さな山の数 */
const COLS = 7,
  ROWS = 5;
/** 今の場所の点の半径と、指でつかめる距離、動かさずに離したとみなす距離 [px] */
const DOT = 11,
  GRAB_PX = 30,
  TAP_PX = 10;
/** 矢印キーで動かす幅 */
const KEY_X = 0.05,
  KEY_V = 0.02;

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
const mix = (a: Rgb, b: Rgb, t: number): string => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(' ')})`;

/** 遠い値の割合を、正規分布の何倍かの常用対数で表した格子 */
export function farGrid(cells = CELLS): Float64Array {
  const base = 0.0027,
    /** 0 に近い割合で対数が大きくなり過ぎないようにする */
    floor = 1e-4,
    out = new Float64Array(cells * cells);
  for (let i = 0; i < cells; i++) {
    const p = pOf(i / (cells - 1)),
      rho = superellipse(p);
    for (let j = 0; j < cells; j++) {
      const r = radiusOf(p, yOf(j / (cells - 1)));
      out[j * cells + i] = Math.log10((farShare(rho, r) + floor) / (base + floor));
    }
  }
  return out;
}

function blank(w: number): { cv: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const cv = document.createElement('canvas');
  cv.width = cv.height = w;
  return { cv, g: cv.getContext('2d') as CanvasRenderingContext2D };
}

export class MapFig {
  private readonly cv: HTMLCanvasElement;
  private readonly css = cssVars();
  private readonly loop = frameLoop((dt) => this.frame(dt), { maxDt: 0.05 });
  private spot: Spot = { p: 2, y: 0, bent: false };
  /** 点の見た目の位置（0〜1） */
  private dot = { X: xOf(2), V: vOf(0) };
  /** 地図の左上と 1 辺 [px] */
  private area = { x: 0, y: 0, size: 1 };
  private grid: Float64Array | null = null;
  private tint: HTMLCanvasElement | null = null;
  private hills: { cv: HTMLCanvasElement; size: number } | null = null;

  constructor(
    private readonly box: HTMLElement,
    private readonly onPick: (p: number, y: number) => void,
  ) {
    this.cv = $<HTMLCanvasElement>('canvas', box);
    this.listen();
    new ResizeObserver(() => this.loop.resume()).observe(box);
  }

  /** 点を spot へ動かす */
  show(spot: Spot, snap = RM.matches): void {
    this.spot = { ...spot };
    if (snap) this.dot = { X: xOf(spot.p), V: vOf(spot.y) };
    this.loop.resume();
  }
  /** 配色が変わったので塗り直す */
  recolor(): void {
    this.tint = null;
    this.hills = null;
    this.loop.resume();
  }

  private frame(dt: number): boolean {
    const X = xOf(this.spot.p),
      V = vOf(this.spot.y),
      { dot } = this,
      k = 1 - Math.exp(-dt * 14),
      done = Math.abs(X - dot.X) + Math.abs(V - dot.V) < 0.0006;
    this.dot = done ? { X, V } : { X: dot.X + (X - dot.X) * k, V: dot.V + (V - dot.V) * k };
    this.draw();
    return !done;
  }

  /* ---------- 絵 ---------- */
  private paintTint(): HTMLCanvasElement {
    this.grid ??= farGrid();
    const { cv, g } = blank(TINT_PX),
      { grid } = this,
      im = g.createImageData(TINT_PX, TINT_PX),
      [few, same, many] = ['--bm-few', '--bm-same', '--bm-many'].map((n) => rgb(this.css(n)));
    for (let j = 0; j < TINT_PX; j++)
      for (let i = 0; i < TINT_PX; i++) {
        const a = (i / (TINT_PX - 1)) * (CELLS - 1),
          b = (j / (TINT_PX - 1)) * (CELLS - 1),
          x = Math.min(CELLS - 2, Math.floor(a)),
          y = Math.min(CELLS - 2, Math.floor(b)),
          at = (r: number): number => grid[r * CELLS + x] * (1 - a + x) + grid[r * CELLS + x + 1] * (a - x),
          v = at(y) * (1 - b + y) + at(y + 1) * (b - y),
          t = 0.85 * Math.min(1, Math.abs(v) / (v < 0 ? 1.45 : 1.9)) ** 0.8,
          to = v < 0 ? few : many,
          q = (j * TINT_PX + i) * 4;
        for (let k = 0; k < 3; k++) im.data[q + k] = same[k] + (to[k] - same[k]) * t;
        im.data[q + 3] = 255;
      }
    g.putImageData(im, 0, 0);
    return cv;
  }
  /** 小さな山を並べた絵。高さごとの切り口を下から重ねて描く */
  private paintHills(size: number): HTMLCanvasElement {
    const { cv, g } = blank(Math.round(size * 2)),
      w = size / COLS,
      h = size / ROWS,
      low = rgb(this.css('--bm-low')),
      high = rgb(this.css('--bm-high')),
      LAYERS = 64;
    g.scale(2, 2);
    for (let j = 0; j < ROWS; j++)
      for (let i = 0; i < COLS; i++) {
        const p = pOf((i + 0.5) / COLS),
          radius = radiusOf(p, yOf((j + 0.5) / ROWS)),
          rho = superellipse(p),
          R = radius.end < 9 ? radius.end : 5,
          top = crest(radius),
          /* 縁が高い（すり鉢の形）か、上が平らか */
          bowl = radius.end < 9 && radius.height(R * 0.9) > radius.height(0) * 1.001,
          flat = !bowl && radius.height(R * 0.5) === radius.height(0),
          k = (w * 0.44) / Math.max(2.6, Math.min(3.4, R * 1.15)),
          H = h * 0.5 * peak(radius, rho),
          cx = (i + 0.5) * w,
          base = (j + 0.68) * h;
        const path = (r: number): void => {
          for (let q = 0; q <= N; q += 6) {
            const n = q % N,
              x = cx + rho[n] * COS[n] * r * k,
              y = -rho[n] * SIN[n] * r * k * 0.5;
            if (q) g.lineTo(x, y);
            else g.moveTo(x, y);
          }
          g.closePath();
        };
        for (let l = 1; l <= LAYERS; l++) {
          const z = l / LAYERS;
          let a = 0,
            b = R;
          /* 高さが z になる半径 */
          for (let t = 0; t < 26; t++) {
            const m = (a + b) / 2;
            if (Math.min(1, radius.height(m) / top) >= z !== bowl) a = m;
            else b = m;
          }
          const r = flat ? R : (a + b) / 2;
          g.save();
          g.translate(0, base - z * H);
          g.beginPath();
          path(bowl ? R : Math.min(r, 2.7));
          if (bowl && r > 0.02) path(r);
          const paint = mix(low, high, z ** 0.8);
          g.fillStyle = paint;
          g.globalAlpha = bowl || flat ? 1 : Math.min(1, 0.03 + z * 3);
          g.fill('evenodd');
          if (bowl) {
            /* 縁が薄いときも、重ねた切り口の間がすけないようにする */
            g.beginPath();
            path(R);
            g.strokeStyle = paint;
            g.lineWidth = 1.2;
            g.stroke();
          }
          g.restore();
        }
      }
    return cv;
  }

  private draw(): void {
    const s = clearedSurface(this.cv);
    if (!s) return;
    const { g, w, h } = s,
      narrow = w < 460,
      left = narrow ? 54 : 100,
      size = Math.min(w - left - 12, h - (narrow ? 44 : 56) - 12);
    if (size < 40) return;
    this.area = { x: left, y: 12, size };
    this.tint ??= this.paintTint();
    if (this.hills?.size !== size) this.hills = { cv: this.paintHills(size), size };
    g.imageSmoothingEnabled = true;
    g.drawImage(this.tint, left, 12, size, size);
    g.drawImage(this.hills.cv, left, 12, size, size);
    g.textBaseline = 'middle';
    this.lines(g);
    this.names(g, narrow);
    this.axes(g, narrow);
    this.mark(g, narrow);
  }
  private readonly px = (X: number): number => this.area.x + X * this.area.size;
  private readonly py = (V: number): number => this.area.y + V * this.area.size;

  /** 円の縦線と、独立になる太い線（横線と、右の辺のうち下の端を除いた所） */
  private lines(g: CanvasRenderingContext2D): void {
    const { px, py } = this,
      seg = (x0: number, y0: number, x1: number, y1: number): void => {
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
      };
    g.strokeStyle = this.css('--ink');
    g.lineWidth = 1;
    g.beginPath();
    seg(px(xOf(2)), py(0), px(xOf(2)), py(1));
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    seg(px(0), py(vOf(0)), px(1) - 1, py(vOf(0)));
    seg(px(1) - 1, py(0), px(1) - 1, py(vOf(EDGE_Y) - 0.012));
    g.stroke();
  }
  /** 地の付いた文字 */
  private tag(g: CanvasRenderingContext2D, t: string, x: number, y: number, align: number, strong = false): void {
    const w = g.measureText(t).width,
      x0 = x - w * align;
    g.fillStyle = this.css('--surface');
    g.globalAlpha = 0.86;
    g.beginPath();
    g.roundRect(x0 - 4, y - 9, w + 8, 18, 4);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = this.css(strong ? '--ink' : '--ink-2');
    g.textAlign = 'left';
    g.fillText(t, x0, y + 0.5);
  }
  private names(g: CanvasRenderingContext2D, narrow: boolean): void {
    const { px, py } = this;
    g.font = `600 ${narrow ? 11 : 12.5}px ${this.css('--sans')}`;
    this.tag(g, '太い線では x と y が独立', px(narrow ? 0.985 : 0.69), py(vOf(0)) - 15, narrow ? 1 : 0.5);
    for (const k of KNOWN) {
      const x = px(xOf(k.p)),
        y = py(vOf(k.y)),
        name = (narrow && k.short) || k.name;
      g.beginPath();
      g.arc(x, y, 4, 0, 7);
      g.fillStyle = this.css('--surface');
      g.fill();
      g.strokeStyle = this.css('--ink');
      g.lineWidth = 1.8;
      g.stroke();
      if (k.side === 'above' || k.side === 'below')
        this.tag(g, name, x, y + (k.side === 'above' ? -19 : 19), 0.5, true);
      else {
        /* 太い線の上の名前は下へ、地図の下の端の名前は上へよける */
        const dy = k.y === 0 ? 15 : k.y <= EDGE_Y ? -9 : 0;
        this.tag(g, name, x + (k.side === 'right' ? 14 : -14), y + dy, k.side === 'right' ? 0 : 1, true);
      }
    }
  }
  private axes(g: CanvasRenderingContext2D, narrow: boolean): void {
    const { px, py, area } = this,
      ink = this.css('--ink-2'),
      sans = this.css('--sans'),
      foot = area.y + area.size;
    g.strokeStyle = this.css('--grid-2');
    g.lineWidth = 1;
    g.strokeRect(area.x + 0.5, area.y + 0.5, area.size, area.size);
    g.strokeStyle = g.fillStyle = ink;
    g.lineWidth = 1.6;
    for (const p of [0.5, 1, 2, 4, P_INF]) {
      const rho = superellipse(p),
        r = narrow ? 7 : 9,
        x = Math.min(px(xOf(p)), px(1) - 9);
      g.beginPath();
      for (let i = 0; i < N; i += 8) g.lineTo(x + rho[i] * COS[i] * r, foot + 16 - rho[i] * SIN[i] * r);
      g.closePath();
      g.stroke();
    }
    g.textAlign = 'center';
    g.font = `12px ${sans}`;
    g.fillText('曲線の形', area.x + area.size / 2, foot + (narrow ? 34 : 42));
    if (!narrow) {
      g.save();
      g.translate(10, area.y + area.size * 0.68);
      g.rotate(-Math.PI / 2);
      g.fillText('点の散らばり方', 0, 0);
      g.restore();
    }
    /* 散らばり方の絵。share は中心からの距離（0〜1）ごとの濃さ */
    const cloud = (V: number, name: string, share: (r: number) => number): void => {
      const R = narrow ? 11 : 15,
        x = area.x - (narrow ? 26 : 38),
        y = py(V);
      for (let r = R; r > 0; r--) {
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fillStyle = this.css('--screen');
        g.fill();
        g.globalAlpha = share(r / R);
        g.fillStyle = ink;
        g.fill();
        g.globalAlpha = 1;
      }
      g.font = `${narrow ? 10 : 11}px ${sans}`;
      g.fillText(name, x, y + (narrow ? 18 : 25));
    };
    cloud(vOf(0.72), narrow ? '遠く' : '遠くまで散る', (r) => 0.95 * (1 + 22 * r * r) ** -1.1);
    cloud(vOf(0), narrow ? '中央' : '中央に集まる', (r) => 0.85 * Math.exp(-4 * r * r));
    cloud(vOf(-0.6), narrow ? '均等' : '内側に均等', () => 0.5);
    cloud(narrow ? 0.95 : 0.93, narrow ? '線の上' : '曲線の上だけ', (r) => (r > 0.86 ? 0.95 : 0));
  }
  /** 今の場所 */
  private mark(g: CanvasRenderingContext2D, narrow: boolean): void {
    const { px, py, dot, spot } = this;
    g.font = `600 ${narrow ? 11 : 12.5}px ${this.css('--sans')}`;
    g.beginPath();
    g.arc(px(dot.X), py(dot.V), DOT, 0, 7);
    if (spot.bent) {
      /* 曲げた曲線は地図の上にない。曲げる前の場所だけを残す */
      g.setLineDash([4, 3]);
      g.strokeStyle = this.css('--bm-now');
      g.lineWidth = 2.5;
      g.stroke();
      g.setLineDash([]);
      this.tag(g, narrow ? '自由な形' : '自由な形は地図の外', px(0) + 10, py(0) + 16, 0, true);
      return;
    }
    g.fillStyle = this.css('--bm-now');
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = this.css('--surface');
    g.stroke();
    if (spot.p >= P_INF) this.tag(g, '正方形では縦に動かしても同じ', px(1) - 10, py(0.62), 1);
  }

  /* ---------- 操作 ---------- */
  /** 地図の上の位置（0〜1）を選ぶ。名前のある場所と、円・ひし形・独立の線の近くでは、そこへ吸い付く */
  private pick(X: number, V: number): void {
    const near = DOT / this.area.size,
      hit = KNOWN.find((k) => Math.hypot(xOf(k.p) - X, vOf(k.y) - V) < near * 1.25);
    if (hit) {
      this.onPick(hit.p, hit.y);
      return;
    }
    const p = [2, 1].find((q) => Math.abs(xOf(q) - X) < near * 0.6) ?? pOf(X),
      y = Math.abs(vOf(0) - V) < near * 0.6 ? 0 : V > 0.985 ? -1 : yOf(V);
    this.onPick(p, y);
  }
  private listen(): void {
    const { box } = this;
    /** 点から離れた所に触れた指。動かさずに離したら、そこを選ぶ */
    let tap: { id: number; x: number; y: number } | null = null,
      want: PointerEvent | null = null;
    const at = (e: { clientX: number; clientY: number }): [number, number] => {
        const b = this.cv.getBoundingClientRect(),
          { x, y, size } = this.area;
        return [(e.clientX - b.left - x) / size, (e.clientY - b.top - y) / size];
      },
      go = (e: PointerEvent): void => {
        const first = !want;
        want = e;
        /* 分布の計算は、1 コマに 1 回だけにする */
        if (first)
          requestAnimationFrame(() => {
            if (want) this.pick(...at(want));
            want = null;
          });
      },
      onDot = (e: { clientX: number; clientY: number }): boolean => {
        const [X, V] = at(e);
        return Math.hypot(X - this.dot.X, V - this.dot.V) * this.area.size < GRAB_PX;
      };
    /* 地図の上からも画面を送れるよう、指では点をつかんだときだけ送りを止める */
    box.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1 && onDot(e.touches[0])) e.preventDefault();
      },
      { passive: false },
    );
    box.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (e.pointerType === 'touch' && !onDot(e)) {
        tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
      box.setPointerCapture(e.pointerId);
      go(e);
    });
    box.addEventListener('pointermove', (e) => {
      if (box.hasPointerCapture(e.pointerId) && tap?.id !== e.pointerId) go(e);
    });
    box.addEventListener('pointerup', (e) => {
      if (tap?.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < TAP_PX) go(e);
      tap = null;
    });
    box.addEventListener('pointercancel', () => {
      tap = null;
    });
    const KEYS: Partial<Record<string, readonly [X: number, V: number]>> = {
      ArrowLeft: [-KEY_X, 0],
      ArrowRight: [KEY_X, 0],
      ArrowUp: [0, -KEY_V],
      ArrowDown: [0, KEY_V],
    };
    box.addEventListener('keydown', (e) => {
      const d = KEYS[e.key];
      if (!d || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const round = (v: number): number => Math.round(v * 1000) / 1000,
        X = round(xOf(this.spot.p) + d[0]),
        V = round(vOf(this.spot.y) + d[1]);
      this.onPick(d[0] ? pOf(X) : this.spot.p, d[1] ? yOf(V) : this.spot.y);
    });
  }
}
