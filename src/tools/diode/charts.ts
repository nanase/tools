/** 特性曲線・静電容量・受信の強さ・波形のグラフ */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { minus } from '@lib/num/format';
import { cssVars } from '@lib/ui/theme';
import { best, gain, HEARD, STATIONS } from './demos';
import { CV_MIN, current, farad, type Kind } from './device';
import { type G, text } from './paint';

/** 描く場所。w・h は CSS の px、c は CSS 変数の色を読む */
export interface Open {
  g: G;
  w: number;
  h: number;
  c: (v: string) => string;
}
export function open(cv: HTMLCanvasElement): Open | null {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return null;
  g.clearRect(0, 0, w, h);
  return { g, w, h, c: cssVars() };
}

type P = readonly [number, number];
function line({ g }: Open, ps: readonly P[], color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.beginPath();
  for (const p of ps) g.lineTo(...p);
  g.stroke();
}
/** 1 本の直線 */
const rule = (o: Open, x: number, y: number, X: number, Y: number, color: string, width = 1): void =>
  line(
    o,
    [
      [x, y],
      [X, Y],
    ],
    color,
    width,
  );
function point({ g, c }: Open, x: number, y: number): void {
  g.beginPath();
  g.arc(x, y, 6.5, 0, 7);
  g.fillStyle = c('--ink');
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = c('--screen');
  g.stroke();
}
/** 四角の中だけに描く */
function within({ g }: Open, x: number, y: number, w: number, h: number, draw: () => void): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  draw();
  g.restore();
}
const inkOf = (o: Open) => ({ px: 12, color: o.c('--screen-ink'), weight: 500 });
/** 種類ごとの曲線の色 */
const TINT: Record<Kind['id'], string> = { pn: '--ch2', sb: '--ch1', zd: '--accent', ph: '--ch2', vc: '--ch2' };

/* ---------- 特性曲線 ---------- */
/** 逆方向と順方向の横軸の端 [V]。目盛りの幅が違う */
const RV = 12,
  FV = 1;
export interface IvState {
  kind: Kind;
  /** ダイオードごとの、いまの電圧 [V] と電流 [A] */
  at: readonly { v: number; i: number }[];
  /** 縦軸の上限 [mA]。1 未満なら目盛りを µA で書く */
  top: number;
  lx?: number;
  /** 電流の粒が流れるか。中を見る場面で、入力欄と同じ色を 0 の軸に付ける */
  flows?: (i: number) => boolean;
}
export function ivChart(o: Open, { kind, at, top, lx = 0, flows }: IvState): void {
  const { g, w, h, c } = o,
    ink = inkOf(o),
    [l, r, t, b] = [14, w - 14, 26, h - 30],
    zero = l + (r - l) * 0.44,
    mid = (t + b) / 2,
    X = (v: number): number => (v < 0 ? zero + (v / RV) * (zero - l) : zero + (v / FV) * (r - zero)),
    V = (x: number): number => (x < zero ? ((x - zero) / (zero - l)) * RV : ((x - zero) / (r - zero)) * FV),
    Y = (m: number): number => mid - (m / top) * (mid - t),
    small = top < 1,
    wide = w > 460;
  /* 逆方向は 1 目盛りの電圧が違うので、背景を分ける */
  g.save();
  g.globalAlpha = 0.45;
  g.fillStyle = c('--grid');
  g.fillRect(l, t, zero - l, b - t);
  g.restore();
  for (const v of [-12, -10, -8, -6, -4, -2, 0.2, 0.4, 0.6, 0.8, 1]) {
    rule(o, X(v), t, X(v), b, c('--grid'));
    if ((wide && v !== -10) || [-12, -6, 0.4, 0.8].includes(v))
      text(g, minus(String(v)), X(v), b + 14, { ...ink, align: v === -12 ? 'left' : 'center' });
  }
  for (const m of [-1, -0.5, 0.5, 1].map((q) => q * top)) {
    rule(o, l, Y(m), r, Y(m), c('--grid'));
    text(g, minus(String(Math.round(m * (small ? 1000 : 1)))), zero - 6, Y(m) + (m > 0 ? 9 : -8), {
      ...ink,
      align: 'right',
      halo: c('--screen'),
    });
  }
  rule(o, l, mid, r, mid, c('--grid-2'));
  rule(o, zero, t, zero, b, c('--grid-2'));
  if (flows) flowAxis(o, l, r, mid, (x) => flows(current(kind, V(x), lx)));
  text(g, '0', zero, b + 14, ink);
  text(g, '逆方向（2 V ごと）', l, 12, { ...ink, align: 'left' });
  text(g, '順方向（0.2 V ごと）', r, 12, { ...ink, align: 'right' });
  const unit = small ? 'µA' : 'mA';
  text(g, wide ? `電流（${unit}）` : unit, zero, 12, ink);

  const curve = (lux: number): P[] => {
    const ps: P[] = [];
    for (let x = l; x <= r; x++)
      ps.push([x, Y(Math.max(-top * 1.3, Math.min(top * 1.3, current(kind, V(x), lux) * 1000)))]);
    return ps;
  };
  within(o, l, t - 1, r - l, b - t + 2, () => {
    if (lx) line(o, curve(0), c('--ink-3'), 1.6);
    line(o, curve(lx), c(TINT[kind.id]), 3.2);
  });
  for (const p of at) point(o, Math.max(l, Math.min(r, X(p.v))), Math.max(t, Math.min(b, Y(p.i * 1000))));
}
/** 電流が流れる範囲を、入力欄と同じ色で 0 の軸に塗る */
function flowAxis(o: Open, l: number, r: number, y: number, on: (x: number) => boolean): void {
  const { g, c } = o;
  for (let x = l; x < r; x += 2) {
    g.fillStyle = c(on(x + 1) ? '--dio-on' : '--dio-off');
    g.fillRect(x, y - 3, 2, 6);
  }
}

