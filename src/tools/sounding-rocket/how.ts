/**
 * 「しくみ」の 6 つの図（172 × 104）。文は steps.ts にある。
 * 01 の加速度と 02 の高度は標準の条件での計算の結果で、ほかの形と動きは図のために決めた値。
 * 止まっているときは終わりの絵で、図を押すと初めから順に進む
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { clamp, smooth } from './vec';

type G2 = CanvasRenderingContext2D;
type XY = readonly [number, number];
const W = 172,
  H = 104,
  TAU = Math.PI * 2;
/** テーマの色（prepare で読む） */
const C = { ink: '', dim: '', bg: '' };
const FIRE = '#e07b1f',
  COLD = '#2f78ad',
  WARM = '#c2492d',
  CLOTH = '#d9542f';

/** 1 回の動きのうち、a から b までの間の進み */
const part = (k: number, a: number, b: number): number => smooth(a, b, k);

function label(g: G2, s: string, x: number, y: number, align: CanvasTextAlign = 'left', col = C.ink): void {
  g.font = '500 11px system-ui,"Hiragino Sans",sans-serif';
  g.textAlign = align;
  g.lineJoin = 'round';
  g.lineWidth = 3.5;
  g.strokeStyle = C.bg;
  g.strokeText(s, x, y);
  g.fillStyle = col;
  g.fillText(s, x, y);
}
function stroke(g: G2, pts: readonly XY[], col: string, w = 1.6, dash: number[] = []): void {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.setLineDash(dash);
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.stroke();
  g.setLineDash([]);
}
function fill(g: G2, pts: readonly XY[], col: string): void {
  g.fillStyle = col;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.fill();
}
function arrow(g: G2, [x0, y0]: XY, [x1, y1]: XY, col: string, w = 3): void {
  const l = Math.hypot(x1 - x0, y1 - y0),
    head = Math.min(l, w * 2.6);
  if (l < 2) return;
  const c = (x1 - x0) / l,
    s = (y1 - y0) / l,
    at = (a: number, b: number): XY => [x0 + a * c - b * s, y0 + a * s + b * c];
  stroke(g, [at(0, 0), at(l - head * 0.8, 0)], col, w);
  fill(g, [at(l, 0), at(l - head, head * 0.6), at(l - head, -head * 0.6)], col);
}
/** 機体。原点は重心のあたりで、a は真上からの傾き [rad]（右が正）。fuel は残りの推進薬の割合で、省くと中を見せない */
function rocket(g: G2, [x, y]: XY, a: number, len: number, o: { fuel?: number; fire?: number } = {}): void {
  const r = len * 0.09;
  g.save();
  g.translate(x, y);
  g.rotate(a);
  if (o.fire) {
    fill(
      g,
      [
        [-r * 0.8, len / 2],
        [r * 0.8, len / 2],
        [0, len * (0.5 + 0.4 * o.fire)],
      ],
      FIRE,
    );
  }
  for (const s of [-1, 1])
    fill(
      g,
      [
        [s * r, len * 0.26],
        [s * r * 2.6, len * 0.44],
        [s * r * 2.6, len / 2],
        [s * r, len / 2],
      ],
      C.ink,
    );
  g.fillStyle = C.ink;
  g.beginPath();
  g.moveTo(-r, len / 2);
  g.lineTo(-r, -len * 0.28);
  g.quadraticCurveTo(-r * 0.7, -len * 0.42, 0, -len / 2);
  g.quadraticCurveTo(r * 0.7, -len * 0.42, r, -len * 0.28);
  g.lineTo(r, len / 2);
  g.fill();
  if (o.fuel !== undefined) {
    const w = r * 0.62,
      top = -len * 0.2,
      deep = len * 0.64;
    g.fillStyle = C.bg;
    g.fillRect(-w, top, w * 2, deep);
    g.fillStyle = FIRE;
    g.fillRect(-w, top + deep * (1 - o.fuel), w * 2, deep * o.fuel);
  }
  g.restore();
}
function ground(g: G2, y: number, x0 = 0, x1 = W): void {
  stroke(
    g,
    [
      [x0, y],
      [x1, y],
    ],
    C.dim,
    1.5,
  );
}

