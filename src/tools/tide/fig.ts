/**
 * 潮の満ち引きの図の共通の部品（色・写真・文字）と、港の潮位のグラフ・今日の月の形。引力の図は sky.ts、港の岸の風景は harbor.ts。
 * 色はページの CSS 変数から読む（readCols）。キャンバスの大きさは CSS に合わせる
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { moonFace, type Tex } from './globe';

export const COL = {
  grid: '',
  ink: '',
  ink2: '',
  ink3: '',
  inset: '',
  on: '',
  hi: '',
  lo: '',
  sea: '',
  land: '',
  space: '',
  moon: '',
  moonDark: '',
  mono: '',
  sans: '',
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  COL.grid = v('--grid');
  COL.ink = v('--ink');
  COL.ink2 = v('--ink-2');
  COL.ink3 = v('--ink-3');
  COL.inset = v('--inset');
  COL.on = v('--accent');
  COL.hi = v('--td-hi');
  COL.lo = v('--td-lo');
  COL.sea = v('--td-sea');
  COL.land = v('--td-land');
  COL.space = v('--td-space');
  COL.moon = v('--td-moon');
  COL.moonDark = v('--td-moon-dark');
  COL.mono = v('--mono');
  COL.sans = v('--sans');
}

/* ---------- 写真（地球: NASA Blue Marble、月: NASA SVS の CGI Moon Kit） ---------- */
export const TEX: { earth: Tex | null; moon: Tex | null } = { earth: null, moon: null };
export const dpr = (): number => pixelRatio(2);
/** 月の写真が覆う経度の幅は表側の ±100° だけなので、1 周の幅 MOON_W の真ん中へ置く */
const MOON_W = 1024,
  MOON_FRONT = (MOON_W * 200) / 360;
/** 正距円筒の写真を読み込み、1 周分にして TEX へ入れる。読めなければ写真なし（1 色の円）のまま */
export function loadTex(key: 'earth' | 'moon', src: string, done: () => void): void {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    const moon = key === 'moon',
      w = moon ? MOON_W : img.naturalWidth,
      h = moon ? MOON_W / 2 : img.naturalHeight,
      c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return;
    g.imageSmoothingQuality = 'high';
    if (moon) g.drawImage(img, (w - MOON_FRONT) / 2, 0, MOON_FRONT, h);
    else g.drawImage(img, 0, 0);
    const { data: d } = g.getImageData(0, 0, w, h);
    if (moon) foldBack(d, w, h);
    TEX[key] = { w, h, d };
    done();
  };
  img.src = src;
}
/** 写真のない月の裏側は、縁の近くの模様を折り返して埋める。図では縁に細く見えるだけの所 */
function foldBack(d: Uint8ClampedArray, w: number, h: number): void {
  const px = new Uint32Array(d.buffer),
    m = MOON_FRONT / 2 - 2;
  for (let x = 0; x < w; x++) {
    const o = x + 0.5 - w / 2,
      a = Math.abs(o);
    if (a <= m) continue;
    const from = Math.floor(w / 2 + Math.sign(o) * (m - (a - m) * 0.25));
    for (let y = 0; y < h; y++) px[y * w + x] = px[y * w + from];
  }
}