/* ---------- 可変容量 ---------- */
/** 逆方向の電圧と静電容量。vr はいまの電圧 [V] */
export function cvChart(o: Open, vr: number): void {
  const { g, w, h, c } = o,
    ink = inkOf(o),
    [l, r, t, b] = [38, w - 14, 26, h - 30],
    X = (v: number): number => l + (v / 10) * (r - l),
    Y = (p: number): number => b - (p / 60) * (b - t),
    curve = (a: number, z: number): P[] =>
      Array.from({ length: 61 }, (_, i) => a + ((z - a) * i) / 60).map((v) => [X(v), Y(farad(v))]);
  for (const v of [0, 2, 4, 6, 8, 10]) {
    rule(o, X(v), t, X(v), b, c(v ? '--grid' : '--grid-2'));
    text(g, String(v), X(v), b + 14, { ...ink, align: v === 10 ? 'right' : 'center' });
  }
  for (const p of [0, 20, 40, 60]) {
    rule(o, l, Y(p), r, Y(p), c(p ? '--grid' : '--grid-2'));
    text(g, String(p), l - 6, Y(p), { ...ink, align: 'right' });
  }
  text(g, '静電容量（pF）', 6, 12, { ...ink, align: 'left' });
  text(g, '逆方向の電圧（V）', r, 12, { ...ink, align: 'right' });
  g.setLineDash([4, 5]);
  line(o, curve(0, CV_MIN), c(TINT.vc), 2);
  g.setLineDash([]);
  text(g, '推定', X(0.8), Y(farad(0.4)) - 4, { ...ink, align: 'left' });
  line(o, curve(CV_MIN, 10), c(TINT.vc), 3.2);
  point(o, X(Math.min(10, vr)), Y(farad(vr)));
}

/** 周波数ごとの受信の強さと放送局。f0 は合わせた周波数 [MHz] */
export function tuneChart(o: Open, f0: number): void {
  const { g, w, h, c } = o,
    ink = inkOf(o),
    [l, r, t, b] = [14, w - 14, 40, h - 30],
    X = (f: number): number => l + ((f - 74) / 24) * (r - l),
    Y = (v: number): number => b - v * (b - t),
    on = best(f0);
  for (const f of [76, 80, 84, 88, 92, 96]) {
    rule(o, X(f), t, X(f), b, c('--grid'));
    text(g, String(f), X(f), b + 14, ink);
  }
  rule(o, l, b, r, b, c('--grid-2'));
  text(g, 'MHz', r, b + 14, { ...ink, align: 'right' });
  STATIONS.forEach((s, i) => {
    const x = X(s),
      bar = (y: number, color: string, width: number): void => rule(o, x, b, x, y, color, width);
    bar(t, c('--ink-3'), 1.5);
    bar(Y(gain(s, f0)), c('--ch1'), 9);
    text(g, stationName(i), x, 22, {
      px: 13,
      weight: 700,
      color: c(on.k === i && on.g > HEARD ? '--ink' : '--screen-ink'),
    });
  });
  within(o, l, 0, r - l, h, () =>
    line(
      o,
      Array.from({ length: 241 }, (_, i) => 74 + i / 10).map((f): P => [X(f), Y(gain(f, f0))]),
      c('--ch2'),
      2.6,
    ),
  );
}
export const stationName = (k: number): string => `${'ABC'[k]} 局`;

/* ---------- 波形 ---------- */
export interface WaveState {
  /** 測った値の並び [時刻, 値…]。時刻の単位は s */
  hist: readonly (readonly number[])[];
  now: number;
  /** 横軸の長さ [s]。1 秒より短ければ、目盛りは 10 ms ごと */
  span: number;
  range: readonly [number, number];
  /** 線の色。hist の値の順 */
  traces: readonly string[];
}
/** 右端がいまの波形 */
export function waveChart(o: Open, { hist, now, span, range: [lo, hi], traces }: WaveState): void {
  const { g, w, h, c } = o,
    ink = inkOf(o),
    [l, r, t, b] = [48, w - 12, 14, h - 26],
    Y = (v: number): number => b - ((v - lo) / (hi - lo)) * (b - t),
    X = (a: number): number => r - ((now - a) / span) * (r - l),
    tick = span < 1 ? 0.01 : 1,
    d = [1, 2, 3, 5, 6, 10, 20, 50, 100].find((q) => (hi - lo) / q <= 5) ?? 100;
  const vs: number[] = [];
  for (let v = Math.ceil(lo / d) * d; v <= hi; v += d) vs.push(v);
  for (const v of vs) {
    rule(o, l, Y(v), r, Y(v), c(v ? '--grid' : '--grid-2'));
    text(g, minus(String(v)) + (v === vs.at(-1) ? ' V' : ''), l - 6, Y(v), { ...ink, align: 'right' });
  }
  for (let a = Math.ceil((now - span) / tick) * tick; a <= now; a += tick)
    if (X(a) > l) rule(o, X(a), t, X(a), b, c('--grid'));
  text(g, `1 目盛り ${tick < 1 ? `${tick * 1000} ms` : `${tick} 秒`}`, r, h - 10, { ...ink, align: 'right' });
  within(o, l, 0, r - l, h, () => {
    traces.forEach((q, k) => {
      const ps = hist.map((s): P => [X(s[0]), Y(s[k + 1])]);
      line(o, ps, c(q), q === '--ink-3' ? 2 : 3.2);
    });
  });
}
