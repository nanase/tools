/** 接続図の部品（canvas）: グランドへつなぐスイッチ・コンデンサ・ダイオード・センサの外形と中身・温度を測る場所。通信の内容には触れない */
import { disc, type G, ON, type Pt, poly, round, seg } from '@lib/gfx/board-parts';
import { mix } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';
import { flow, lineColor, outline, wire } from './paint';
import { V_RESET, VDD } from './sensor';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** データ線をグランドへつなぐスイッチ。(x, y) が軸、len がレバーの長さ、w が線の太さ */
export function lever(g: G, x: number, y: number, len: number, closed: boolean, on: string, w: number): void {
  const a = closed ? 0 : Math.min(0.95, Math.asin(Math.min(1, (5.5 * w) / len))),
    col = closed ? on : '#cfd6da',
    ground: Pt[] = [
      [2.6, 0],
      [1.7, 1.5],
      [0.8, 3],
    ];
  g.fillStyle = closed ? on : '#9aa4aa';
  for (const [r, d] of ground) g.fillRect(x - r * w, y + len + d * w, 2 * r * w, w);
  g.lineCap = 'round';
  seg(g, x, y, x + len * Math.sin(a), y + len * Math.cos(a), col, w);
  disc(g, x, y, w * 0.95, col);
  disc(g, x, y, w * 0.36, '#14181a');
}

/** 電圧を高さで見せるコンデンサ。破線はセンサが再起動する電圧 */
function capacitor(g: G, { x, y, w, h }: Box, v: number): void {
  const room = h * 0.84,
    level = (u: number) => y + h - room * clamp(u / VDD, 0, 1),
    top = level(v),
    col = v < V_RESET + 0.15 ? ON.warn : ON.ch1,
    limit = level(V_RESET);
  round(g, x, y, w, h, Math.min(5, w * 0.16), '#0a0d0f');
  round(g, x + 1, y + 1, w - 2, h - 2, Math.min(4, w * 0.14), '#20272c');
  g.save();
  g.beginPath();
  g.roundRect(x + 2.5, y + 2.5, w - 5, h - 5, Math.min(4, w * 0.12));
  g.clip();
  const shade = g.createLinearGradient(x, 0, x + w, 0);
  shade.addColorStop(0, mix(col, '#000000', 0.28));
  shade.addColorStop(0.35, col);
  shade.addColorStop(1, mix(col, '#000000', 0.38));
  g.fillStyle = shade;
  g.fillRect(x, top, w, y + h - top);
  g.fillStyle = mix(col, '#ffffff', 0.45);
  g.fillRect(x, top - 1, w, 2);
  g.setLineDash([3, 3]);
  seg(g, x, limit, x + w, limit, 'rgb(255 255 255 / .55)', 1);
  g.restore();
}
function diode(g: G, x: number, y: number, r: number, on: boolean): void {
  const c = on ? ON.ch1 : '#7d888f',
    e = x + r * 0.8;
  poly(
    g,
    [
      [x - r, y - r],
      [e, y],
      [x - r, y + r],
    ],
    c,
  );
  g.fillStyle = c;
  g.fillRect(e, y - r, Math.max(1.6, r * 0.32), 2 * r);
}

