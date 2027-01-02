/**
 * 「しくみ」の 5 つの図（172 × 104）。文は steps.ts にある。
 * 色は上の図と同じで、青い玉が電子、橙の輪が正孔。配色の設定に関わらず暗い。
 * 止まっているときは完成した絵で、図を押すと初めから順に進む
 */
import { line } from '@lib/gfx/figure-marks';
import { mix, smooth } from '@lib/num/mix';
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { ball, css, fill, type G, glow, photon, ring } from './draw';
import { LIGHT, type P2, type RGB } from './pixel';

const [W, H] = [172, 104];
const BG = '#0b0e12';
const INK = '#d5dde2';
const DIM = '#5b6771';
const METAL = '#8d9aa5';
/** 層の色。正孔輸送層・発光層・電子輸送層 */
const LAYER = ['#3a2c22', '#24382c', '#1f3240'] as const;
const WHITE: RGB = [0.92, 0.95, 1];

function text(g: G, s: string, x: number, y: number, c = INK): void {
  g.font = '500 10.5px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = c;
  g.fillText(s, x, y);
}
function rect(g: G, x: number, y: number, w: number, h: number, c: string): void {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}
/** 分子から分子へ、少し上がっては下りながら進む位置。u は 0〜n で、整数のとき分子の上にある */
function hop(at: readonly P2[], u: number): P2 {
  const i = Math.min(at.length - 2, Math.max(0, Math.floor(u)));
  const f = smooth(0.25, 0.9, Math.min(1, Math.max(0, u - i)));
  const [a, b] = [at[i], at[i + 1]];
  return [mix(a[0], b[0], f), mix(a[1], b[1], f) - 5 * Math.sin(f * Math.PI)];
}

/* ---------- 01 電子と正孔が結びつく ---------- */
const MID = 46;
/** 分子の位置。左の陽極から右の陰極まで 9 列 */
const COL = (c: number): number => 30 + c * 14;
const ROW = [17, 46, 75] as const;
function meet(g: G, k: number): void {
  rect(g, 12, 8, 9, 76, '#b58d5c');
  rect(g, 151, 8, 9, 76, METAL);
  rect(g, 21, 8, 44, 76, LAYER[0]);
  rect(g, 65, 8, 42, 76, LAYER[1]);
  rect(g, 107, 8, 44, 76, LAYER[2]);
  const sway = (c: number, r: number): number => 4 * Math.sin(c * 2.7 + r * 1.9);
  for (let c = 0; c < 9; c++)
    for (let r = 0; r < 3; r++) {
      g.beginPath();
      g.arc(COL(c), ROW[r] + (r === 1 ? 0 : sway(c, r)), 3.4, 0, 7);
      g.fillStyle = r === 1 && c === 4 ? '#5f9a78' : 'rgb(168 184 196/.34)';
      g.fill();
    }
  const walk = k < 0.56;
  const u = k / 0.56;
  const from = (x: number, s: 1 | -1): P2[] => [
    [x, MID],
    ...Array.from({ length: 5 }, (_, i): P2 => [COL(s > 0 ? i : 8 - i), MID]),
  ];
  const [p, n] = [from(16, 1), from(156, -1)];
  const [cx, cy] = [COL(4), MID];
  /* 通った道すじ */
  for (const [s, c] of [
    [1, '#ffb36b'],
    [-1, '#62d0ea'],
  ] as const) {
    const far = walk ? hop(s > 0 ? p : n, u * 5)[0] : cx - s * 9;
    line(
      g,
      [
        [s > 0 ? 21 : 151, MID + 9],
        [far, MID + 9],
      ],
      c,
      1.2,
      [2, 3],
    );
  }
  if (walk) {
    ball(g, ...hop(p, u * 5), 5.4, 1);
    ball(g, ...hop(n, u * 5), 5.4, -1);
  } else {
    /* 結びついて分子のエネルギーが高くなり、光を出して戻る */
    const up = smooth(0.56, 0.64, k) * (1 - 0.55 * smooth(0.76, 0.9, k));
    glow(g, cx, cy, 30, LIGHT.g, 0.9 * up);
    ball(g, cx - 4.5, cy, 5, 1);
    ball(g, cx + 4.5, cy, 5, -1);
    ring(g, cx, cy, 12.5);
    const t = smooth(0.74, 1, k);
    const a = -0.32;
    const d = mix(14, 78, t);
    photon(
      g,
      cx + d * Math.cos(a),
      cy + d * Math.sin(a),
      Math.cos(a),
      Math.sin(a),
      Math.min(d - 12, 40),
      LIGHT.g,
      smooth(0.74, 0.78, k),
    );
  }
  text(g, '陽極', 17, 95);
  text(g, '発光層', 86, 95);
  text(g, '陰極', 155, 95);
}

