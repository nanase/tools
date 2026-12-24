import { mod, P, r1, TAU } from '../draw';

/* 円筒の半周に打った曲。1 周に 2 度くり返すので、半周（8 拍・4 s）で同じ絵に戻る。[拍, 歯] */
const TUNE = [
    [0, 7],
    [0, 1],
    [1, 9],
    [2, 10],
    [2, 4],
    [3, 9],
    [4, 7],
    [4, 2],
    [5, 5],
    [6, 6],
    [6, 0],
    [7, 8],
  ],
  BEATS = 8;
export const loop = 4;
/* 鳴っている歯を青で示す時間と、離れる前に歯が持ち上がっている時間 [s] */
const HOT = 0.55,
  UP = 0.12;
/* 円筒（左右の端・中心の高さ・半径）と、歯先の高さ */
const N = 11,
  X0 = 61,
  X1 = 113,
  CY = 15,
  R = 9.5,
  TIP = 20.5,
  STEP = (X1 - X0 - 3) / N;
const x = (k: number): number => X0 + 2.5 + STEP * (k + 0.5);
/** 歯の根元の高さ。低い歯（左）ほど長い */
const root = (v: number): number => 38 - (9 * (v - X0)) / (X1 - X0);
const box = (a: number, b: number, w: number, h: number): string => `M${r1(a)} ${r1(b)}h${r1(w)}v${r1(h)}h${r1(-w)}Z`;
/** ピンが歯を離してからの時間 [s]。離れる前は負 */
const since = (t: number, tooth: number): number =>
  Math.min(...TUNE.filter(([, k]) => k === tooth).map(([b]) => mod(t - (b / BEATS) * loop + UP, loop) - UP), 99);
/** 歯先のずれ（-1〜1）。ピンが持ち上げ、離れると震えて収まる */
const lift = (s: number): number =>
  s < 0 ? (s + UP) / UP : s < 0.9 ? 0.5 * Math.exp(-4 * s) * Math.cos(TAU * 6 * s) : 0;
/** 横から見た歯車。a は回った量 [周] */
const gear = (gx: number, w: number, cy: number, r: number, n: number, a: number): string => {
  let d = '';
  for (let q = (mod(a * n, 1) / n - 0.25) * TAU; q < TAU / 4; q += TAU / n)
    if (Math.cos(q) > 0.2) d += `M${gx} ${r1(cy + r * Math.sin(q))}h${w}`;
  return P('fs', box(gx, cy - r, w, 2 * r)) + P('c t', d);
};
const BARREL = 'M13 9Q13 6.5 15.5 6.5H34V33.5H15.5Q13 33.5 13 31Z',
  DRUM = `M${X0} ${CY - R}H${X1}A3 ${R} 0 0 1 ${X1} ${CY + R}H${X0}`,
  BASE = `M${X0} ${r1(root(X0))}L${X1} ${r1(root(X1))}V45H${X0}Z`;

/* オルゴール: 機械の全体。左からぜんまいのかぎ・ぜんまいの筒・歯車・羽根、右に円筒と歯。
   円筒の手前は下から上へ動き、ピンが離した歯は青くなって震える。止まっている絵は 2 本が鳴った直後 */
export function art(t: number): string {
  const u = t + 0.1,
    f = u / loop;
  let s = P('c', 'M8 20H13M8 20C2.5 11 2.5 17 4 20C2.5 23 2.5 29 8 20Z');
  s += P('fa', BARREL, ' fill-opacity=".45"') + P('c', BARREL);
  s += P('c', `M40 ${CY}H${X0}`) + gear(34, 5, 20, 16.5, 24, f / 12) + gear(39, 4.5, CY, 8, 12, -f / 6);
  s += P('fa', `${DRUM}Z`, ' fill-opacity=".2"') + P('c', DRUM);
  s += `<ellipse class="fs" cx="${X0}" cy="${CY}" rx="3" ry="${R}"/>`;
  let rest = '',
    hot = '';
  for (let k = 0; k < N; k++) {
    const q = since(u, k),
      y = TIP - 2.4 * lift(q),
      b = box(x(k) - 1.6, y, 3.2, root(x(k)) - y + 1);
    if (q < HOT) hot += b;
    else rest += b;
    if (q > 0 && q < HOT) s += P('fb', box(x(k) - 1.6, TIP - 3 * (1 - q / HOT), 3.2, 5), ' opacity=".4"');
  }
  /* 半周ごとに同じピンがあるので、手前を向いた 1 本だけを描く */
  const a0 = Math.asin((TIP - CY) / (R + 1.6));
  for (const [b, k] of TUNE) {
    const a = mod(a0 + Math.PI * (b / BEATS - u / loop) + Math.PI / 2, Math.PI) - Math.PI / 2;
    s += `<circle class="fa" cx="${r1(x(k))}" cy="${r1(CY + (R + 1.6) * Math.sin(a))}" r="1.4"/>`;
  }
  s += P('hd', rest + hot) + P('fc', rest) + P('fb', hot);
  s += P('hd', BASE) + P('fc', BASE, ' fill-opacity=".3"') + P('c', BASE);
  s += `<circle class="c t" cx="102" cy="38.5" r="2.4"/>${P('c t', 'M100.6 39.9L103.4 37.1')}`;
  /* 羽根: 縦の軸で速く回る板 */
  const w = 7.5 * Math.cos(TAU * f * 5 + 0.1),
    fan = box(51 - w, 27, 2 * w, 11);
  return s + P('c', 'M51 24V45M44 45H58') + P('hd', fan) + P('fc', fan) + P('c', 'M51 27V38');
}
