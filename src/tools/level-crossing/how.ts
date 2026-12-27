/**
 * 「しくみ」の 8 つの図（172 × 104）。文は steps.ts にある。
 * 色は「しくみ」の映像とそろえ、橙が力を出して伝える部品、青がブレーキとおもり、緑が検知の信号。寸法は図のために決めた値で、実物の比ではない。
 * 止まっているときは終わりの絵で、図を押すと初めから順に進む
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';

type G = CanvasRenderingContext2D;
type P2 = readonly [number, number];
const W = 172,
  H = 104,
  TAU = 2 * Math.PI;
/** テーマの色（prepare で読む） */
const C = { ink: '', dim: '', bg: '', d: '', h: '', s: '', red: '', yel: '', road: '' };

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** 1 周の a から b までの間の進み。初めと終わりはゆるめる */
const part = (k: number, a: number, b: number): number => {
  const t = clamp((k - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/* ---------- 共通の部品 ---------- */
function text(g: G, s: string, x: number, y: number, al: CanvasTextAlign = 'center'): void {
  g.font = '500 11px system-ui,"Hiragino Sans","Yu Gothic UI",sans-serif';
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.fillStyle = C.ink;
  g.fillText(s, x, y);
}
function line(g: G, col: string, w: number, ...p: P2[]): void {
  g.beginPath();
  for (const q of p) g.lineTo(...q);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke();
}
function fill(g: G, col: string, ...p: P2[]): void {
  g.beginPath();
  for (const q of p) g.lineTo(...q);
  g.closePath();
  g.fillStyle = col;
  g.fill();
}
const box = (g: G, col: string, x: number, y: number, w: number, h: number, r = 0): void => {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = col;
  g.fill();
};
function disc(g: G, col: string, x: number, y: number, r: number, hole = 0): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fillStyle = col;
  g.fill();
  if (hole) disc(g, C.bg, x, y, hole);
}
/** 先の太い矢印 */
function arrow(g: G, col: string, [x0, y0]: P2, [x1, y1]: P2, w = 3): void {
  const a = Math.atan2(y1 - y0, x1 - x0),
    r = w * 2.1,
    at = (t: number, l: number): P2 => [x1 + Math.cos(a + t) * l, y1 + Math.sin(a + t) * l];
  line(g, col, w, [x0, y0], [x1 - Math.cos(a) * r, y1 - Math.sin(a) * r]);
  fill(g, col, [x1 + Math.cos(a), y1 + Math.sin(a)], at(2.5, r * 1.5), at(-2.5, r * 1.5));
}
/** (x, y) を軸に a だけ回して描く */
function spin(g: G, x: number, y: number, a: number, f: () => void): void {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  f();
  g.restore();
}
/** 黄と黒の遮断かん。左の端を軸に描く */
function pole(g: G, l: number, w = 5): void {
  box(g, C.yel, 0, -w / 2, l, w, 1);
  for (let x = 6; x < l - 3; x += 12) box(g, C.ink, x, -w / 2, 6, w);
}
/** 遮断機。x が軸、th が上がった角度 */
function gate(g: G, x: number, y: number, th: number, l: number): void {
  box(g, C.ink, x - 5, y - 18, 10, 18, 1.5);
  spin(g, x, y - 14, -th, () => pole(g, l));
  disc(g, C.d, x, y - 14, 3);
}
/** 警報機。lit は光っている方（0 か 1。消えていれば -1） */
function post(g: G, x: number, y: number, h: number, lit: number, r = 5): void {
  line(g, C.ink, 2.4, [x, y], [x, y - h]);
  for (const s of [-1, 1]) {
    line(g, C.ink, r, [x - r * 1.9, y - h - s * r * 1.2], [x + r * 1.9, y - h + s * r * 1.2]);
    line(g, C.yel, r * 0.62, [x - r * 1.9, y - h - s * r * 1.2], [x + r * 1.9, y - h + s * r * 1.2]);
  }
  const at = y - h + r * 3.6;
  line(g, C.ink, 2, [x - r * 1.5, at], [x + r * 1.5, at]);
  for (const i of [0, 1]) {
    const cx = x + (i ? 1 : -1) * r * 1.5;
    disc(g, C.ink, cx, at, r);
    disc(g, lit === i ? C.red : C.dim, cx, at, r * 0.68);
  }
}
/** 横から見た車。x が前の端 */
function car(g: G, x: number, y: number, col: string): void {
  box(g, col, x - 26, y - 11, 26, 8, 2.5);
  box(g, col, x - 21, y - 17, 14, 8, 3);
  disc(g, C.ink, x - 20, y - 3, 3.2);
  disc(g, C.ink, x - 6.5, y - 3, 3.2);
}
/** 横から見た列車。x が前の端、d が進む向き */
function train(g: G, x: number, y: number, n: number, d: 1 | -1 = 1): void {
  for (let i = 0; i < n; i++) {
    const a = x - d * i * 40,
      left = d > 0 ? a - 38 : a;
    box(g, C.ink, left, y - 22, 38, 18, i ? 2 : 4);
    for (let j = 0; j < 4; j++) box(g, C.bg, left + 4 + j * 8.2, y - 18, 5.4, 6, 1);
    for (const w of [7, 13, 25, 31]) disc(g, C.ink, left + w, y - 2.6, 2.6);
  }
}

/* ---------- 図 ---------- */
function sense(g: G, k: number): void {
  const x = 26 + part(k, 0, 0.62) * 44,
    at = 124,
    on = k > 0.55,
    [a, b] = [22, 54];
  for (let i = 0; i < 12; i++) box(g, C.dim, 5 + i * 15, a - 8, 4.5, b - a + 16);
  for (const y of [a, b]) line(g, C.ink, 3, [0, y], [W, y]);
  /* 車軸と、左右の車輪 */
  for (const y of [a, b]) box(g, C.ink, x - 11, y - 4.5, 22, 9, 3);
  line(g, C.ink, 5, [x, a], [x, b]);
  box(g, C.ink, at - 17, 78, 34, 18, 3);
  for (const s of [-1, 1]) line(g, C.ink, 2, [at + s * 6, 78], [at + s * 6, s < 0 ? b : 66]);
  /* 右の線は近い方のレールをくぐって、遠い方のレールへつなぐ */
  line(g, C.ink, 2, [at + 6, 66], [at + 6, a]);
  if (on) {
    g.setLineDash([6, 5]);
    g.lineDashOffset = -k * 90;
    line(g, C.s, 3.6, [at - 6, 80], [at - 6, b], [x, b], [x, a], [at + 6, a], [at + 6, 80]);
    g.setLineDash([]);
  }
  disc(g, on ? C.s : C.dim, at, 87, 4.4);
  text(g, '踏切制御子', at - 23, 87, 'right');
}
function early(g: G, k: number): void {
  const x = -4 + part(k, 0, 1) * 62,
    y = 60;
  line(g, C.ink, 2.4, [0, y], [W, y]);
  box(g, C.road, 143, y - 2, 20, 6);
  post(g, 153, y, 34, k > 0.55 ? Math.floor(k * 12) % 2 : -1, 4);
  train(g, x, y, 2);
  line(g, C.s, 4, [56, y + 5], [56, y + 11]);
  disc(g, k > 0.94 ? C.d : C.s, 56, y + 4, 3.4);
  line(g, C.dim, 1.4, [56, 80], [153, 80]);
  arrow(g, C.dim, [100, 80], [57, 80], 1.4);
  arrow(g, C.dim, [100, 80], [152, 80], 1.4);
  text(g, '約 780 m', 104, 92);
}
function warn(g: G, k: number): void {
  const x = 86;
  line(g, C.ink, 3.4, [x, 104], [x, 24]);
  post(g, x, 104, 78, Math.floor(k * 9.99) % 2, 9.5);
  for (const s of [-1, 1])
    [0, 1, 2].forEach((i) => {
      const on = clamp(((k * 5 - i * 0.2) % 1) * 3);
      g.globalAlpha = 0.25 + 0.75 * on;
      g.beginPath();
      g.arc(x + s * 20, 26, 14 + i * 10, s > 0 ? -0.5 : Math.PI - 0.5, s > 0 ? 0.5 : Math.PI + 0.5);
      g.strokeStyle = C.s;
      g.lineWidth = 3;
      g.stroke();
    });
  g.globalAlpha = 1;
}
function close(g: G, k: number): void {
  const y = 78,
    th = (1 - part(k, 0.42, 1)) * 1.36;
  box(g, C.road, 0, y, W, H - y);
  for (const x of [62, 104]) box(g, C.ink, x, y - 2, 5, 4);
  /* 先の車は出て、後の車は手前で止まる */
  car(g, 92 + part(k, -0.3, 0.5) * 118, y, C.d);
  car(g, 2 + part(k, -0.2, 0.4) * 24, y, C.h);
  post(g, 37, y, 48, Math.floor(k * 9.99) % 2, 4.4);
  gate(g, 52, y, th, 70);
}
/** 歯の付いた輪か扇。歯の先は半径 r、根は r - t */
function gear(g: G, col: string, r: number, t: number, n: number, a0: number, step: number, whole: boolean): void {
  g.beginPath();
  if (!whole) g.moveTo(0, 0);
  for (let i = 0; i < n; i++) {
    const a = a0 + i * step;
    for (const [u, q] of [
      [-0.5, r - t],
      [-0.27, r - t],
      [-0.15, r],
      [0.15, r],
      [0.27, r - t],
      [0.5, r - t],
    ] as const)
      g.lineTo(Math.cos(a + u * step) * q, Math.sin(a + u * step) * q);
  }
  g.closePath();
  g.fillStyle = col;
  g.fill();
}
function gears(g: G, k: number): void {
  const th = (1 - part(k, 0.08, 0.92)) * 1.2,
    x = 97,
    y = 52,
    R = 34,
    n = 10,
    r = 8.5,
    step = (r / R) * (TAU / n),
    /* 小さな歯車・大きな歯車・モータの順に左へ並べる。右に置くと、かんが上がったときに扇形の歯車と重なる */
    m: P2 = [x - R - r, y],
    big = 20,
    a1 = -th * (R / r),
    mx = m[0] - 0.5,
    my = m[1] + big + 6;
  spin(g, x, y, -th, () => {
    gear(g, C.d, R + 1.6, 3.4, 9, Math.PI - step / 2 - 4 * step + 0.6, step, false);
    pole(g, 92, 6);
  });
  disc(g, C.ink, x, y, 4.6, 1.8);
  spin(g, ...m, -a1, () => {
    gear(g, C.yel, big, 3.2, 22, 0, TAU / 22, true);
    gear(g, C.d, r + 1.6, 3.4, n, TAU / n / 2, TAU / n, true);
    disc(g, C.bg, 0, 0, 2.4);
  });
  spin(g, mx, my, a1 * 3.4, () => {
    gear(g, C.d, 7.4, 3, 7, 0.2, TAU / 7, true);
    disc(g, C.bg, 0, 0, 1.8);
  });
  box(g, C.d, mx - 38, my - 7, 26, 14, 3);
  line(g, C.d, 3, [mx - 12, my], [mx - 7, my]);
  text(g, 'モータ', mx - 25, my + 16);
}
function dead(g: G, k: number): void {
  const off = k > 0.22,
    th = (1 - part(k, 0.36, 1)) * 1.15,
    x = 62,
    y = 58;
  box(g, C.dim, x - 9, y, 18, 40, 2);
  spin(g, x, y, -th, () => {
    box(g, C.h, -34, -10, 18, 20, 2);
    line(g, C.ink, 4, [-18, 0], [0, 0]);
    pole(g, 100, 6);
  });
  disc(g, C.ink, x, y, 5, 2);
  /* ブレーキは軸につながる円板を左右からはさみ、電源が切れると離れる */
  const [bx, by] = [x + 40, y + 27],
    gap = 9.5 + part(k, 0.24, 0.36) * 6;
  line(g, C.dim, 3, [x + 9, by], [bx, by]);
  disc(g, C.ink, bx, by, 9, 2);
  for (const v of [-1, 1]) box(g, C.h, bx + v * gap - 2.5, by - 9, 5, 18, 2);
  /* 電源のプラグが抜ける */
  const out = part(k, 0.14, 0.26) * 15,
    [px, py] = [126, 20],
    on = off ? C.dim : C.d;
  box(g, C.dim, px + 14, py - 11, 16, 22, 3);
  for (const v of [-1, 1]) box(g, C.bg, px + 18, py + v * 4 - 1.2, 6, 2.4);
  for (const v of [-1, 1]) line(g, C.ink, 2, [px + 8 - out, py + v * 4], [px + 15 - out, py + v * 4]);
  box(g, on, px - 6 - out, py - 8, 14, 16, 3);
  line(g, on, 2.4, [px - 7 - out, py], [px - 40, py]);
  if (k > 0.4) arrow(g, C.ink, [148, y + 9], [148, y + 25], 2.8);
}
function reopen(g: G, k: number): void {
  const y = 66,
    x = 104 + part(k, 0, 0.55) * 78,
    th = part(k, 0.55, 1) * 1.36,
    lit = k < 0.52 ? Math.floor(k * 14) % 2 : -1;
  line(g, C.ink, 2.4, [0, y], [W, y]);
  train(g, x + 62, y, 3);
  disc(g, k > 0.42 ? C.d : C.s, 118, y + 5, 3.6);
  line(g, C.s, 2.2, [118, y + 9], [118, 98], [30, 98]);
  post(g, 20, 100, 54, lit, 4.6);
  gate(g, 34, 100, th, 84);
}
function flash(g: G, k: number): void {
  const y = 80,
    on = k > 0.26,
    x = 178 - part(k, 0.2, 0.96) * 62;
  line(g, C.ink, 2.4, [0, y], [W, y]);
  box(g, C.road, 6, y - 2, 34, 6);
  car(g, 36, y - 1, C.h);
  /* 非常ボタンと、押す手 */
  line(g, C.ink, 2.2, [54, y], [54, 40]);
  box(g, C.yel, 48, 34, 12, 14, 2);
  const push = part(k, 0.1, 0.24) * 5;
  disc(g, C.red, 54, 41, 3.6);
  arrow(g, C.ink, [54, 14 + push], [54, 27 + push], 2.6);
  /* 特殊信号発光機 */
  line(g, C.ink, 2.2, [92, y], [92, 32]);
  const blink = on && Math.floor(k * 20) % 5;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 5,
      lit = on && (k === 1 || i === blink || i === (Number(blink) + 1) % 5);
    disc(g, C.ink, 92 + Math.cos(a) * 9, 22 + Math.sin(a) * 9, 4.6);
    disc(g, lit ? C.red : C.dim, 92 + Math.cos(a) * 9, 22 + Math.sin(a) * 9, 3.2);
  }
  line(g, C.s, 2, [54, y], [54, y + 10], [92, y + 10], [92, y]);
  train(g, x, y, 2, -1);
}

const FIGS: readonly HowFig[] = [sense, early, warn, close, gears, dead, reopen, flash].map((draw) => ({
  draw,
  dur: 3.6,
}));

export function mountHow(root: HTMLElement): void {
  mountHowAnim(root, FIGS, {
    w: W,
    h: H,
    zoom: 1.6,
    prepare: () => {
      const v = cssVars(root);
      Object.assign(C, {
        ink: v('--screen-ink'),
        bg: v('--screen'),
        dim: v('--lxg-dim'),
        d: v('--lxg-d'),
        h: v('--lxg-h'),
        s: v('--lxg-s'),
        red: v('--lxg-red'),
        yel: v('--lxg-yel'),
        road: v('--lxg-road'),
      });
    },
  });
}
