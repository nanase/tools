/** 電圧則の図。閉回路を 1 周する間の電圧の高さ */
import { area, BOARD, ceil, dot, equals, equation, head, hue, INK, path, shown, type Term, text, tsym } from './draw';
import { num } from './format';

/** 1 周の中の 1 つの部品。dv は通ったときに変わる電圧 [V] */
export interface Hop {
  id: string;
  dv: number;
  wire: boolean;
}
/** 部品の前後の、電圧が変わらない区間の割合 */
const REST = 0.22;
/** 1 周の中の位置 */
export interface Spot {
  hop: number;
  /** その部品の中で進んだ割合 */
  f: number;
}
/** 1 周のグラフの横の割り振り。k 番目の部品の割合 f の位置を 0〜1 で返す。電圧の変わらない導線は短くする */
export function along(hops: readonly Hop[]): (k: number, f: number) => number {
  const w = hops.map((h) => (h.wire ? 0.3 : 1)),
    sum = (a: readonly number[]) => a.reduce((s, x) => s + x, 0),
    all = sum(w);
  return (k, f) => (sum(w.slice(0, k)) + (w[k] ?? 0) * f) / all;
}
/** along の逆。0〜1 の位置にある部品 */
export function spotAt(hops: readonly Hop[], t: number): Spot {
  const p = along(hops),
    k = hops.findIndex((_, i) => t <= p(i, 1));
  return k < 0 ? { hop: hops.length - 1, f: 1 } : { hop: k, f: (t - p(k, 0)) / (p(k, 1) - p(k, 0)) };
}
/** 部品の中で割合 f だけ進んだときの、変わった電圧の割合 */
const slope = (f: number): number => Math.max(0, Math.min(1, (f - REST) / (1 - 2 * REST)));

/** v0 は始まりの電圧、now は 1 周する丸の位置 */
export function voltageFig(W: number, H: number, v0: number, hops: readonly Hop[], now: Spot): string {
  const low = H < 300,
    x0 = 44,
    x1 = W - 30,
    y1 = 78,
    y0 = H - (low ? 64 : 78),
    pos = along(hops),
    v = [v0];
  for (const h of hops) v.push(v[v.length - 1] + h.dv);
  const hi = ceil(Math.max(...v), [6, 9, 12, 18, 30]),
    lo = Math.min(0, ...v),
    X = (q: number) => x0 + (x1 - x0) * q,
    Y = (q: number) => y0 - ((y0 - y1) * (q - lo)) / (hi - lo);
  let g = head(W, 'キルヒホッフの電圧則', '1 周すると、元の電圧に戻る');
  for (const k of [0, 1, 2, 3]) {
    const q = (hi * k) / 3;
    g += path(`M${x0 - 6} ${Y(q)}H${x1 + 6}`, k ? 'gr' : 'ax');
    g += text(x0 - 12, Y(q) + 4, String(Number(q.toFixed(1))), 't', 'end');
  }
  g += text(x0 - 12, y1 - 14, 'V', 't', 'end');
  for (const [k, h] of hops.entries()) {
    const [a, b] = [X(pos(k, 0)), X(pos(k, 1))];
    if (h.wire) {
      g += path(`M${a} ${Y(v[k])}H${b}`, 'wl');
      continue;
    }
    const e = (b - a) * REST,
      top = `${Y(v[k])}H${a + e}L${b - e} ${Y(v[k + 1])}H${b}`;
    g += area(`M${a} ${Y(0)}V${top}V${Y(0)}Z`, hue(h.id), 0.26) + path(`M${a} ${top}`, 'hl', hue(h.id));
    g += text((a + b) / 2, H - (low ? 44 : 54), tsym(h.id), 'y', 'middle', hue(h.id));
  }
  for (const x of [X(0), X(1)]) g += dot(x, Y(v0), 6, BOARD, '#fff', 2.5);
  const x = X(pos(now.hop, now.f)),
    y = Y(v[now.hop] + (hops[now.hop]?.dv ?? 0) * slope(now.f));
  g += path(`M${x} ${Y(0)}V${y}`, 'gv') + dot(x, y, 9, '#fff', BOARD, 3);
  const parts = hops.filter((h) => !h.wire),
    sum = (of: (h: Hop) => number) => parts.reduce((s, h) => s + of(h), 0),
    terms = parts.map((h): Term => [`${h.dv >= 0 ? '+' : '−'}${num(Math.abs(h.dv))}`, hue(h.id)]);
  return (
    g +
    equation(W, H - 16, [
      ...terms,
      [
        equals(
          sum((h) => Math.sign(h.dv) * shown(Math.abs(h.dv))),
          0,
        ),
      ],
      [`${num(sum((h) => h.dv))} V`, INK],
    ])
  );
}
