/** 映像と並べるグラフ。横軸は時刻、縦軸は左右に 1 つずつ。飛行は計算済みなので、これからの分も薄い線で描く */
import type { Ev } from './events';
import { clock } from './line';
import type { Flight, State } from './track';
import { clamp, len } from './vec';

type Unit = 'm' | 'v' | '';
interface Item {
  k: string;
  name: string;
  unit: string;
  /** m は 10 km から km で、v は選んだ速度の単位で表す */
  as: Unit;
  /** 縦軸の幅の下限 */
  span: number;
  get: (s: State) => number;
}
const C = 273.15,
  /* 高度 100 km より上は、気温が意味を持たないほど空気が薄い */
  thin = (s: State, v: number) => (s.pos[1] > 100e3 ? Number.NaN : v);
/** 縦軸に選べる値。計器と同じ順と名前 */
export const ITEMS: readonly Item[] = [
  { k: 'h', name: '高度', unit: '', as: 'm', span: 20, get: (s) => s.alt },
  { k: 'v', name: '速度', unit: '', as: 'v', span: 4, get: (s) => len(s.vel) },
  { k: 'path', name: '行程距離', unit: '', as: 'm', span: 20, get: (s) => s.path },
  { k: 'away', name: '直線距離', unit: '', as: 'm', span: 20, get: (s) => len(s.pos) },
  { k: 'ts', name: '表面温度', unit: '℃', as: '', span: 4, get: (s) => s.Ts - C },
  { k: 'g', name: '加速度計', unit: 'G', as: '', span: 2, get: (s) => s.g },
  { k: 'q', name: '動圧', unit: 'kPa', as: '', span: 0.4, get: (s) => s.q / 1e3 },
  { k: 'ta', name: '外気温', unit: '℃', as: '', span: 4, get: (s) => thin(s, s.Ta - C) },
  { k: 'p', name: '気圧', unit: 'hPa', as: '', span: 0.4, get: (s) => s.p / 100 },
  { k: 'f', name: '推進薬の残り', unit: 'kg', as: '', span: 4, get: (s) => s.fuel },
];
/** 時間の幅 [s]。0 は打ち上げから着地まで */
export const SPANS = [
  [30, '30 秒間'],
  [60, '1 分間'],
  [300, '5 分間'],
  [0, '全体'],
] as const;
const HUE = ['#52c4dd', '#f2c230'] as const;
const DT = 0.1,
  INK = '#dfe3e0',
  DIM = '#a9b2b7',
  GRID = 'rgb(255 255 255 / .1)',
  FONT = '12px system-ui,sans-serif',
  STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