export interface SensorState {
  /** データ線とコンデンサの電圧 */
  v: number;
  vc: number;
  /** Low を出力しているか・充電しているか */
  low: boolean;
  charging: boolean;
  /** 粒の位相 */
  phase: number;
}
/** センサの中。左にスイッチ、右にダイオードとコンデンサ。上の (xd, y) からデータ線が入る。コンデンサの位置を返す */
export function sensorInside(g: G, { x, y, w, h }: Box, s: SensorState, xd: number): Box {
  const k = clamp(Math.min(w / 100, h / 100), 0.75, 1.35),
    lw = 3 * k,
    yb = y + h * 0.2,
    xs = x + w * 0.24,
    pivot = yb + h * 0.14,
    cap: Box = { x: x + w * 0.6, y: y + h * 0.3, w: w * 0.3, h: h * 0.58 },
    xc = cap.x + cap.w / 2,
    out: Pt[] = [
      [xd, y - 2],
      [xd, yb],
      [xs, yb],
      [xs, pivot],
    ],
    feed: Pt[] = [
      [xd, yb],
      [xc, yb],
      [xc, cap.y],
    ];
  wire(g, out, s.low ? ON.s : lineColor(s.v), lw);
  wire(g, feed, s.charging ? ON.ch1 : '#7d888f', lw * 0.8);
  diode(g, (xd + xc) / 2 + 2 * k, yb, 5.5 * k, s.charging);
  lever(g, xs, pivot, h * 0.28, s.low, ON.s, lw);
  if (s.low)
    flow(
      g,
      [
        [xd, y],
        [xd, yb],
        [xs, yb],
        [xs, yb + h * 0.42],
      ],
      s.phase,
      '#eafff1',
      1.5 * k,
      9 * k,
    );
  capacitor(g, cap, s.vc);
  if (s.charging) {
    const top: Pt = [xc, cap.y + cap.h * (1 - s.vc / VDD)];
    flow(g, [feed[0], feed[1], top], s.phase, '#fff3c0', 1.4 * k, 9 * k);
  }
  return cap;
}
/** センサの外形（TO-92。足が上）。中を見せる窓の位置を返す */
export function sensorBody(g: G, { x, y, w, h }: Box, edge: string | null): Box {
  const r = w * 0.13,
    corners = [r * 0.6, r * 0.6, r, r],
    pad = Math.max(5, w * 0.075),
    win: Box = { x: x + pad, y: y + pad, w: w - 2 * pad, h: h * 0.68 },
    face = g.createLinearGradient(x, 0, x + w, 0);
  face.addColorStop(0, '#4d565d');
  face.addColorStop(0.09, '#343b41');
  face.addColorStop(0.9, '#2c3237');
  face.addColorStop(1, '#1f2428');
  round(g, x + 5, y + 9, w, h, corners, 'rgb(10 6 2 / .34)');
  round(g, x, y + 5, w, h, corners, '#0d1012');
  round(g, x, y, w, h, corners, face);
  if (edge) {
    g.beginPath();
    g.roundRect(x, y, w, h, corners);
    g.strokeStyle = edge;
    g.lineWidth = 3;
    g.stroke();
  }
  round(g, win.x, win.y, win.w, win.h, 4, '#101315');
  g.fillStyle = '#2a2f34';
  g.fillRect(win.x, win.y, win.w, 2);
  return win;
}

/** 部屋の鉢植え。中心が原点 */
function plant(g: G): void {
  const LEAVES = [
    [-0.95, 25, 7],
    [-0.45, 31, 8],
    [0.05, 35, 8.5],
    [0.55, 30, 8],
    [1, 24, 7],
  ];
  round(g, -14, 6, 28, 19, [2, 2, 6, 6], '#c56a3f');
  round(g, -16, 2, 32, 7, 2, '#dd8052');
  for (const [a, len, w] of LEAVES) {
    g.save();
    g.translate(0, 3);
    g.rotate(a);
    disc(g, 0, -len / 2, w / 2 + 1, a > 0 ? '#3f8a58' : '#54a56c', len / 2);
    seg(g, 0, 0, 0, -len + 4, 'rgb(255 255 255 / .3)', 1);
    g.restore();
  }
}
/** 湯気の立つお茶。sec は湯気の時刻 [s] */
function tea(g: G, sec: number): void {
  for (let i = -1; i < 2; i++) {
    const steam = Array.from(
      { length: 12 },
      (_, j): Pt => [i * 8 + 2.6 * Math.sin(j * 0.55 + sec * 2.4 + i), -10 - j * 1.9],
    );
    g.lineCap = 'round';
    wire(g, steam, 'rgb(255 255 255 / .5)', 2.4);
  }
  g.beginPath();
  g.ellipse(18, 6, 8, 7, 0, 0, 7);
  g.strokeStyle = '#e9e4d6';
  g.lineWidth = 4;
  g.stroke();
  g.beginPath();
  g.moveTo(-19, -7);
  g.lineTo(19, -7);
  g.quadraticCurveTo(18, 24, 4, 24);
  g.lineTo(-4, 24);
  g.quadraticCurveTo(-18, 24, -19, -7);
  g.fillStyle = '#f3efe3';
  g.fill();
  disc(g, 0, -7, 19, '#fffdf6', 5);
  disc(g, 0, -6.4, 16, '#a75b22', 3.8);
}
/** センサ k が温度を測る場所。0 は部屋、1 はお茶 */
export function place(g: G, k: number, x: number, y: number, size: number, sec: number): void {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  disc(g, 4, 25, 25, 'rgb(10 6 2 / .28)', 6);
  if (k) tea(g, sec);
  else plant(g);
  g.restore();
}
/** 角の丸い枠の縁を光らせる */
export const lit = (g: G, { x, y, w, h }: Box, r: number, col: string): void => outline(g, x, y, w, h, r, col, 3);
