/** グラフ: 出力特性と負荷線、伝達特性、電圧どうしの関係、電流の波形 */
import { text } from '@lib/circuit/carrier';
import { inkOf, line, type Open, type P, point, rule, within } from '@lib/circuit/charts';
import { minus } from '@lib/num/format';
import { drain, KIND, type Kind } from './mos';
import type { Junction } from './net';

/** ドレインにつながる負荷: 電源電圧 v [V]・抵抗 r [Ω]・直列の LED */
export interface Load {
  v: number;
  r: number;
  led?: Junction;
}
/** 電流 i [A] が流れているときの、ドレイン・ソース間に残る電圧 [V] */
const loadVolt = ({ v, r, led }: Load, i: number): number => v - i * r - (led ? led.nv * Math.log1p(i / led.is) : 0);

/** 出力特性の曲線。計算に時間がかかるので、条件ごとに覚える */
const cache = new Map<string, P[]>();
function curve(kind: Kind, vgs: number, vmax: number): readonly P[] {
  const key = [kind, vgs, vmax].join(),
    old = cache.get(key);
  if (old) return old;
  const out = Array.from({ length: 91 }, (_, k): P => {
    const v = vmax * (k / 90) ** 2;
    return [v, drain(KIND[kind], vgs, v)];
  });
  cache.set(key, out);
  return out;
}
/** 目盛りの値と、軸の名前 */
interface Axes {
  xs: readonly number[];
  ys: readonly number[];
  xn: string;
  yn: string;
  /** 目盛りの値の前に − を付ける */
  neg?: boolean;
  /** 横の目盛りの値を、いくつおきに書くか */
  skip?: number;
}
/** 目盛りと軸の名前を描き、値から位置を求める関数を返す */
function axes(o: Open, { xs, ys, xn, yn, neg, skip = 1 }: Axes) {
  const { g, w, h, c } = o,
    f = inkOf(o),
    [l, r, t, b] = [40, w - 14, 28, h - 46],
    [x0, x1, y0, y1] = [xs[0], xs.at(-1) as number, ys[0], ys.at(-1) as number],
    X = (v: number): number => l + ((v - x0) / (x1 - x0)) * (r - l),
    Y = (v: number): number => b - ((v - y0) / (y1 - y0)) * (b - t),
    num = (v: number): string => minus(String(Number((neg ? -v || 0 : v).toFixed(2))));
  xs.forEach((v, k) => {
    rule(o, X(v), t, X(v), b, c(v ? '--grid' : '--grid-2'));
    if (k % skip === 0) text(g, num(v), X(v), b + 14, f);
  });
  for (const v of ys) {
    rule(o, l, Y(v), r, Y(v), c(v ? '--grid' : '--grid-2'));
    text(g, num(v), l - 6, Y(v), { ...f, align: 'right' });
  }
  text(g, yn, 6, 13, { ...f, align: 'left' });
  text(g, xn, r, h - 11, { ...f, align: 'right' });
  return { l, r, t, b, X, Y };
}
/** a から b まで d おきの値 */
export const steps = (a: number, b: number, d: number): number[] =>
  Array.from({ length: Math.round((b - a) / d) + 1 }, (_, k) => a + k * d);

/** vgs はゲート・ソース間電圧 [V]、top は電流の上限 [mA]、vmax は電圧の上限 [V]、at は今の電圧 [V] と電流 [A] */
interface OutState {
  kind: Kind;
  vgs: readonly number[];
  top: number;
  vmax: number;
  load: Load;
  at: { v: number; i: number };
}
/** 出力特性と負荷線 */
export function outChart(o: Open, { kind, vgs, top, vmax, load, at }: OutState): void {
  const { g, c } = o,
    f = inkOf(o),
    halo = c('--screen'),
    neg = kind === 'p',
    { l, r, t, b, X, Y } = axes(o, {
      xs: steps(0, vmax, 1),
      ys: steps(0, top, top > 50 ? 20 : top > 12 ? 5 : 1),
      xn: 'ドレイン・ソース間電圧（V）',
      yn: 'ドレイン電流（mA）',
      neg,
    });
  within(o, l, t - 1, r - l, b - t + 2, () => {
    for (const v of vgs)
      line(
        o,
        curve(kind, v, vmax).map(([a, i]): P => [X(a), Y(i * 1000)]),
        c('--ch2'),
        2,
      );
    const most = load.v / load.r;
    line(
      o,
      Array.from({ length: 81 }, (_, k): P => {
        const i = most * (k / 80) ** 4;
        return [X(loadVolt(load, i)), Y(i * 1000)];
      }),
      c('--ink-3'),
      2,
    );
  });
  let name = 'ゲート・ソース間電圧 ',
    last = -99;
  for (const v of [...vgs].reverse()) {
    const ps = curve(kind, v, vmax),
      y = Y(ps[ps.length - 1][1] * 1000),
      up = ps.find((p) => p[1] * 1000 > top);
    /* 上にはみ出す曲線は、はみ出す所の右に値を書く */
    if (up) text(g, `${name}${minus(String(neg ? -v : v))} V`, X(up[0]) + 6, t + 10, { ...f, align: 'left', halo });
    if (up) name = '';
    if (y <= t + 4 || y >= b - 3 || Math.abs(y - last) < 12) continue;
    last = y;
    text(g, `${name}${minus(String(neg ? -v : v))} V`, r - 3, y - 8, { ...f, align: 'right', halo });
    name = '';
  }
  point(o, X(Math.max(0, Math.min(vmax, at.v))), Y(Math.max(0, Math.min(top, at.i * 1000))));
}
/** 2 つの値の関係。線ごとに点の並びと色を渡す。at は今の値 */
export function relChart(o: Open, a: Axes & { lines: readonly { ps: readonly P[]; c: string }[]; at: P }): void {
  const { l, r, t, b, X, Y } = axes(o, a);
  within(o, l, t - 2, r - l, b - t + 4, () => {
    for (const q of a.lines)
      line(
        o,
        q.ps.map(([x, y]): P => [X(x), Y(y)]),
        o.c(q.c),
        3.2,
      );
  });
  point(o, X(a.at[0]), Y(a.at[1]));
}
/** 右端が今の電流の波形 [A]。traces の k は、hist の何番目の値か */
export function ampChart(
  o: Open,
  {
    hist,
    now,
    span,
    top,
    traces,
  }: {
    hist: readonly (readonly number[])[];
    now: number;
    span: number;
    top: number;
    traces: readonly { k: number; c: string }[];
  },
): void {
  const { g, w, h, c } = o,
    ink = inkOf(o),
    [l, r, t, b] = [48, w - 12, 14, h - 26],
    Y = (v: number): number => b - (v / top) * (b - t),
    X = (a: number): number => r - ((now - a) / span) * (r - l);
  for (let v = 0; v <= top + 1e-9; v += 0.2) {
    rule(o, l, Y(v), r, Y(v), c(v ? '--grid' : '--grid-2'));
    text(g, `${v.toFixed(1)}${v + 0.2 > top + 1e-9 ? ' A' : ''}`, l - 6, Y(v), { ...ink, align: 'right' });
  }
  for (let a = Math.ceil((now - span) / 1e-3) * 1e-3; a <= now; a += 1e-3)
    if (X(a) > l) rule(o, X(a), t, X(a), b, c('--grid'));
  text(g, '1 目盛り 1 ms', r, h - 10, { ...ink, align: 'right' });
  within(o, l, 0, r - l, h, () => {
    for (const q of traces)
      line(
        o,
        hist.map((s): P => [X(s[0]), Y(s[q.k])]),
        c(q.c),
        3,
      );
  });
}
