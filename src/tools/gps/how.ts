/**
 * 「しくみ」の 8 つの図（172 × 104）。文は steps.ts にある。
 * 衛星は色で見分け、白（明るい表示では黒）は受信機の側、黄は求まった時間と位置。
 * 5〜8 の円は平面の中の球の切り口で、交わる点は実際の距離から決める。止まっているときは完成した絵で、図を押すと初めから順に進む
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { C as LIGHT } from './orbit';
import { chips } from './prn';

type G = CanvasRenderingContext2D;
type P2 = readonly [number, number];
const W = 172,
  H = 104,
  /** 5〜7 の図で、文字の行の上の端 */
  FLOOR = 86;
/** テーマの色（prepare で読む） */
const C = { sat: ['', '', '', ''], ink: '', dim: '', bg: '', hit: '' };
const FONT = '500 11px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif';
const MONO = '600 10.5px ui-monospace,"SF Mono",Menlo,Consolas,monospace';
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** 1 周の a から b までの間の進み。初めと終わりはゆるめる */
const part = (k: number, a: number, b: number): number => {
  const t = clamp((k - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const TAU = 2 * Math.PI;

/* ---------- 線と文字 ---------- */
function text(g: G, s: string, x: number, y: number, col = C.ink, al: CanvasTextAlign = 'center', font = FONT): void {
  g.font = font;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.fillStyle = col;
  g.fillText(s, x, y);
}
function line(g: G, a: P2, b: P2, col: string, w = 1.5): void {
  g.beginPath();
  g.moveTo(...a);
  g.lineTo(...b);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}
/** 円。下の文字の行には描かない */
function ring(g: G, [x, y]: P2, r: number, col: string, w = 1.6): void {
  g.save();
  g.beginPath();
  g.rect(0, 0, W, FLOOR);
  g.clip();
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
  g.restore();
}
function dot(g: G, [x, y]: P2, col: string, r = 4): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = col;
  g.fill();
  g.strokeStyle = C.bg;
  g.lineWidth = 1.4;
  g.stroke();
}
/** 衛星。胴と左右の太陽電池 */
function craft(g: G, [x, y]: P2, col: string, a = 0): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.fillStyle = col;
  g.fillRect(-10, -2.4, 6.4, 4.8);
  g.fillRect(3.6, -2.4, 6.4, 4.8);
  g.fillRect(-4, -0.6, 8, 1.2);
  g.fillRect(-2.2, -3.2, 4.4, 6.4);
  g.restore();
}
/** 手に持つ受信機 */
function phone(g: G, x: number, y: number): void {
  g.beginPath();
  g.roundRect(x - 6, y - 10, 12, 20, 2.5);
  g.fillStyle = C.ink;
  g.fill();
  g.fillStyle = C.bg;
  g.fillRect(x - 4, y - 7, 8, 12.5);
}
/** コードの並び。x0〜x1 に、ずらした量 off [チップ] で描く */
function code(
  g: G,
  bits: readonly number[],
  x0: number,
  x1: number,
  y: number,
  h: number,
  off: number,
  col: string,
): void {
  const w = 5;
  g.save();
  g.beginPath();
  g.rect(x0, y, x1 - x0, h);
  g.clip();
  g.fillStyle = col;
  const n = bits.length,
    k0 = Math.floor(off);
  for (let k = 0; k <= (x1 - x0) / w + 1; k++)
    if (bits[(((k + k0) % n) + n) % n]) g.fillRect(x0 + (k - (off - k0)) * w, y, w + 0.3, h);
  g.restore();
}
const BITS = chips(21, 200);

/* ---------- 1〜4: 時間から距離 ---------- */
/** 送った時刻と、受信機の時計の時刻。差は GAP ミリ秒 */
const SENT = '12:00:00.0266',
  GOT = '12:00:00.1000',
  GAP = 73.4;
function send(g: G, k: number): void {
  const [a, b]: P2[] = [
      [24, 24],
      [146, 82],
    ],
    L = Math.hypot(b[0] - a[0], b[1] - a[1]) - 34;
  craft(g, a, C.sat[0], 0.44);
  phone(g, b[0] + 4, b[1]);
  g.save();
  g.translate(...a);
  g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
  code(g, BITS, 16, 16 + L * part(k, 0, 0.9), -4.5, 9, -k * 12, C.sat[0]);
  g.restore();
  text(g, SENT, 44, 16, C.ink, 'left', MONO);
}
function match(g: G, k: number): void {
  const e = part(k, 0.1, 0.75),
    done = k > 0.78;
  text(g, '届いたコード', 10, 13, C.ink, 'left');
  code(g, BITS, 10, 162, 22, 14, 0, C.sat[0]);
  code(g, BITS, 10, 162, 39, 14, (1 - e) * 13, C.ink);
  text(g, '受信機のコード', 10, 63, C.ink, 'left');
  if (!done) return;
  g.strokeStyle = C.hit;
  g.lineWidth = 2;
  g.strokeRect(7.5, 19.5, 157, 36);
  text(
    g,
    `送った時刻 ${SENT}`,
    86,
    88,
    C.ink,
    'center',
    '600 10.5px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif',
  );
}
function gap(g: G, k: number): void {
  const x0 = 34,
    x1 = 138,
    x = x0 + (x1 - x0) * part(k, 0.1, 0.7),
    y = 56;
  line(g, [8, y], [164, y], C.dim, 1.5);
  line(g, [x0, y], [x, y], C.hit, 5);
  line(g, [x0, y - 9], [x0, y + 9], C.sat[0], 2.5);
  text(g, '送った時刻', x0 - 24, y - 33, C.ink, 'left');
  text(g, SENT.slice(6), x0 - 24, y - 18, C.sat[0], 'left', MONO);
  if (k < 0.7) return;
  line(g, [x1, y - 9], [x1, y + 9], C.ink, 2.5);
  text(g, '受信機の時計', x1 + 26, y - 33, C.ink, 'right');
  text(g, GOT.slice(6), x1 + 26, y - 18, C.ink, 'right', MONO);
  if (k > 0.82)
    text(
      g,
      `差 ${GAP} ms`,
      (x0 + x1) / 2,
      y + 24,
      C.ink,
      'center',
      '700 12px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif',
    );
}
function length(g: G, k: number): void {
  const a: P2 = [22, 40],
    b: P2 = [150, 40],
    t = part(k, 0.05, 0.8),
    x = a[0] + 14 + (b[0] - a[0] - 26) * t;
  craft(g, a, C.sat[0], Math.PI / 2);
  phone(g, b[0], b[1]);
  line(g, [a[0] + 14, 40], [x, 40], C.hit, 3);
  for (let j = 0; j < 3; j++) {
    const r = 5 + j * 5;
    g.beginPath();
    g.arc(x - 12, 40, r + 4, -0.7, 0.7);
    g.strokeStyle = C.sat[0];
    g.globalAlpha = t < 1 ? 0.4 + j * 0.25 : 0;
    g.lineWidth = 1.6;
    g.stroke();
  }
  g.globalAlpha = 1;
  text(g, `${(t * GAP).toFixed(1)} ms`, 86, 20, C.ink);
  text(
    g,
    `${(Math.round((t * GAP * LIGHT) / 1e8) * 100).toLocaleString('en-US')} km`,
    86,
    76,
    C.ink,
    'center',
    '700 14px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif',
  );
}

/* ---------- 5〜8: 距離から位置 ---------- */
const ME: P2 = [88, 62];
const SKY: readonly P2[] = [
  [30, 14],
  [146, 18],
  [88, 8],
  [16, 58],
];
const far = (p: P2, q: P2 = ME): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
function narrow(g: G, k: number): void {
  for (let i = 0; i < 3; i++) {
    const t = part(k, 0.02 + i * 0.27, 0.24 + i * 0.27);
    craft(g, SKY[i], C.sat[i], [-0.6, 0.6, 0][i]);
    if (t > 0) ring(g, SKY[i], far(SKY[i]) * t, C.sat[i]);
  }
  if (k > 0.85) {
    dot(g, ME, C.hit, 5);
    text(g, '自分の位置', 88, 95);
  }
}
/** 時計のずれを距離にした値 */
const SLIP = 12;
function slip(g: G, k: number): void {
  const e = SLIP * part(k, 0.15, 0.7);
  for (let i = 0; i < 3; i++) {
    const r = far(SKY[i]);
    craft(g, SKY[i], C.sat[i], [-0.6, 0.6, 0][i]);
    g.globalAlpha = 0.3;
    ring(g, SKY[i], r, C.sat[i], 1.2);
    g.globalAlpha = 1;
    ring(g, SKY[i], r + e, C.sat[i]);
  }
  text(g, k < 0.15 ? '時計が正しい' : '時計が進んでいる', 88, 95);
}
function four(g: G, k: number): void {
  const t = part(k, 0.15, 0.8),
    e = SLIP * (1 - t);
  for (let i = 0; i < 4; i++) {
    craft(g, SKY[i], C.sat[i], [-0.6, 0.6, 0, 1.5][i]);
    ring(g, SKY[i], far(SKY[i]) + e, C.sat[i]);
  }
  if (t >= 1) dot(g, ME, C.hit, 5);
  text(g, t < 1 ? '時計を合わせていく' : '時計と位置が決まる', 88, 95);
}
/** 2 機の距離の誤差の幅と、それが重なる所。dirs は衛星の向き [rad] */
function fuzzy(g: G, x: number, dirs: readonly [number, number], k: number, cols: readonly string[]): void {
  const at: P2 = [x, 64],
    R = 46,
    w = 5,
    t = part(k, 0.05, 0.6),
    sat = dirs.map((a): P2 => [at[0] + R * Math.cos(a), at[1] - R * Math.sin(a)]),
    /* 自分の位置の両側だけの弧 */
    arc = (i: number): void => {
      const a = Math.PI - dirs[i];
      g.beginPath();
      g.arc(...sat[i], R + w, a - 0.62, a + 0.62);
      g.arc(...sat[i], R - w, a + 0.62, a - 0.62, true);
      g.closePath();
    };
  for (const i of [0, 1]) {
    arc(i);
    g.globalAlpha = 0.36 * t;
    g.fillStyle = cols[i];
    g.fill();
  }
  g.save();
  for (const i of [0, 1]) {
    arc(i);
    g.clip();
  }
  g.globalAlpha = part(k, 0.6, 0.85);
  g.fillStyle = C.hit;
  g.fillRect(0, 0, W, H);
  g.restore();
  g.globalAlpha = 1;
  for (const i of [0, 1]) craft(g, sat[i], cols[i], Math.PI / 2 - dirs[i]);
}
function spread(g: G, k: number): void {
  fuzzy(g, 44, [1.28, 1.86], k, C.sat);
  fuzzy(g, 122, [0.8, 2.34], k, C.sat);
  text(g, '近い', 44, 95);
  text(g, '離れている', 122, 95);
}

const FIGS: readonly HowFig[] = [
  { draw: send, dur: 3 },
  { draw: match, dur: 3.2 },
  { draw: gap, dur: 2.8 },
  { draw: length, dur: 2.8 },
  { draw: narrow, dur: 3.4 },
  { draw: slip, dur: 2.6 },
  { draw: four, dur: 3 },
  { draw: spread, dur: 2.6 },
];
export function mountHow(host: HTMLElement): void {
  mountHowAnim(host, FIGS, {
    w: W,
    h: H,
    zoom: 1.5,
    prepare() {
      const v = cssVars(host);
      Object.assign(C, {
        sat: [v('--gps-a'), v('--gps-b'), v('--gps-c'), v('--gps-d')],
        ink: v('--screen-ink'),
        dim: v('--gps-dim'),
        bg: v('--screen'),
        hit: v('--gps-hit'),
      });
    },
  });
}
