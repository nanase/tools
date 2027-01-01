/** グラフ: 出力特性と負荷線、ベース電流とコレクタ電流 */
import { text } from '@lib/circuit/carrier';
import { inkOf, line, type Open, type P, point, rule, within } from '@lib/circuit/charts';
import { minus } from '@lib/num/format';
import { bjt, type Pol, RC } from './bjt';
import type { Junction } from './net';

/** 負荷: 電源 [V] と、直列の抵抗の合計 [Ω]。LED を通すときは led を付ける */
export interface Load {
  v: number;
  r: number;
  led?: Junction;
}
/** 電流 i [A] が流れるときの、トランジスタの両端の電圧 [V] */
export const loadVolt = ({ v, r, led }: Load, i: number): number =>
  v - i * r - (led ? led.nv * Math.log1p(i / led.is) : 0);

const cache = new Map<string, P[]>();
/** ベース電流を ib [A] に保ったときの、コレクタ・エミッタ間の電圧 [V] とコレクタ電流 [A] の曲線 */
export function curve(pol: Pol, w: number, ib: number, vmax: number): readonly P[] {
  const key = [pol, w, ib, vmax].join(),
    old = cache.get(key);
  if (old) return old;
  const out = Array.from({ length: 91 }, (_, k): P => {
    const v = vmax * (k / 90) ** 2;
    let [a, b] = [0.2, 1.1];
    for (let n = 0; n < 46; n++) {
      const m = (a + b) / 2;
      if (bjt(pol, m, m - v, w).ib > ib) b = m;
      else a = m;
    }
    const { ic } = bjt(pol, a, a - v, w);
    return [v + ic * RC[pol], ic];
  });
  cache.set(key, out);
  return out;
}

/** 目盛りを引いたグラフの範囲 */
interface Plot {
  l: number;
  r: number;
  t: number;
  b: number;
  X: (v: number) => number;
  /** 電流 [mA] の高さ */
  Y: (m: number) => number;
}
/** 縦軸がコレクタ電流のグラフの目盛り。pnp 型では値の前に − を付ける */
function axes(
  o: Open,
  {
    pol,
    top,
    dy,
    xmax,
    dx,
    name,
    skip = 1,
  }: {
    pol: Pol;
    /** 縦軸の上端と目盛りの間隔 [mA] */
    top: number;
    dy: number;
    xmax: number;
    dx: number;
    name: string;
    /** 横軸の数字を、何目盛りごとに書くか */
    skip?: number;
  },
): Plot {
  const { g, w, h, c } = o,
    f = inkOf(o),
    [l, r, t, b] = [40, w - 14, 28, h - 46],
    X = (v: number): number => l + (v / xmax) * (r - l),
    Y = (m: number): number => b - (m / top) * (b - t),
    num = (v: number): string => minus(String(Number((pol === 'npn' || !v ? v : -v).toFixed(1))));
  for (let k = 0; k * dx <= xmax + 1e-9; k++) {
    const x = X(k * dx);
    rule(o, x, t, x, b, c(k ? '--grid' : '--grid-2'));
    if (k % skip === 0) text(g, num(k * dx), x, b + 14, f);
  }
  for (let m = 0; m <= top; m += dy) {
    rule(o, l, Y(m), r, Y(m), c(m ? '--grid' : '--grid-2'));
    text(g, num(m), l - 6, Y(m), { ...f, align: 'right' });
  }
  text(g, 'コレクタ電流（mA）', 6, 13, { ...f, align: 'left' });
  text(g, name, r, h - 11, { ...f, align: 'right' });
  return { l, r, t, b, X, Y };
}

export interface OutState {
  pol: Pol;
  w?: number;
  /** 曲線のベース電流 [A] と、その単位 */
  ibs: readonly number[];
  unit: 'mA' | 'µA';
  /** 縦軸の上端 [mA] と横軸の右端 [V] */
  top: number;
  vmax: number;
  load: Load;
  /** トランジスタごとの今の電圧 [V] と電流 [A] */
  at: readonly { v: number; i: number; name?: string }[];
}
export function outChart(o: Open, { pol, w = 1, ibs, unit, top, vmax, load, at }: OutState): void {
  const { g, c } = o,
    f = inkOf(o),
    halo = c('--screen'),
    dy = top > 50 ? 20 : top > 12 ? 5 : 2,
    { l, r, t, b, X, Y } = axes(o, { pol, top, dy, xmax: vmax, dx: 1, name: 'コレクタ・エミッタ間電圧（V）' }),
    curves = ibs.map((ib) => ({ ib, ps: curve(pol, w, ib, vmax) }));
  within(o, l, t - 1, r - l, b - t + 2, () => {
    for (const { ps } of curves)
      line(
        o,
        ps.map(([v, i]): P => [X(v), Y(i * 1000)]),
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
  /* 曲線の右端にベース電流を書く。いちばん上の 1 本にだけ名前を付ける */
  let name = 'ベース電流 ';
  for (const { ib, ps } of curves.reverse()) {
    const y = Y((ps.find(([v]) => v >= vmax * 0.985) ?? ps[ps.length - 1])[1] * 1000);
    if (y <= t + 6 || y >= b - 6) continue;
    const v = unit === 'mA' ? (ib * 1e3).toFixed(1) : (ib * 1e6).toFixed(0);
    text(g, `${name}${v} ${unit}`, r - 3, y - 8, { ...f, align: 'right', halo });
    name = '';
  }
  for (const p of at) {
    const x = X(Math.max(0, Math.min(vmax, p.v))),
      y = Y(Math.max(0, Math.min(top, p.i * 1000)));
    point(o, x, y);
    if (p.name) text(g, p.name, x + 11, y - 11, { ...f, align: 'left', weight: 700, halo });
  }
}

export interface GainState {
  pol: Pol;
  /** ベース側の電圧を変えたときの、ベース電流とコレクタ電流 [A] */
  path: readonly P[];
  at: { ib: number; ic: number };
  /** 縦軸の上端と横軸の右端 [mA] */
  top: number;
  max: number;
}
export function gainChart(o: Open, { pol, path, at, top, max }: GainState): void {
  const wide = o.w > 460,
    { X, Y } = axes(o, { pol, top, dy: 20, xmax: max, dx: 0.2, name: 'ベース電流（mA）', skip: wide ? 1 : 2 });
  line(
    o,
    path.map(([ib, ic]): P => [X(ib * 1000), Y(ic * 1000)]),
    o.c('--ch1'),
    3.2,
  );
  point(o, X(Math.min(max, at.ib * 1000)), Y(Math.min(top, at.ic * 1000)));
}