/* ---------- 02 準位 ---------- */
/** 準位 [eV] の高さ */
const Y = (ev: number): number => 10 + (ev - 1.9) * 16.4;
const BAND = [
  { x: 18, w: 46, e: 2.0, h: 5.5 },
  { x: 64, w: 44, e: 2.9, h: 6.0 },
  { x: 108, w: 46, e: 2.7, h: 6.2 },
] as const;
const DYE = 5.7;
/** 段差 x で止まって戻る矢印。s は進んできた向き、up は戻りを上に描くか */
function back(g: G, x: number, y: number, s: 1 | -1, up: boolean, c: string): void {
  const [e, d] = [y + (up ? -9 : 9), x - s * 9];
  g.beginPath();
  g.moveTo(d, y);
  g.bezierCurveTo(x - s * 0.5, y, x - s * 0.5, e, d, e);
  g.moveTo(d + s * 3.5, e - 3);
  g.lineTo(d, e);
  g.lineTo(d + s * 3.5, e + 3);
  g.strokeStyle = c;
  g.lineWidth = 1.5;
  g.stroke();
}
function gather(g: G, k: number): void {
  for (const [i, b] of BAND.entries()) {
    rect(g, b.x, Y(b.e), b.w, Y(b.h) - Y(b.e), LAYER[i]);
    for (const [v, c] of [
      [b.e, '#62d0ea'],
      [b.h, '#ffb36b'],
    ] as const)
      line(
        g,
        [
          [b.x, Y(v)],
          [b.x + b.w, Y(v)],
        ],
        c,
        1.8,
      );
  }
  line(
    g,
    [
      [68, Y(DYE)],
      [104, Y(DYE)],
    ],
    '#8fb7a0',
    1.4,
    [3, 2.5],
  );
  /* 電子と正孔を止める段差 */
  line(
    g,
    [
      [64, Y(2.0)],
      [64, Y(2.9)],
    ],
    '#62d0ea',
    1.8,
  );
  line(
    g,
    [
      [108, Y(DYE)],
      [108, Y(6.2)],
    ],
    '#ffb36b',
    1.8,
  );
  /* 左の陽極と右の陰極 */
  rect(g, 6, Y(5.48), 12, 3, '#b58d5c');
  rect(g, 154, Y(2.72), 12, 3, METAL);
  const R = 4.6;
  const go = (at: number): number => smooth(at, at + 0.34, k);
  const lit = smooth(0.72, 0.82, k);
  for (let i = 0; i < 3; i++) {
    const t = go(i * 0.17);
    if (t <= 0) continue;
    /* 電子。発光層へ下りて、正孔輸送層との段差で止まる */
    const x = mix(160, 79 + i * 10.5, t);
    ball(g, x, Y(x > 108 ? 2.7 : 2.9) - R - 1.5, R, -1, Math.min(1, t * 8));
    /* 正孔。発光材料の準位に集まり、電子輸送層との段差で止まる */
    const q = mix(12, 93 - i * 10.5, t);
    ball(g, q, Y(q < 64 ? 5.5 : DYE) + (q < 64 ? R + 1.5 : 0), R, 1, Math.min(1, t * 8));
  }
  if (k > 0.5) {
    g.globalAlpha = smooth(0.5, 0.6, k);
    back(g, 64, Y(2.9) - R - 1.5, -1, true, '#62d0ea');
    back(g, 108, Y(DYE), 1, false, '#ffb36b');
    g.globalAlpha = 1;
  }
  glow(g, 86, Y(4.35), 24, LIGHT.g, 0.85 * lit);
  text(g, '正孔輸送層', 38, 95);
  text(g, '発光層', 86, 95);
  text(g, '電子輸送層', 134, 95);
}

/* ---------- 03 塗り分けと、白い光 ---------- */
const PAINT = ['r', 'g', 'b'] as const;
const FILTER = ['r', 'w', 'b', 'g'] as const;
/** 上へ出ていく光 */
function beam(g: G, x: number, y0: number, y1: number, c: RGB, t: number): void {
  if (t <= 0) return;
  const y = mix(y0, y1, t);
  const q = g.createLinearGradient(0, y0, 0, y);
  q.addColorStop(0, css(c, 0.25));
  q.addColorStop(1, css(c, 0.95));
  g.strokeStyle = q;
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(x, y0);
  g.lineTo(x, y);
  g.stroke();
  fill(
    g,
    [
      [x - 6, y + 1],
      [x, y - 7],
      [x + 6, y + 1],
    ],
    css(c),
  );
}
function colors(g: G, k: number): void {
  const t = smooth(0.1, 0.5, k);
  const out = smooth(0.5, 0.95, k);
  const on = 0.25 + 0.75 * smooth(0, 0.15, k);
  PAINT.forEach((c, i) => {
    const x = 9 + i * 18;
    rect(g, x, 76, 14, 5, METAL);
    rect(g, x, 62, 14, 14, css(LIGHT[c].map((v) => v * on)));
    beam(g, x + 7, 58, 18, LIGHT[c], smooth(0.1, 0.95, k));
  });
  rect(g, 76, 62, 88, 14, css(WHITE.map((v) => v * on)));
  FILTER.forEach((c, i) => {
    const x = 77 + i * 22;
    rect(g, x, 76, 20, 5, METAL);
    beam(g, x + 10, 58, 50, WHITE, c === 'w' ? 0 : t);
    if (c === 'w') {
      beam(g, x + 10, 58, 18, WHITE, smooth(0.1, 0.95, k));
      return;
    }
    rect(g, x, 34, 20, 8, css(LIGHT[c].map((v) => v * 0.6)));
    beam(g, x + 10, 31, 18, LIGHT[c], out);
  });
  text(g, '塗り分け', 34, 95);
  text(g, 'カラーフィルター', 120, 95);
}

