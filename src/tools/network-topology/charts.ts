/** ページの下部の 2 つのグラフの SVG。幅と値から文字列を組み立てる */
import { clamp } from '@lib/num/clamp';
import type { Axis } from './jobs';
import { rangeName } from './params';
import { ALL } from './sim';

export const pct = (x: number): string => (x * 100).toFixed(1);
/** 表示と同じ桁に丸めた百分率。差は表示している値どうしで取る */
export const pct1 = (x: number): number => Math.round(x * 1000) / 10;

/** 内訳を表示の桁に丸める。合計が total の表示と合うよう、丸めの差は最も大きいものに入れる */
export function split(total: number, parts: readonly number[]): number[] {
  const v = parts.map((x) => Math.round(x * 1000)),
    gap = Math.round(total * 1000) - v.reduce((a, b) => a + b, 0);
  v[v.indexOf(Math.max(...v))] += gap;
  return v.map((x) => x / 10);
}

const text = (cls: string, x: number, y: number, s: string | number, anchor = 'start'): string =>
  `<text class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}">${s}</text>`;
const path = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;
const line = (pts: readonly (readonly [number, number])[]): string =>
  `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;

/* ---------- エッジ数と消失率 ---------- */

export interface Dot {
  /** 押すと開くグラフ。今のグラフは '' */
  id: string;
  name: string;
  m: number;
  loss: number;
  /** 今のグラフ */
  me?: boolean;
  /** 比べる相手とノードの数が違い、最小の線に入れない */
  other?: boolean;
}

export const SCATTER_H = 254;
const LOSS_TICKS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
/** 名前を置く位置の候補: [横, 縦, 揃え]。近い順 */
const SPOTS: [number, number, string][] = [
  [9, 4, 'start'],
  [-9, 4, 'end'],
  [0, -10, 'middle'],
  [0, 20, 'middle'],
  [9, -9, 'start'],
  [9, 17, 'start'],
  [-9, -9, 'end'],
  [-9, 17, 'end'],
  [16, -26, 'start'],
  [-16, -26, 'end'],
  [16, 30, 'start'],
  [-16, 30, 'end'],
  [24, -42, 'start'],
  [-24, -42, 'end'],
  [34, -58, 'start'],
];
type Box = [x: number, y: number, w: number, h: number];
const textWidth = (s: string): number => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 6.5 : 11.5), 0);

/** 横がエッジ数、縦が消失率の散布図。どちらも対数。trail は編集で通ってきた点 */
export function scatterSvg(w: number, all: readonly Dot[], trail: readonly { m: number; loss: number }[]): string {
  const dots = all.filter((p) => p.m > 0),
    h = SCATTER_H,
    [T, R, B, L] = [24, 16, 34, 40];
  const m0 = Math.min(12, ...dots.map((p) => p.m)),
    m1 = 220,
    least = Math.min(...dots.map((p) => p.loss)),
    most = Math.max(...dots.map((p) => p.loss)),
    lo = LOSS_TICKS.findLast((v) => v < least && v <= 0.05) ?? LOSS_TICKS[0],
    hi = LOSS_TICKS.find((v) => v >= most && v >= 0.1) ?? 1;
  const X = (m: number): number => L + (Math.log(clamp(m, m0, m1) / m0) / Math.log(m1 / m0)) * (w - L - R),
    Y = (v: number): number => T + (1 - Math.log(clamp(v, lo, hi) / lo) / Math.log(hi / lo)) * (h - T - B);
  let s = '';
  for (const v of LOSS_TICKS)
    if (v >= lo && v <= hi)
      s += path('nt-gl', `M${L} ${Y(v)}H${w - R}`) + text('nt-tk', L - 6, Y(v) + 4, +(v * 100).toFixed(1), 'end');
  for (const m of [20, 30, 50, 100, 200])
    s += path('nt-gl', `M${X(m)} ${T}V${h - B}`) + text('nt-tk', X(m), h - B + 15, m, 'middle');
  s += text('nt-ax', w - R, h - 4, 'エッジ数（本）', 'end') + text('nt-ax', L - 24, T - 12, '消失率（%）');

  /* 同じ本数以下で消失率が最も低い点を結ぶ */
  let best = Number.POSITIVE_INFINITY,
    front = '';
  for (const p of dots.filter((q) => !q.other).sort((a, b) => a.m - b.m || a.loss - b.loss))
    if (p.loss < best) {
      front += front ? `H${X(p.m)}V${Y(p.loss)}` : `M${X(p.m)} ${Y(p.loss)}`;
      best = p.loss;
    }
  if (front) s += path('nt-front', front);
  if (trail.length > 1) {
    s += path('nt-trail', line(trail.map((p) => [X(p.m), Y(p.loss)])));
    for (const p of trail.slice(0, -1)) s += `<circle class="nt-step" cx="${X(p.m)}" cy="${Y(p.loss)}" r="2.5"/>`;
  }

  const boxes: Box[] = [[L, T - 2, 78, 16], ...dots.map((p): Box => [X(p.m) - 6, Y(p.loss) - 6, 12, 12])];
  const free = ([x, y, bw, bh]: Box): boolean =>
    x >= L &&
    x + bw <= w &&
    y >= 0 &&
    y + bh < h - B &&
    !boxes.some((c) => x < c[0] + c[2] && x + bw > c[0] && y < c[1] + c[3] && y + bh > c[1]);
  /** ほかの点のすぐそばで、その点の名前に見える */
  const beside = (p: Dot, [x, y, bw, bh]: Box): boolean =>
    dots.some((q) => {
      const cx = X(q.m),
        cy = Y(q.loss);
      return q !== p && cx > x - 11 && cx < x + bw + 11 && cy > y - 9 && cy < y + bh + 9;
    });
  const label = (p: Dot, x: number, y: number): string => {
    const tw = textWidth(p.name);
    for (const strict of [true, false])
      for (const [dx, dy, an] of SPOTS) {
        const left = an === 'start' ? x + dx : an === 'end' ? x + dx - tw : x - tw / 2,
          box: Box = [left, y + dy - 10, tw, 13],
          to = [x + dx * 0.85, y + dy + (dy < 0 ? 3 : -9)],
          far = Math.abs(dy) > 21;
        /* 引き出し線が、先に置いた名前を横切らないようにする */
        const crosses = (): boolean =>
          [0.3, 0.45, 0.6, 0.75, 0.9].some((t) => {
            const px = x + (to[0] - x) * t,
              py = y + (to[1] - y) * t;
            return boxes.some((c) => px > c[0] && px < c[0] + c[2] && py > c[1] && py < c[1] + c[3]);
          });
        if (!free(box) || (strict && (beside(p, box) || (far && crosses())))) continue;
        boxes.push(box);
        return (far ? path('nt-lead', `M${x} ${y}L${to[0]} ${to[1]}`) : '') + text('nt-lb', x + dx, y + dy, p.name, an);
      }
    return '';
  };
  for (const p of [...dots].sort((a, b) => Number(!!b.me) - Number(!!a.me))) {
    const x = X(p.m),
      y = Y(p.loss),
      tip = `${p.name}　${p.m} 本　${pct(p.loss)}%`,
      role = p.id ? `role="button" tabindex="0" data-id="${p.id}"` : 'role="img" tabindex="-1"';
    s += `<g class="nt-pt${p.me ? ' nt-me' : ''}" ${role} aria-label="${tip}"><title>${tip}</title><circle class="nt-hit" cx="${x}" cy="${y}" r="13"/><circle class="nt-dot" cx="${x}" cy="${y}" r="${p.me ? 6 : 4.5}"/>${label(p, x, y)}</g>`;
  }
  return `<svg width="${w}" height="${h}" role="group" aria-label="エッジ数と消失率">${s}</svg>`;
}

/* ---------- 条件を変えたときの消失率 ---------- */

/** 横軸ごとの、計算する値・目盛り・名前 */
export const AXES: Record<Axis, { xs: readonly number[]; ticks: readonly number[]; name: string; short: string }> = {
  ttl: {
    xs: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40],
    ticks: [1, 10, 20, 30, 40],
    name: 'TTL の初期値',
    short: 'TTL',
  },
  pn: {
    xs: [0, 0.02, 0.05, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3],
    ticks: [0, 0.1, 0.2, 0.3],
    name: 'ノードの故障率',
    short: '故障率',
  },
  k: { xs: [0, 1, 2, 3, ALL], ticks: [0, 1, 2, 3, ALL], name: '知っている範囲（ホップ）', short: '範囲' },
};
export const axisText = (ax: Axis, v: number): string =>
  ax === 'ttl' ? String(v) : ax === 'pn' ? `${Math.round(v * 100)}%` : rangeName(v);

export interface Series {
  name: string;
  /** 条件の値 → 消失率。計算の済んだところだけが入る */
  p: ReadonlyMap<number, number>;
  me?: boolean;
  /** 参考の線の線種（style.css の .nt-r0〜.nt-r2） */
  kind?: number;
}

export const CURVE_H = 262;
const CM = { T: 26, R: 88, B: 36, L: 40 };

/** 横軸の値 → x 座標 [px] */
export function curveX(w: number, ax: Axis): (v: number) => number {
  const { xs } = AXES[ax],
    lo = xs[0],
    hi = xs[xs.length - 1],
    span = w - CM.L - CM.R;
  /* 知っている範囲は順番の値なので、等間隔に置く */
  if (ax === 'k') return (v) => CM.L + (xs.indexOf(v) / (xs.length - 1)) * span;
  return (v) => CM.L + ((clamp(v, lo, hi) - lo) / (hi - lo)) * span;
}

/** now は今の条件とその消失率、hot は指している値 */
export function curveSvg(
  w: number,
  ax: Axis,
  series: readonly Series[],
  now: { x: number; loss: number },
  hot: number | null,
): string {
  const { T, R, B, L } = CM,
    { xs } = AXES[ax],
    h = CURVE_H,
    X = curveX(w, ax),
    most = Math.max(now.loss, ...series.flatMap((q) => [...q.p.values()])),
    ym = Math.max(0.2, Math.ceil(most * 5 - 1e-9) / 5),
    dy = ym > 0.5 ? 0.2 : 0.1,
    Y = (v: number): number => T + (1 - v / ym) * (h - T - B);
  let s = '';
  for (let i = 0; i * dy <= ym + 1e-6; i++)
    s +=
      path('nt-gl', `M${L} ${Y(i * dy)}H${w - R}`) +
      text('nt-tk', L - 6, Y(i * dy) + 4, Math.round(i * dy * 100), 'end');
  for (const v of AXES[ax].ticks) s += text('nt-tk', X(v), h - B + 15, axisText(ax, v), 'middle');
  s += text('nt-ax', w - R, h - 4, AXES[ax].name, 'end') + text('nt-ax', L - 24, T - 13, '消失率（%）');

  const names: { x: number; y: number; y0: number; q: Series }[] = [];
  for (const q of series) {
    const pts = [...q.p].sort((a, b) => a[0] - b[0]).map(([x, v]) => [X(x), Y(v)] as const),
      end = pts.at(-1);
    if (!end) continue;
    s += path(q.me ? 'nt-me' : `nt-ref nt-r${q.kind ?? 0}`, line(pts));
    /* 計算の途中の線には、まだ名前を付けない */
    if (q.p.has(xs[xs.length - 1])) names.push({ x: end[0], y: end[1] + 4, y0: end[1], q });
  }
  /* 線の右端の名前が重ならないよう、上から順に間を空け、下にはみ出した分を戻す */
  names.sort((a, b) => a.y - b.y);
  for (let i = 1; i < names.length; i++) names[i].y = Math.max(names[i].y, names[i - 1].y + 14);
  for (let i = names.length - 1, y = h - B + 4; i >= 0; i--, y -= 14) names[i].y = Math.min(names[i].y, y);
  for (const n of names)
    s +=
      path('nt-lead', `M${n.x + 3} ${n.y0}L${n.x + 15} ${n.y - 4}`) +
      text(n.q.me ? 'nt-lb nt-me' : 'nt-lb', n.x + 18, n.y, textWidth(n.q.name) > R - 18 ? '今のグラフ' : n.q.name);

  s += path('nt-now', `M${X(now.x)} ${T}V${h - B}`);
  s += `<circle class="nt-dot" cx="${X(now.x)}" cy="${Y(now.loss)}" r="5.5"/>`;
  if (hot !== null) s += path('nt-hot', `M${X(hot)} ${T}V${h - B}`);
  return `<svg width="${w}" height="${h}" aria-hidden="true">${s}</svg>`;
}