/** 描く面を用意する（CSS の大きさに合わせる）。隠れていれば null */
export function surface(c: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } | null {
  const w = c.clientWidth,
    h = c.clientHeight;
  if (!w || !h) return null;
  const g = fitContext(c, w, h, dpr());
  if (!g) return null;
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

interface TxtOpt {
  al?: CanvasTextAlign;
  col?: string;
  size?: number;
  w?: number;
  mono?: boolean;
  halo?: string;
}
export function txt(g: CanvasRenderingContext2D, s: string, x: number, y: number, o: TxtOpt = {}): void {
  g.font = `${o.w ?? 500} ${o.size ?? 13}px ${o.mono ? COL.mono : COL.sans}`;
  g.textAlign = o.al ?? 'left';
  g.textBaseline = 'alphabetic';
  if (o.halo) {
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.strokeStyle = o.halo;
    g.strokeText(s, x, y);
  }
  g.fillStyle = o.col ?? COL.ink;
  g.fillText(s, x, y);
}

/** 地上から見た月の形（太陽からの離角 el [°]、0 新月・180 満月）。写真が届くまでは 2 色の円 */
export function moonPhase(g: CanvasRenderingContext2D, x: number, y: number, r: number, el: number): void {
  const e = ((el % 360) + 360) % 360 || 0.01,
    k = Math.cos((e * Math.PI) / 180),
    rx = r * Math.abs(k);
  const face = TEX.moon && moonFace(TEX.moon, Math.round(2 * r * dpr()), e);
  if (face) {
    g.drawImage(face, x - r, y - r, 2 * r, 2 * r);
    g.strokeStyle = COL.ink3;
    g.lineWidth = 0.8;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.stroke();
    return;
  }
  g.fillStyle = COL.moonDark;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.fillStyle = COL.moon;
  g.beginPath();
  if (e < 180) {
    g.arc(x, y, r, -Math.PI / 2, Math.PI / 2, false);
    g.ellipse(x, y, rx, r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  } else {
    g.arc(x, y, r, Math.PI / 2, (3 * Math.PI) / 2, false);
    if (k > 0) g.ellipse(x, y, rx, r, 0, (3 * Math.PI) / 2, Math.PI / 2, true);
    else g.ellipse(x, y, rx, r, 0, -Math.PI / 2, Math.PI / 2, false);
  }
  g.fill();
  g.strokeStyle = COL.ink3;
  g.lineWidth = 0.8;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.stroke();
}

/** 今日の月の形（ページ上の小さなキャンバス） */
export function drawToday(c: HTMLCanvasElement, el: number): void {
  const s = surface(c);
  if (!s) return;
  moonPhase(s.g, s.w / 2, s.h / 2, Math.min(s.w, s.h) / 2 - 2, el);
}

/* ---------- 港の潮位 ---------- */
export type Span = 'day' | 'week' | 'month';
export interface GraphFig {
  span: Span;
  x0: number;
  x1: number;
  curve: readonly [number, number][];
  ex: readonly { ms: number; v: number; hi: boolean }[];
  marks: readonly { ms: number; q: 0 | 1 | 2 | 3 }[];
  /** 再生位置・今 [ms] と、再生位置の潮位 [cm] */
  t: number;
  now: number;
  v: number;
}
const WD = '日月火水木金土';
const jst = (ms: number): Date => new Date(ms + 9 * 3600000);
const hm = (ms: number): string => {
  const d = jst(ms);
  return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

/** 一番低い干潮の潮位 [cm]（2026 年からの 19 年で −30.96）と、点の下に書く時刻がグラフの下の端より上に要る高さ [px] */
const LOWEST = -31,
  LOW_PX = 16;
/**
 * 1 日のグラフの縦の下の端 [cm]。ふだんは −35 で、グラフが低く、一番低い干潮の時刻が横軸の目盛りに重なるときだけ下へ広げる。
 * ph はグラフの高さ [px]
 */
const dayLow = (ph: number): number => Math.min(-35, (LOWEST * ph - LOW_PX * 65) / (ph - LOW_PX));

/** 港の潮位を描き、横軸の左右の端の位置 [px] を返す（押した位置を時刻に直すのに使う） */
export function drawGraph(c: HTMLCanvasElement, f: GraphFig): { left: number; right: number } | null {
  const s = surface(c);
  if (!s) return null;
  const { g, w, h } = s,
    narrow = w < 480,
    L = 42,
    Rr = 8,
    T = 24,
    B = f.span === 'day' ? 28 : 56,
    DAY = 86400000,
    yr = [f.span === 'day' ? dayLow(h - T - B) : -35, 65];
  const X = (t: number) => L + ((t - f.x0) / (f.x1 - f.x0)) * (w - L - Rr),
    Y = (v: number) => T + ((yr[1] - v) / (yr[1] - yr[0])) * (h - T - B);
  g.fillStyle = COL.inset;
  g.fillRect(L, T, w - L - Rr, h - T - B);
  g.lineWidth = 1;
  for (let v = -20; v <= 60; v += 20) {
    g.strokeStyle = COL.grid;
    g.beginPath();
    g.moveTo(L, Y(v));
    g.lineTo(w - Rr, Y(v));
    g.stroke();
    txt(g, (v > 0 ? '+' : '') + v, L - 6, Y(v) + 4, { al: 'right', col: COL.ink3, mono: true });
  }
  const vline = (x: number) => {
    g.strokeStyle = COL.grid;
    g.beginPath();
    g.moveTo(x, T);
    g.lineTo(x, h - B);
    g.stroke();
  };
  if (f.span === 'day')
    for (let hh = 0; hh <= 24; hh += narrow ? 6 : 3) {
      const x = X(f.x0 + hh * 3600000);
      vline(x);
      txt(g, `${hh}時`, x, h - B + 16, {
        al: hh === 0 ? 'left' : hh === 24 ? 'right' : 'center',
        col: COL.ink3,
        size: 12,
      });
    }
  if (f.span === 'week')
    for (let d = 0; d < 7; d++) {
      const u = f.x0 + d * DAY,
        dd = jst(u);
      vline(X(u));
      txt(
        g,
        narrow ? WD[dd.getUTCDay()] : `${dd.getUTCDate()}日（${WD[dd.getUTCDay()]}）`,
        X(u + DAY / 2),
        h - B + 16,
        { al: 'center', col: COL.ink3, size: 12 },
      );
    }
  if (f.span === 'month') {
    const ds = w - L - Rr < 380 ? 10 : 5;
    for (let d = 0; d <= 30; d += ds) {
      const u = f.x0 + d * DAY,
        dd = jst(u);
      txt(g, `${dd.getUTCMonth() + 1}/${dd.getUTCDate()}`, X(u), h - B + 16, {
        al: d === 0 ? 'left' : d === 30 ? 'right' : 'center',
        col: COL.ink3,
        mono: true,
      });
    }
  }
  /* 潮位の線（再生位置より前は濃く） */
  const path = () => {
    g.beginPath();
    for (const [i, [t, v]] of f.curve.entries()) {
      if (i) g.lineTo(X(t), Y(v));
      else g.moveTo(X(t), Y(v));
    }
  };
  path();
  g.strokeStyle = COL.sea;
  g.lineWidth = f.span === 'month' ? 1.2 : 2;
  g.stroke();
  g.save();
  g.beginPath();
  g.rect(L, T, Math.max(0, X(f.t) - L), h - T - B);
  g.clip();
  path();
  g.strokeStyle = COL.ink;
  g.stroke();
  g.restore();
  for (const p of f.ex) {
    const x = X(p.ms),
      y = Y(p.v);
    g.fillStyle = p.hi ? COL.hi : COL.lo;
    g.beginPath();
    g.arc(x, y, f.span === 'day' ? 4.5 : 3, 0, 7);
    g.fill();
    if (f.span === 'day') {
      /* 0 時と 24 時の近くでは、縦軸の数字に重ならず右の端で切れないように、内側へ寄せる */
      const s = hm(p.ms);
      g.font = `700 13px ${COL.mono}`;
      const hw = g.measureText(s).width / 2;
      txt(g, s, Math.min(w - hw - 1, Math.max(L + hw - 2, x)), p.hi ? y - 9 : y + 19, {
        al: 'center',
        col: p.hi ? COL.hi : COL.lo,
        mono: true,
        w: 700,
        size: 13,
      });
    }
  }
  /* 今のマークと再生位置 */
  if (f.now >= f.x0 && f.now <= f.x1) {
    const xt = X(f.now);
    g.strokeStyle = COL.ink;
    g.lineWidth = 1.5;
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(xt, T);
    g.lineTo(xt, h - B);
    g.stroke();
    g.setLineDash([]);
    txt(g, f.span === 'day' ? '今' : '今日', Math.min(w - Rr - 16, Math.max(L + 16, xt)), T - 8, {
      al: 'center',
      w: 700,
      size: 13,
    });
  }
  const xn = X(f.t);
  g.strokeStyle = COL.on;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(xn, T);
  g.lineTo(xn, h - B);
  g.stroke();
  g.fillStyle = COL.on;
  g.beginPath();
  g.arc(xn, Y(f.v), 5, 0, 7);
  g.fill();
  for (const m of f.marks) {
    const x = X(m.ms),
      spring = m.q === 0 || m.q === 2;
    moonPhase(g, x, h - B + 32, 7, m.q * 90);
    txt(g, spring ? '大潮' : '小潮', x, h - B + 53, { al: 'center', col: spring ? COL.hi : COL.lo, w: 700, size: 13 });
  }
  return { left: L, right: w - Rr };
}