/* ---------- 04 副画素の並び ---------- */
const CELL = 17;
const SPOT: Record<'r' | 'g' | 'b', string> = { r: '#f0453c', g: '#35d66b', b: '#4a6cff' };
function counts(g: G, k: number): void {
  const [xa, xb, y0] = [9, 95, 10];
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      const y = y0 + j * CELL;
      for (const [n, c] of PAINT.entries()) rect(g, xa + i * CELL + 2 + n * 4.8, y + 2, 3.5, CELL - 4, SPOT[c]);
      const c = (i + j) % 2 ? 'b' : 'r';
      const [x, r] = [xb + i * CELL, c === 'b' ? 5.4 : 4.5];
      const [cx, cy] = [x + CELL * 0.7, y + CELL * 0.68];
      fill(
        g,
        [
          [cx, cy - r],
          [cx + r, cy],
          [cx, cy + r],
          [cx - r, cy],
        ],
        SPOT[c],
      );
      g.fillStyle = SPOT.g;
      g.beginPath();
      g.ellipse(x + CELL * 0.27, y + CELL * 0.25, 3.3, 2.2, (i + j) % 2 ? -Math.PI / 4 : Math.PI / 4, 0, 7);
      g.fill();
    }
  /* 画素 1 つ分を囲み、順に動かす */
  const n = Math.min(3, Math.floor(k * 4));
  const at = n + smooth(0.55, 1, k * 4 - n);
  const i = Math.min(2, at);
  const j = Math.max(0, Math.min(3, at) - 2);
  for (const x of [xa, xb]) {
    g.strokeStyle = '#fff';
    g.lineWidth = 1.8;
    g.strokeRect(x + i * CELL - 0.5, y0 + (1 + j) * CELL - 0.5, CELL + 1, CELL + 1);
  }
  text(g, '1 画素に 3 つ', xa + 34, 92);
  text(g, '1 画素に 2 つ', xb + 34, 92);
}

/* ---------- 05 液晶との違い ---------- */
/** 4 つの画素の明るさ。順に切り替わり、最後が完成した絵 */
const SHOW = [
  [0.9, 0.9, 0.9, 0.9],
  [0, 0.35, 0.9, 0.5],
  [0.9, 0.35, 0, 0.6],
] as const;
function compare(g: G, k: number): void {
  const p = k * 2;
  const i = Math.min(1, Math.floor(p));
  const u = smooth(0.35, 0.85, p - i);
  const ray = (x0: number, x1: number, y: number, v: number): void => {
    if (v < 0.02) return;
    line(
      g,
      [
        [x0, y],
        [x1 - 4, y],
      ],
      css(WHITE, v),
      3,
    );
    fill(
      g,
      [
        [x1 - 5, y - 4.5],
        [x1, y],
        [x1 - 5, y + 4.5],
      ],
      css(WHITE, v),
    );
  };
  rect(g, 8, 10, 8, 74, css(WHITE));
  for (let n = 0; n < 4; n++) {
    const v = mix(SHOW[i][n], SHOW[i + 1][n], u);
    const y = 10 + n * 19;
    ray(18, 36, y + 8.5, 0.85);
    ray(56, 78, y + 8.5, v);
    rect(g, 38, y, 15, 17, '#1b2730');
    /* 液晶の分子。光を通すほど寝る */
    const a = mix(Math.PI / 2, 0.1, v / 0.9);
    for (const dy of [5, 12])
      line(
        g,
        [
          [45.5 - 5 * Math.cos(a), y + dy - 2.4 * Math.sin(a)],
          [45.5 + 5 * Math.cos(a), y + dy + 2.4 * Math.sin(a)],
        ],
        '#86b4cc',
        2.6,
      );
    glow(g, 118, y + 8.5, 20, WHITE, v * 0.5);
    rect(g, 111, y, 15, 17, css(WHITE.map((c) => c * v * v + 0.006)));
    g.strokeStyle = DIM;
    g.lineWidth = 1;
    g.strokeRect(111, y, 15, 17);
    ray(130, 158, y + 8.5, v);
  }
  text(g, '液晶', 45, 95);
  text(g, '有機EL', 119, 95);
}

const FIGS: readonly HowFig[] = [
  { draw: meet, dur: 5 },
  { draw: gather, dur: 5 },
  { draw: colors, dur: 4 },
  { draw: counts, dur: 5 },
  { draw: compare, dur: 5 },
];
export function mountHow(host: HTMLElement): void {
  const figs = FIGS.map(({ draw, dur }) => ({
    dur,
    draw: (g: G, k: number): void => {
      g.fillStyle = BG;
      g.fillRect(0, 0, W, H);
      draw(g, k);
    },
  }));
  mountHowAnim(host, figs, { w: W, h: H, zoom: 2 });
}