/* ---------- 01 推進薬が減ると加速が増える ---------- */
/** 0・1・3・5・8・10・12・15・18・20・22・24.5 秒の加速度 [G] */
const PUSH: readonly XY[] = [
  [0.2, 5.89],
  [1, 5.93],
  [3, 5.97],
  [5, 5.93],
  [8, 5.39],
  [10, 5.22],
  [12, 5.14],
  [15, 5.16],
  [18, 5.32],
  [20, 5.59],
  [22, 5.92],
  [24.5, 6.45],
];
function lighter(g: G2, k: number): void {
  const t = 24.5 * clamp(k / 0.92, 0, 1),
    left = 1 - t / 25,
    x = (s: number): number => 86 + s * 3.1,
    y = (a: number): number => 90 - a * 10;
  rocket(g, [28, 46], 0, 62, { fuel: left, fire: 1 });
  label(g, '推進薬', 47, 74);
  stroke(
    g,
    [
      [86, 8],
      [86, 90],
      [166, 90],
    ],
    C.dim,
    1.5,
  );
  label(g, '加速度', 91, 16);
  const done = PUSH.filter(([s]) => s <= t);
  if (done.length > 1)
    stroke(
      g,
      done.map(([s, a]): XY => [x(s), y(a)]),
      FIRE,
      3,
    );
}

/* ---------- 02 燃え終わってからの上昇 ---------- */
/** 打ち上げからの秒数と高度 [km] */
const CLIMB: readonly XY[] = [
  [0, 0],
  [5, 0.59],
  [10, 2.35],
  [15, 5.16],
  [20, 9],
  [25, 14],
  [30, 19.22],
  [40, 28.8],
  [50, 37],
  [60, 43.89],
  [75, 52.3],
  [90, 58.7],
  [105, 63.4],
  [120, 66.2],
  [129, 66.97],
];
function coast(g: G2, k: number): void {
  const x = (s: number): number => 22 + s * 0.86,
    y = (h: number): number => 92 - h * 1.12,
    t = 129 * clamp(k / 0.92, 0, 1),
    i = Math.max(
      1,
      CLIMB.findIndex(([s]) => s >= t),
    ),
    [a, b] = [CLIMB[i - 1], CLIMB[i]],
    u = (t - a[0]) / (b[0] - a[0]),
    now: XY = [t, a[1] + (b[1] - a[1]) * u],
    done = [...CLIMB.slice(0, i), now],
    at = (ps: readonly XY[]): XY[] => ps.map(([s, h]) => [x(s), y(h)]);
  ground(g, 92);
  stroke(g, at(done.filter(([s]) => s >= 25)), COLD, 2.5, [4, 3]);
  stroke(g, at(done.filter(([s]) => s <= 25)), FIRE, 4);
  if (t >= 25) label(g, '14 km で燃焼終了', 56, y(14) + 7);
  if (k > 0.9) label(g, '67 km', x(129) - 2, y(67) + 24, 'right');
  rocket(g, [x(now[0]), y(now[1])], Math.atan2(0.86 * (b[0] - a[0]), 1.12 * (b[1] - a[1])), 22, {
    fire: t < 25 ? 1 : 0,
  });
}

/* ---------- 03 機首が風上へ向く ---------- */
function intoWind(g: G2, k: number): void {
  const go = part(k, 0, 0.95),
    /* 0 から q までの道。turn は曲がりの強さ */
    way = (q: number, turn: number): XY => [46 + turn * q ** 1.7, 90 - (84 - turn * 0.38) * q],
    pts = (to: number, turn: number): XY[] => Array.from({ length: 25 }, (_, i) => way((to * i) / 24, turn)),
    p = way(go * 0.86, 70),
    n = way(go * 0.86 + 0.01, 70);
  ground(g, 92);
  stroke(g, pts(0.9, 6), C.dim, 1.6, [3, 3]);
  stroke(g, pts(go * 0.86, 70), COLD, 2.5);
  rocket(g, p, Math.atan2(n[0] - p[0], p[1] - n[1]), 30, { fire: 1 });
  label(g, '無風', 44, 24, 'right');
  for (const [i, y] of [58, 70, 82].entries()) {
    const s = ((k * 3 + i * 0.3) % 1) * 10;
    arrow(g, [164 - s, y], [140 - s, y], WARM, 2.4);
  }
  label(g, '向かい風', 164, 50, 'right');
}

