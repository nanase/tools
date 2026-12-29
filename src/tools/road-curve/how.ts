/**
 * 「しくみ」の 6 つの図（172 × 104）。文は steps.ts にある。
 * 色は映像とそろえ、青緑が緩和曲線、黄土が円弧、橙が遠心力。形と長さは図のために決めた値で、計算の結果ではない。
 * 止まっているときは終わりの絵で、図を押すと初めから順に進む
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { arrow, disc, type G2, hoop, PAINT, path, plate, SANS, text, ZONE } from './ink';

type XY = readonly [number, number];
const W = 172,
  H = 104;
/** テーマの色（prepare で読む） */
const C = { ink: '', dim: '', bg: '', force: '', road: '' };

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** 1 周の a から b までの間の進み。初めと終わりはゆるめる */
const part = (k: number, a: number, b: number): number => {
  const t = clamp((k - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const label = (g: G2, s: string, x: number, y: number, al: CanvasTextAlign = 'center', col = C.ink): void =>
  text(g, s, x, y, col, `500 11px ${SANS}`, al, C.bg);
function stroke(g: G2, pts: readonly XY[], col: string, width: number): void {
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  g.strokeStyle = col;
  g.lineWidth = width;
  path(g, pts);
  g.stroke();
}
/** 上から見た車。a が進む向き [rad]（右が 0） */
function car(g: G2, [x, y]: XY, a: number, col: string = PAINT[1], k = 1): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(k, k);
  plate(g, -10, -5, 20, 10, 3, C.bg);
  plate(g, -9, -4, 18, 8, 2.5, col);
  plate(g, 1.5, -3, 3, 6, 1, C.bg);
  plate(g, -6.5, -3, 2, 6, 0.8, C.bg);
  g.restore();
}

/** 図のための道。曲率 k(s) を積分した点の並びを返す */
interface Way {
  at: (s: number) => { p: XY; a: number };
  pts: (from: number, to: number) => XY[];
}
function way(start: XY, angle: number, len: number, k: (s: number) => number): Way {
  const pts: { p: XY; a: number }[] = [];
  let [x, y] = start,
    a = angle;
  for (let s = 0; s <= len; s++) {
    pts.push({ p: [x, y], a });
    a += k(s + 0.5);
    x += Math.cos(a);
    y += Math.sin(a);
  }
  const at = (s: number): { p: XY; a: number } => pts[Math.max(0, Math.min(len, Math.round(s)))];
  return { at, pts: (from, to) => pts.slice(Math.max(0, from), to + 1).map((q) => q.p) };
}
/** 車線。路面の上に、色を付けた区間を重ねる */
function lane(g: G2, w: Way, len: number, zones: readonly (readonly [number, number, string])[]): void {
  stroke(g, w.pts(0, len), C.dim, 20);
  stroke(g, w.pts(0, len), C.road, 17);
  g.globalAlpha = 0.45;
  for (const [from, to, col] of zones) stroke(g, w.pts(from, to), col, 17);
  g.globalAlpha = 1;
}
/** 外側（進む向きの左）へ伸びる遠心力の矢印 */
function pull(g: G2, { p: [x, y], a }: { p: XY; a: number }, l: number): void {
  const dx = Math.sin(a),
    dy = -Math.cos(a);
  arrow(g, { x: x + dx * 7, y: y + dy * 7 }, { x: x + dx * (7 + l), y: y + dy * (7 + l) }, 6, C.force, C.bg);
}
/** 小さなハンドル。deg は切った角 */
function wheel(g: G2, x: number, y: number, r: number, deg: number): void {
  g.save();
  g.translate(x, y);
  g.rotate((deg * Math.PI) / 180);
  hoop(g, r, r * 0.26, C.ink);
  stroke(
    g,
    [
      [-r, 0],
      [r, 0],
    ],
    C.ink,
    r * 0.2,
  );
  stroke(
    g,
    [
      [0, 0],
      [0, r],
    ],
    C.ink,
    r * 0.2,
  );
  disc(g, 0, 0, r * 0.26, C.ink);
  hoop(g, r, r * 0.3, '#e0a100', -Math.PI / 2 - 0.22, -Math.PI / 2 + 0.22);
  g.restore();
}
/** 小さなグラフの軸。x・y は左下 */
function axes(g: G2, x: number, y: number, w: number, h: number, name: string): void {
  stroke(
    g,
    [
      [x, y - h],
      [x, y],
      [x + w, y],
    ],
    C.dim,
    1.5,
  );
  label(g, name, x + 5, y - h + 5, 'left', C.ink);
}

/* ---------- 01 速さと遠心力 ---------- */
function faster(g: G2, k: number): void {
  for (const [i, [name, speed, col]] of (
    [
      ['40 km/h', 1, PAINT[1]],
      ['80 km/h', 2, PAINT[0]],
    ] as const
  ).entries()) {
    const y = 34 + i * 46,
      go = part(k, 0.05, 0.95),
      w = way([-14, y + 14], -0.42, 210, () => 0.0042),
      s = 20 + go * 40 * speed,
      at = w.at(s);
    lane(g, w, 210, []);
    pull(g, at, 8 * speed ** 2 * part(k, 0, 0.4));
    car(g, at.p, at.a, col);
    label(g, name, 162, y - 19, 'right');
  }
}

/* ---------- 02・04 円弧だけと緩和曲線つき ---------- */
/** 曲がり始める位置・曲がりのきつさ・道の長さ */
const TURN = 62,
  TIGHT = 1 / 74,
  LONG = 240;
/** 道を車が走り、下のグラフに遠心力を書いていく。ease は緩和曲線の長さ */
function entering(g: G2, k: number, ease: number): void {
  const bend = (s: number): number => clamp((s - TURN) / Math.max(1, ease)) * TIGHT,
    w = way([-6, 14], 0, LONG, bend),
    s = 14 + part(k, 0, 1) * 112,
    at = w.at(s),
    x = (q: number): number => 14 + (q - 14) * 0.62;
  lane(g, w, LONG, [...(ease ? ([[TURN, TURN + ease, ZONE.ease]] as const) : []), [TURN + ease, LONG, ZONE.arc]]);
  pull(g, at, (bend(s) / TIGHT) * 17);
  car(g, at.p, at.a);
  axes(g, 12, 95, 80, 44, '遠心力');
  const trace: XY[] = [];
  for (let q = 14; q <= s; q++) trace.push([x(q), 93 - (bend(q) / TIGHT) * 24]);
  stroke(g, trace, C.force, 3);
}

/* ---------- 03 ハンドルの遅れ ---------- */
function late(g: G2, k: number): void {
  const bend = (s: number): number => (s < 58 ? 0 : 1 / 80),
    w = way([-4, 30], 0, 200, bend),
    s = 12 + k * 122,
    /* 外へずれてから、道の中央へ戻る */
    off = 11 * Math.exp(-(((s - 92) / 22) ** 2)),
    at = w.at(s),
    p: XY = [at.p[0] + Math.sin(at.a) * off, at.p[1] - Math.cos(at.a) * off];
  lane(g, w, 200, [[58, 200, ZONE.arc]]);
  g.setLineDash([4, 3]);
  stroke(g, w.pts(0, 200), C.ink, 1);
  g.setLineDash([]);
  const trace: XY[] = [];
  for (let q = 0; q <= s; q++) {
    const u = w.at(q),
      o = 11 * Math.exp(-(((q - 92) / 22) ** 2));
    trace.push([u.p[0] + Math.sin(u.a) * o, u.p[1] - Math.cos(u.a) * o]);
  }
  stroke(g, trace, PAINT[1], 2.5);
  car(g, p, at.a - 0.1 * Math.sin(clamp((s - 58) / 34) * Math.PI));
  wheel(g, 36, 76, 15, 70 * part(s, 58, 96));
  label(g, `${clamp((s - 58) / 38).toFixed(1)} 秒`, 74, 80);
}

/* ---------- 05 緩和曲線の長さ ---------- */
function threeSeconds(g: G2, k: number): void {
  for (const [i, [name, len, long]] of (
    [
      ['60 km/h', '50 m', 58],
      ['100 km/h', '85 m', 98],
    ] as const
  ).entries()) {
    const y = 34 + i * 44,
      go = clamp(k / 0.9),
      x0 = 14;
    plate(g, 0, y - 8, W, 16, 0, C.road);
    g.globalAlpha = 0.5;
    plate(g, x0, y - 8, long, 16, 0, ZONE.ease);
    plate(g, x0 + long, y - 8, W - x0 - long, 16, 0, ZONE.arc);
    g.globalAlpha = 1;
    car(g, [x0 + go * long, y], 0, PAINT[i ? 0 : 1]);
    label(g, name, x0, y - 14, 'left');
    label(g, len, x0 + long + 14, y + 4, 'left');
  }
  label(g, `${(3 * clamp(k / 0.9)).toFixed(1)} 秒`, 160, 100, 'right');
}

/* ---------- 06 タイヤの限界 ---------- */
function gripLimit(g: G2, k: number): void {
  /* 後ろから見た車。必要な力の目盛りが限界を超えると、外（左）へ動く */
  const need = 0.35 + 0.85 * part(k, 0, 0.7),
    out = 26 * part(k, 0.55, 1),
    x = 104 - out;
  plate(g, 0, 74, W, 30, 0, C.road);
  const tyre = (o: number): void => plate(g, x + o - 4, 60, 8, 15, 2, C.ink);
  tyre(-17);
  tyre(17);
  plate(g, x - 23, 44, 46, 22, 6, PAINT[1]);
  g.fillStyle = PAINT[1];
  path(g, [
    [x - 18, 45],
    [x - 13, 29],
    [x + 13, 29],
    [x + 18, 45],
  ]);
  g.fill();
  plate(g, x - 11.5, 32, 23, 11, 2, C.bg);
  for (const o of [-18, 18]) plate(g, x + o - 3.5, 49, 7, 5, 1.5, '#d8362a');
  const right = (y: number, l: number, col: string): void =>
    arrow(g, { x: x + 26, y }, { x: x + 26 + l, y }, 7, col, C.bg);
  arrow(g, { x: x - 26, y: 50 }, { x: x - 26 - 34 * need, y: 50 }, 7, C.force, C.bg);
  right(68, 34 * Math.min(1, need), '#2f8f5b');
  label(g, '遠心力', x - 30, 38, 'right');
  label(g, '摩擦', x + 44, 88);
}

const FIGS: readonly HowFig[] = [
  { draw: faster, dur: 2.4 },
  { draw: (g, k) => entering(g, k, 0), dur: 3 },
  { draw: late, dur: 3 },
  { draw: (g, k) => entering(g, k, 46), dur: 3 },
  { draw: threeSeconds, dur: 3.3 },
  { draw: gripLimit, dur: 3 },
];
export function mountHow(host: HTMLElement): void {
  const prepare = (): void => {
    const css = cssVars();
    C.ink = css('--ink');
    C.dim = css('--ink-3');
    C.bg = css('--surface');
    C.force = css('--rdc-force');
    C.road = css('--rdc-road');
  };
  mountHowAnim(host, FIGS, { w: W, h: H, prepare });
}