interface Axis {
  lo: number;
  hi: number;
  step: number;
}
/** 4 等分した目盛りが切りのよい数になり、値がすべて入る範囲 */
export function range(a: number, b: number, span: number): Axis {
  if (b - a < span) {
    const m = (a + b) / 2;
    [a, b] = a >= 0 && m < span / 2 ? [0, span] : [m - span / 2, m + span / 2];
  }
  if (a > 0 && a < b * 0.4) a = 0;
  for (let e = Math.floor(Math.log10((b - a) / 4)); ; e++)
    for (const m of STEPS) {
      const step = m * 10 ** e,
        lo = Math.floor(a / step + 1e-6) * step;
      if (lo + 4 * step >= b - step * 1e-6) return { lo, hi: lo + 4 * step, step };
    }
}
const show = (v: number, step: number): string => {
  const d = [0, 1, 2].find((n) => Math.abs(step * 10 ** n - Math.round(step * 10 ** n)) < 1e-6) ?? 3;
  return (Math.abs(v) < step * 1e-6 ? 0 : v)
    .toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d })
    .replace('-', '−');
};
export interface Opt {
  /** 左右の縦軸の値。右はなくてもよい */
  keys: readonly [string, string];
  span: number;
  kmh: boolean;
  /** 前に描いてからの時間 [s]。0 なら縦軸をすぐに合わせる */
  dt: number;
}
export class Graph {
  private f: Flight | null = null;
  private evs: readonly Ev[] = [];
  private data = new Map<string, Float32Array>();
  private readonly ax: (Axis | null)[] = [null, null];
  private readonly was: string[] = ['', ''];
  /** 最後に描いた横軸。ドラッグを時刻に直すのに使う */
  private view = { a: 0, w: 1, l: 0, p: 1 };
  /** 縦軸がまだ動いている */
  busy = false;
  load(f: Flight, evs: readonly Ev[]): void {
    this.f = f;
    this.evs = evs.filter((e) => e.big);
    this.data = new Map();
    this.ax.fill(null);
  }
  private row(k: string): Float32Array {
    let d = this.data.get(k);
    if (!d) {
      const f = this.f as Flight,
        get = (ITEMS.find((i) => i.k === k) as Item).get;
      d = Float32Array.from({ length: Math.ceil(f.end / DT) + 1 }, (_, i) => get(f.at(Math.min(f.end, i * DT))));
      this.data.set(k, d);
    }
    return d;
  }
  /** 横に x [px] 動いた分の時間 */
  per(x: number): number {
    return (x / this.view.p) * this.view.w;
  }
  /** 左の端から x [px] の時刻 */
  at(x: number): number {
    return this.view.a + this.per(x - this.view.l);
  }
  /** 時刻 t を今として描く */
  draw(cv: HTMLCanvasElement, t: number, o: Opt): void {
    const f = this.f,
      r = Math.min(2, devicePixelRatio || 1),
      W = cv.clientWidth,
      H = cv.clientHeight,
      c = cv.getContext('2d');
    this.busy = false;
    if (!f || !c || !W || !H) return;
    if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) {
      cv.width = Math.round(W * r);
      cv.height = Math.round(H * r);
    }
    c.setTransform(r, 0, 0, r, 0, 0);
    c.clearRect(0, 0, W, H);
    const L = 50,
      R = o.keys[1] ? 50 : 16,
      T = 30,
      B = 24,
      p = W - L - R,
      h = H - T - B,
      w = o.span && o.span < f.end ? o.span : f.end,
      /* 今を 3/4 の位置に置く。打ち上げの直後と着地の前は、両端に合わせる */
      a = clamp(t - w * 0.75, 0, f.end - w),
      X = (s: number) => L + ((s - a) / w) * p,
      i0 = Math.max(0, Math.floor(a / DT)),
      i1 = Math.ceil((a + w) / DT);
    this.view = { a, w, l: L, p };
    c.font = FONT;
    c.lineWidth = 1;
    /* 横軸 */
    const gap = [5, 10, 30, 60, 120, 300, 600].find((g) => (g / w) * p >= 52) ?? 600;
    c.textAlign = 'center';
    for (let s = Math.ceil(a / gap) * gap; s <= a + w + 1e-6; s += gap) {
      const x = X(s);
      c.fillStyle = GRID;
      c.fillRect(Math.round(x), T, 1, h);
      if (Math.abs(x - X(t)) < 36) continue;
      c.fillStyle = DIM;
      c.fillText(clock(s), clamp(x, L - 8, W - R + 8), H - 7);
    }
    /* 主な出来事 */
    const near = this.evs.filter((e) => X(e.t) >= L && X(e.t) <= W - R);
    c.fillStyle = 'rgb(255 255 255 / .3)';
    for (const e of near) for (let y = T; y < T + h; y += 6) c.fillRect(Math.round(X(e.t)), y, 1, 3);
    const now = X(t);
    for (const n of [0, 1]) {
      const it = ITEMS.find((i) => i.k === o.keys[n]);
      if (!it) {
        this.ax[n] = null;
        continue;
      }
      const d = this.row(it.k);
      let lo = Infinity,
        hi = -Infinity;
      for (let i = i0; i <= i1 && i < d.length; i++) {
        if (d[i] < lo) lo = d[i];
        if (d[i] > hi) hi = d[i];
      }
      if (lo > hi) [lo, hi] = [0, 1];
      const km = it.as === 'm' && hi >= 10e3,
        k = km ? 1e-3 : it.as === 'v' && o.kmh ? 3.6 : 1,
        unit = it.as === 'm' ? (km ? 'km' : 'm') : it.as === 'v' ? (o.kmh ? 'km/h' : 'm/s') : it.unit,
        to = range(lo * k, hi * k, it.span * (km ? 1 : k)),
        tag = it.k + unit,
        old = this.ax[n];
      /* 範囲が変わるときは、短い時間でなめらかに移す */
      let ax = to;
      if (old && this.was[n] === tag && o.dt > 0) {
        const m = 1 - Math.exp(-o.dt / 0.1);
        ax = { lo: old.lo + (to.lo - old.lo) * m, hi: old.hi + (to.hi - old.hi) * m, step: to.step };
        if (Math.abs(ax.lo - to.lo) + Math.abs(ax.hi - to.hi) < to.step * 0.01) ax = to;
        else this.busy = true;
      }
      this.ax[n] = ax;
      this.was[n] = tag;
      const Y = (v: number) => T + h - ((v - ax.lo) / (ax.hi - ax.lo)) * h,
        x = n ? W - R + 7 : L - 7;
      c.textAlign = n ? 'left' : 'right';
      for (let i = 0; i <= 4; i++) {
        const v = to.lo + i * to.step,
          y = Y(v);
        if (y < T - 2 || y > T + h + 2) continue;
        if (!n) {
          c.fillStyle = GRID;
          c.fillRect(L, Math.round(y), p, 1);
        }
        c.fillStyle = DIM;
        c.fillText(show(v, to.step), x, y + 4);
      }
      /* 線。1 画素に点がいくつも入るときは、その中の最小と最大を結ぶ */
      const path = new Path2D(),
        per = Math.max(1, Math.floor(((w / DT) * 0.5) / p));
      let up = false;
      const pt = (i: number) => {
        const v = d[i];
        if (Number.isNaN(v)) {
          up = false;
          return;
        }
        if (up) path.lineTo(X(i * DT), Y(v * k));
        else path.moveTo(X(i * DT), Y(v * k));
        up = true;
      };
      for (let i = i0 - (i0 % per); i <= i1 && i < d.length; i += per) {
        let q = i,
          s = i;
        for (let j = i; j < i + per && j < d.length; j++) {
          if (d[j] < d[q]) q = j;
          if (d[j] > d[s]) s = j;
        }
        pt(Math.min(q, s));
        if (q !== s) pt(Math.max(q, s));
      }
      c.lineJoin = 'round';
      c.strokeStyle = HUE[n];
      for (const past of [false, true]) {
        c.save();
        c.beginPath();
        if (past) c.rect(L, T - 3, clamp(now - L, 0, p), h + 6);
        else c.rect(clamp(now, L, L + p), T - 3, L + p - clamp(now, L, L + p), h + 6);
        c.clip();
        c.globalAlpha = past ? 1 : 0.38;
        c.lineWidth = past ? 2 : 1.5;
        c.stroke(path);
        c.restore();
      }
      /* 今の値 */
      const v = it.get(f.at(t)) * k,
        num = Number.isNaN(v)
          ? '—'
          : v.toLocaleString('en', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace('-', '−');
      c.font = '600 15px system-ui,sans-serif';
      const wide = c.measureText(num).width;
      c.font = FONT;
      const s = c.measureText(unit).width,
        x0 = n ? W - 12 - s - 5 - wide - 24 : 12;
      c.fillStyle = HUE[n];
      c.fillRect(x0, 11, 16, 3);
      c.textAlign = 'left';
      c.fillStyle = DIM;
      c.fillText(unit, x0 + 24 + wide + 5, 17);
      c.fillStyle = INK;
      c.font = '600 15px system-ui,sans-serif';
      c.fillText(num, x0 + 24, 17);
      c.font = FONT;
      if (!Number.isNaN(v)) {
        c.beginPath();
        c.arc(now, Y(v), 4.5, 0, 7);
        c.fillStyle = HUE[n];
        c.strokeStyle = '#12171b';
        c.lineWidth = 2;
        c.fill();
        c.stroke();
      }
    }
    /* 出来事の名前。線の上でも読めるように縁取り、前の名前と重なるものは出さない */
    c.textAlign = 'left';
    c.strokeStyle = '#12171b';
    c.lineWidth = 4;
    let free = L;
    for (const e of near) {
      const n = c.measureText(e.name).width,
        l = Math.min(X(e.t) + 5, W - R - n);
      if (l < free) continue;
      c.strokeText(e.name, l, T + 14);
      c.fillStyle = INK;
      c.fillText(e.name, l, T + 14);
      free = l + n + 8;
    }
    /* 今 */
    c.fillStyle = 'rgb(255 255 255 / .75)';
    c.globalCompositeOperation = 'destination-over';
    c.fillRect(now - 0.5, T, 1, h);
    c.globalCompositeOperation = 'source-over';
    /* 横軸の上に今の時刻を出す */
    const s = clock(t);
    c.font = '700 12px system-ui,sans-serif';
    const n = c.measureText(s).width + 12,
      l = clamp(now - n / 2, 4, W - n - 4);
    c.fillStyle = '#fff';
    c.beginPath();
    c.roundRect(l, H - 20, n, 18, 5);
    c.fill();
    c.fillStyle = '#12171b';
    c.fillText(s, l + 6, H - 7);
    /* 薄い線が、これからの値だとわかるようにする */
    c.font = FONT;
    if (L + p - now > 70) {
      c.fillStyle = DIM;
      c.strokeStyle = '#12171b';
      c.lineWidth = 4;
      c.strokeText('この先 →', now + 8, T + h - 8);
      c.fillText('この先 →', now + 8, T + h - 8);
    }
  }
}