/* ---------- 04 気温による空気の濃さの違い ---------- */
/** 空気の粒の位置（0〜1 の乱数の列）。下ほど多く、scale が小さいほど低い所に集まる */
const GRAIN = Array.from({ length: 64 }, (_, i): XY => [(i * 0.618034 + 0.13) % 1, (i + 0.5) / 64]);
function cold(g: G2, k: number): void {
  for (const [i, [name, scale, top, col]] of (
    [
      ['−10 ℃', 20, 70, COLD],
      ['40 ℃', 33, 65.8, WARM],
    ] as const
  ).entries()) {
    const x0 = 8 + i * 84,
      y = 92 - (62 + (top - 65.8) * 2.4) * part(k, 0, 0.9);
    g.fillStyle = col;
    g.globalAlpha = 0.6;
    for (const [a, b] of GRAIN) {
      const h = -Math.log(1 - b) * scale;
      if (h > 74) continue;
      g.beginPath();
      g.arc(x0 + 2 + a * 68, 90 - h, 1.5, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
    ground(g, 93, x0, x0 + 72);
    stroke(
      g,
      [
        [x0 + 40, 92],
        [x0 + 40, y + 14],
      ],
      col,
      2,
    );
    rocket(g, [x0 + 40, y], 0, 26);
    label(g, name, x0, 14);
  }
}

/* ---------- 05 2 段階のパラシュート ---------- */
function canopy(g: G2, [x, y]: XY, r: number, drop: number): void {
  g.fillStyle = CLOTH;
  g.beginPath();
  g.arc(x, y, r, Math.PI, 0);
  g.fill();
  for (const s of [-1, -0.35, 0.35, 1])
    stroke(
      g,
      [
        [x + s * r, y],
        [x, y + drop],
      ],
      C.ink,
      0.9,
    );
}
function twoChutes(g: G2, k: number): void {
  ground(g, 96);
  for (const [y, name] of [
    [34, '4.6 km'],
    [70, '1 km'],
  ] as const) {
    stroke(
      g,
      [
        [44, y],
        [W - 6, y],
      ],
      C.dim,
      1,
      [2, 3],
    );
    label(g, name, 40, y + 4, 'right');
  }
  const body = (p: XY, a: number, al: number): void => {
    g.globalAlpha = al;
    rocket(g, p, a, 24);
    g.globalAlpha = 1;
  };
  /* 横を向いて落ち、小さい傘、大きい傘の順に進む。前の姿は薄く残す */
  const a = part(k, 0, 0.3),
    b = part(k, 0.3, 0.62),
    c = part(k, 0.62, 0.95);
  body([66, 6 + 18 * a], Math.PI / 2 - 0.15, b ? 0.6 : 1);
  if (b) {
    g.globalAlpha = c ? 0.6 : 1;
    canopy(g, [100, 22 + 16 * b], 7, 11);
    body([100, 45 + 16 * b], 0, c ? 0.6 : 1);
  }
  if (c) {
    canopy(g, [142, 46 + 12 * c], 19, 17);
    body([142, 71 + 12 * c], 0, 1);
  }
}

/* ---------- 06 遅れて届く音 ---------- */
function lateSound(g: G2, k: number): void {
  const from: XY = [104, 40],
    ear: XY = [26, 84],
    far = Math.hypot(from[0] - ear[0], from[1] - ear[1]),
    q = clamp(k / 0.9, 0, 1),
    r = q * far;
  ground(g, 96);
  g.save();
  g.beginPath();
  g.rect(0, 0, W, 95);
  g.clip();
  g.strokeStyle = COLD;
  for (const [i, d] of [0, 7, 14].entries()) {
    if (r - d < 4) continue;
    g.lineWidth = 2.4 - i * 0.6;
    g.globalAlpha = 0.9 - i * 0.25;
    g.beginPath();
    g.arc(...from, r - d, Math.PI * 0.62, Math.PI * 1.08);
    g.stroke();
  }
  g.restore();
  stroke(
    g,
    [
      [90, 95],
      [from[0], from[1]],
      [from[0] + 12 * q, from[1] - 24 * q],
    ],
    C.dim,
    1.5,
    [3, 3],
  );
  g.fillStyle = COLD;
  g.beginPath();
  g.arc(...from, 3.5, 0, TAU);
  g.fill();
  rocket(g, [from[0] + 12 * q, from[1] - 24 * q], 0.42, 24);
  /* 聞いている人 */
  g.fillStyle = C.ink;
  g.beginPath();
  g.arc(20, 78, 4.5, 0, TAU);
  g.fill();
  g.beginPath();
  g.roundRect(15, 84, 10, 12, [5, 5, 0, 0]);
  g.fill();
  label(g, '高度 10 km', 112, 48);
  label(g, `${Math.round(30 * q)} 秒後`, 8, 66);
}

const FIGS: readonly HowFig[] = [
  { draw: lighter, dur: 3 },
  { draw: coast, dur: 3.4 },
  { draw: intoWind, dur: 2.6 },
  { draw: cold, dur: 2.4 },
  { draw: twoChutes, dur: 3.6 },
  { draw: lateSound, dur: 3 },
];
export function mountHow(host: HTMLElement): void {
  const prepare = (): void => {
    const css = cssVars();
    C.ink = css('--ink');
    C.dim = css('--ink-3');
    C.bg = css('--surface');
  };
  mountHowAnim(host, FIGS, { w: W, h: H, prepare });
}
