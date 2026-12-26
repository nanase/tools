/**
 * しくみの枠の 8 つの図（172 × 104）。文は steps.ts にある。
 * 色は「しくみ」の映像とそろえ、橙が力を出して伝える部品、青がおもりと軸。橋の寸法は図のために決めた値で、実物の比ではない。
 * 止まっているときは開き終えた絵で、図を押すと閉じた所から順に進む
 */
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';

type G = CanvasRenderingContext2D;
type P2 = readonly [number, number];
const W = 172,
  H = 104,
  TAU = 2 * Math.PI;
/** テーマの色（prepare で読む） */
const C = { ink: '', dim: '', land: '', sea: '', d: '', h: '', bg: '', red: '' };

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
  p.forEach((q, i) => {
    if (i) g.lineTo(...q);
    else g.moveTo(...q);
  });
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
const box = (g: G, col: string, x: number, y: number, w: number, h: number): void => {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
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
/** 両岸と水。x0〜x1 が水路 */
function river(g: G, x0: number, x1: number, bank = 74, sea = 84): void {
  box(g, C.sea, x0, sea, x1 - x0, H - sea);
  box(g, C.land, 0, bank, x0, H - bank);
  box(g, C.land, x1, bank, W - x1, H - bank);
}
/** こちらへ向かって来る船。s は大きさ、mast は帆柱の高さ */
function ship(g: G, x: number, s: number, mast = 52, y = 92): void {
  if (s <= 0) return;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  line(g, C.ink, 1.6, [0, -8], [0, -mast]);
  line(g, C.ink, 1.3, [-9, -mast * 0.66], [9, -mast * 0.66]);
  line(g, C.dim, 0.9, [-11, -10], [0, -mast + 3], [11, -10]);
  box(g, C.bg, -6, -19, 12, 8);
  g.strokeStyle = C.ink;
  g.lineWidth = 1.2;
  g.strokeRect(-6, -19, 12, 8);
  fill(g, C.ink, [-14, -11], [14, -11], [7, 4], [-7, 4]);
  g.restore();
}
/** 船が近づく大きさ */
const near = (k: number, a: number, b: number): number => 0.42 + 0.58 * part(k, a, b);
function car(g: G, x: number, y: number, col: string): void {
  g.beginPath();
  g.roundRect(x - 8, y - 6.5, 16, 5, 1.6);
  g.roundRect(x - 5, y - 10.5, 9, 5, 1.8);
  g.fillStyle = col;
  g.fill();
  disc(g, C.ink, x - 4.6, y - 1.8, 1.9);
  disc(g, C.ink, x + 4.6, y - 1.8, 1.9);
}

/* ---------- 図 ---------- */
function low(g: G, k: number): void {
  river(g, 56, 116);
  g.setLineDash([4, 4]);
  line(g, C.dim, 2, [2, 73], [54, 20], [118, 20], [170, 73]);
  g.setLineDash([]);
  text(g, '長い坂', 31, 20);
  const a = part(k, 0.2, 0.55) * 1.25;
  ship(g, 86, near(k, 0.3, 1), 50);
  spin(g, 56, 72, -a, () => box(g, C.ink, 0, -2, 30, 4));
  spin(g, 116, 72, a, () => box(g, C.ink, -30, -2, 30, 4));
  box(g, C.ink, 0, 70, 56, 4);
  box(g, C.ink, 116, 70, 56, 4);
  disc(g, C.h, 56, 72, 3.4);
  disc(g, C.h, 116, 72, 3.4);
}
function clear(g: G, k: number): void {
  river(g, 62, 122);
  const shut = part(k, 0.36, 0.54),
    a = part(k, 0.62, 1) * 1.2,
    red = k > 0.08,
    y = 68;
  spin(g, 62, y + 2, -a, () => box(g, C.ink, 0, -2, 60, 4));
  box(g, C.ink, 0, y, 62, 4);
  box(g, C.ink, 122, y, 50, 4);
  disc(g, C.h, 62, y + 2, 3.4);
  /* 先の車は渡り終え、後の車は遮断機の手前で止まる */
  car(g, 78 + part(k, -0.14, 0.34) * 72, y, C.d);
  car(g, 4 + part(k, -0.1, 0.32) * 20, y, C.h);
  for (const [x, s] of [
    [48, 1],
    [134, -1],
  ] as const) {
    line(g, C.ink, 2.4, [x, y], [x, y - 13]);
    spin(g, x, y - 11, -s * (1 - shut) * 1.35, () => {
      line(g, C.red, 2.6, [0, 0], [-s * -13, 0]);
      line(g, C.bg, 2.6, [s * 4, 0], [s * 6, 0]);
    });
    line(g, C.ink, 1.8, [x - s * 6, y], [x - s * 6, y - 30]);
    disc(g, C.ink, x - s * 6, y - 33, 5.4);
    disc(g, red ? C.red : C.dim, x - s * 6, y - 33, 3.6);
  }
}
function weigh(g: G, k: number): void {
  river(g, 88, 172, 82, 91);
  const a = part(k, 0.15, 0.9) * 0.62,
    x = 66,
    y = 54,
    at = (r: number): P2 => [x + Math.cos(a) * r, y - Math.sin(a) * r],
    [p, q] = [at(-30), at(52)];
  fill(g, C.dim, [x - 9, 82], [x + 9, 82], [x + 3, y], [x - 3, y]);
  spin(g, x, y, -a, () => {
    box(g, C.ink, -30, -2.5, 118, 5);
    box(g, C.h, -40, -10, 20, 20);
  });
  disc(g, C.h, x, y, 4.6, 1.8);
  /* 左右の重さが、軸のまわりでつり合う */
  arrow(g, C.h, [p[0], p[1] + 13], [p[0], p[1] + 29], 4);
  arrow(g, C.ink, [q[0], q[1] + 6], [q[0], q[1] + 20], 2.6);
  text(g, 'おもり', 30, 22);
  text(g, '橋', q[0] + 13, q[1] + 15);
}
/** 歯の付いた輪か扇。歯の先は半径 r、根は r - t */
function gear(g: G, col: string, r: number, t: number, n: number, a0: number, step: number, close: boolean): void {
  g.beginPath();
  if (!close) g.moveTo(0, 0);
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
function teeth(g: G, k: number): void {
  river(g, 108, 172, 86, 94);
  const a = part(k, 0.12, 0.92) * 1.1,
    x = 92,
    y = 66,
    R = 44,
    n = 9,
    r = 9,
    step = (r / R) * (TAU / n);
  spin(g, x, y, -a, () => {
    gear(g, C.d, R + 1.6, 3.4, 9, Math.PI - step / 2, step, false);
    disc(g, C.bg, -25, -14, 7);
    box(g, C.ink, -6, -2.5, 78, 5);
  });
  spin(g, x - R - r, y, a * (R / r), () => {
    gear(g, C.d, r + 1.6, 3.4, n, 0, TAU / n, true);
    disc(g, C.bg, 0, 0, 2.6);
  });
  disc(g, C.h, x, y, 4.8, 1.8);
  const m: P2 = [x - R - r, y];
  g.beginPath();
  g.arc(...m, 17, -2.6, -0.7);
  g.strokeStyle = C.d;
  g.lineWidth = 2;
  g.stroke();
  arrow(g, C.d, [m[0] + 10, m[1] - 14], [m[0] + 16, m[1] - 7], 2);
  text(g, '油圧', m[0] - 8, m[1] - 26);
}
function roll(g: G, k: number): void {
  river(g, 98, 172, 80, 90);
  const a = part(k, 0.12, 0.92) * 0.87,
    r = 27,
    x = 88 - r * a,
    y = 78 - r;
  line(g, C.ink, 3, [6, 79.5], [98, 79.5]);
  spin(g, x, y, -a, () => {
    line(g, C.ink, 2.4, [-26, -20], [2, -20], [76, r - 2]);
    line(g, C.ink, 2.4, [2, -20], [18, r - 4]);
    box(g, C.ink, 8, r - 5, 70, 5);
    box(g, C.h, -36, -26, 20, 18);
    g.beginPath();
    g.arc(0, 0, r - 1.8, 0.35, Math.PI * 0.95);
    g.strokeStyle = C.h;
    g.lineWidth = 3.6;
    g.stroke();
    for (const t of [0.5, 1.05, 1.6, 2.15, 2.7])
      line(g, C.h, 1.8, [0, 0], [Math.cos(t) * (r - 2), Math.sin(t) * (r - 2)]);
    disc(g, C.h, 0, 0, 3.6);
  });
  arrow(g, C.dim, [88, 97], [88 - r * a - 6, 97], 2.6);
}
function lift(g: G, k: number): void {
  river(g, 54, 118);
  const o = part(k, 0.12, 0.62),
    y = 72 - 42 * o,
    w = 34 + 34 * o;
  ship(g, 86, near(k, 0.45, 1), 40);
  box(g, C.ink, 0, 70, 38, 4);
  box(g, C.ink, 134, 70, 38, 4);
  for (const s of [-1, 1]) {
    const x = 86 + s * 42;
    line(g, C.dim, 2, [x - 6, 84], [x - 6, 16]);
    line(g, C.dim, 2, [x + 6, 84], [x + 6, 16]);
    for (let i = 0; i < 4; i++) line(g, C.dim, 1.2, [x - 6, 16 + i * 17], [x + 6, 33 + i * 17]);
    line(g, C.ink, 1.4, [x - s * 7, 12], [x - s * 7, y]);
    line(g, C.ink, 1.4, [x + s * 7, 12], [x + s * 7, w]);
    spin(g, x, 12, s * o * 6, () => {
      disc(g, C.h, 0, 0, 7.4);
      line(g, C.bg, 1.4, [-5, 0], [5, 0]);
      line(g, C.bg, 1.4, [0, -5], [0, 5]);
    });
    box(g, C.h, x + s * 7 - 5, w, 10, 13);
  }
  box(g, C.ink, 50, y - 2, 72, 4);
  line(g, C.ink, 1.4, [51, y - 9], [121, y - 9]);
  for (let i = 0; i <= 7; i++) line(g, C.ink, 1.2, [51 + i * 10, y - 2], [51 + i * 10, y - 9]);
}
function swing(g: G, k: number): void {
  box(g, C.sea, 0, 0, W, H);
  box(g, C.land, 0, 0, 34, H);
  box(g, C.land, 138, 0, 34, H);
  box(g, C.land, 75, 0, 22, H);
  const a = (part(k, 0.12, 0.7) * Math.PI) / 2,
    L = 51.5;
  for (const x of [0, 138]) {
    box(g, C.ink, x, 44, 34, 16);
    box(g, C.sea, x, 47, 34, 10);
  }
  /* 船は、橋が回り終えてから通る */
  const y = 118 - part(k, 0.66, 1) * 78;
  fill(g, C.ink, [48, y + 18], [48, y], [54.5, y - 12], [61, y], [61, y + 18]);
  box(g, C.bg, 51, y + 6, 7, 8);
  spin(g, 86, 52, a, () => {
    box(g, C.ink, -L, -8, L * 2, 16);
    box(g, C.sea, -L, -5, L * 2, 10);
  });
  g.beginPath();
  g.arc(86, 52, 15.5, 0, TAU);
  g.strokeStyle = C.d;
  g.lineWidth = 2;
  g.stroke();
  for (let i = 0; i < 16; i++) {
    const t = a / 2 + (i * TAU) / 16;
    disc(g, C.h, 86 + Math.cos(t) * 11.4, 52 + Math.sin(t) * 11.4, 2);
  }
  disc(g, C.h, 86, 52, 4, 1.6);
}
function slide(g: G, k: number): void {
  river(g, 40, 132, 78, 86);
  const o = part(k, 0.12, 0.62) * 35;
  ship(g, 86, near(k, 0.45, 1), 54);
  for (const s of [-1, 1]) {
    const x = (v: number): number => 86 + s * v;
    /* 固定の桁（奥と手前の 2 本の間に、動く桁が入る） */
    fill(g, C.dim, [x(38), 66], [x(86), 66], [x(86), 74], [x(46), 74]);
    fill(g, C.land, [x(40), 88], [x(50), 88], [x(48), 74], [x(42), 74]);
    line(g, C.ink, 1.2, [x(38), 66], [x(86), 66]);
    fill(g, C.ink, [x(0.6 + o), 55], [x(72 + o), 55], [x(72 + o), 62], [x(40 + o), 62], [x(0.6 + o), 58]);
    disc(g, C.h, x(42), 67.4, 5.4, 2);
    disc(g, C.h, x(66 + o), 64, 2.6);
    arrow(g, C.d, [x(48), 46], [x(48 + 8 + o * 0.6), 46], 2.8);
  }
}

const FIGS: readonly HowFig[] = [low, clear, weigh, teeth, roll, lift, swing, slide].map((draw) => ({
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
        dim: v('--mvb-dim'),
        land: v('--mvb-land'),
        sea: v('--mvb-sea'),
        d: v('--mvb-d'),
        h: v('--mvb-h'),
        bg: v('--screen'),
        red: v('--mvb-red'),
      });
    },
  });
}
