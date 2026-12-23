/**
 * 机の上に基板を並べた場面の部品（canvas）: 机・基板・IC の外形・ケーブル・電源の端子・電圧の札。通信の中身には触れない。
 * 正面の少し上から見て、奥へ行くほど狭くする。基板の面の座標は u（左右）と v（奥行き。画面の y と同じ）
 */
import { mix } from '@lib/gfx/color';
import { CHIP, type G, type Pt, poly, round, seg } from './parts';

/** 木目の机。大きさとテーマが変わったときだけ描き直す */
let wood: { cv: HTMLCanvasElement; key: string } | null = null;
export const deskColor = (dark: boolean): string => (dark ? '#4e3b29' : '#a58560');
export function desk(g: G, w: number, h: number, dark: boolean): void {
  const key = `${w},${h},${dark}`;
  if (wood?.key !== key) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(w * 2);
    cv.height = Math.round(h * 2);
    const c = cv.getContext('2d');
    if (!c) return;
    c.scale(2, 2);
    const base = deskColor(dark);
    c.fillStyle = base;
    c.fillRect(0, 0, w, h);
    let s = 7;
    const rnd = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    for (let k = 0; k < 4; k++) {
      const y0 = k * 74 - 20;
      c.fillStyle = mix(base, rnd() > 0.5 ? '#ffffff' : '#000000', 0.035);
      c.fillRect(0, y0, w, 74);
      for (let i = 0; i < 6; i++) {
        const y = y0 + 6 + rnd() * 62,
          a = rnd() * 5 - 2.5;
        c.strokeStyle = mix(base, '#2a1808', 0.07 + 0.1 * rnd());
        c.lineWidth = 0.6 + rnd();
        c.beginPath();
        c.moveTo(-10, y);
        c.bezierCurveTo(w * 0.3, y + a, w * 0.6, y - a, w + 10, y + a * 0.5);
        c.stroke();
      }
      c.fillStyle = mix(base, '#1a0e04', 0.35);
      c.fillRect(0, y0 + 73, w, 1.2);
    }
    wood = { cv, key };
  }
  g.drawImage(wood.cv, 0, 0, w, h);
}

/** ケーブルの電源とグランドの線 */
export const WIRE = { vdd: '#c8444a', gnd: '#23272b' } as const;

/** 電圧の札。右端 x から左へ並べる。幅 room に入らなければ文字を縮める。左の縁の色は、今の線の色 */
export function tags(
  g: G,
  x: number,
  y: number,
  room: number,
  px: number,
  family: string,
  ts: readonly { text: string; ink: string; wire: string }[],
): void {
  const font = (p: number) => {
      g.font = `700 ${p}px ${family}`;
    },
    /* 札の余白と、札どうしの間 */
    pads = 17 * ts.length + 6 * (ts.length - 1);
  font(px);
  const sum = ts.reduce((a, t) => a + g.measureText(t.text).width, 0);
  if (sum + pads > room) font((px * (room - pads)) / sum);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  for (const { text, ink, wire } of [...ts].reverse()) {
    const tw = g.measureText(text).width + 17;
    x -= tw;
    round(g, x + 1.5, y + 2, tw, 18, 2, 'rgb(20 10 2 / .35)');
    round(g, x, y, tw, 18, 2, '#e8e2d2');
    round(g, x, y, 6, 18, [2, 0, 0, 2], wire);
    g.fillStyle = ink;
    g.fillText(text, x + 11, y + 9.5);
    x -= 6;
  }
}

/** 面の座標 u・v から画面の x へ */
export type View = (u: number, v: number) => number;
/** 奥の縁（v = back）で、幅を far の割合だけ狭める */
export const viewOf =
  (w: number, back: number, front: number, far = 0.06): View =>
  (u, v) =>
    w / 2 + (u - w / 2) * (1 - (far * (front - v)) / (front - back));

/** 基板の角の形: 直角・丸・丸いえぐり・斜めの切り落とし */
export type Shape = 'square' | 'round' | 'notch' | 'cut';
export interface Slab {
  x: number;
  w: number;
  /** 奥と手前の縁 */
  back: number;
  front: number;
  shape: Shape;
  /** 面の色 */
  mask: string;
}
/** 基板の輪郭（左奥から時計回り） */
function outline({ x, w, back, front, shape }: Slab, r: number): Pt[] {
  const out: Pt[] = [],
    corners = [
      [x, back, 1, 1, Math.PI],
      [x + w, back, -1, 1, 1.5 * Math.PI],
      [x + w, front, -1, -1, 0],
      [x, front, 1, -1, 0.5 * Math.PI],
    ] as const;
  for (const [cx, cy, sx, sy, a0] of corners) {
    if (shape === 'cut') {
      const a: Pt = [cx, cy + sy * r],
        b: Pt = [cx + sx * r, cy];
      out.push(...(sx === sy ? [a, b] : [b, a]));
      continue;
    }
    for (let i = 0; i <= 8; i++) {
      const t = a0 + (Math.PI / 2) * (i / 8);
      if (shape === 'notch') {
        /* 角を丸くえぐる。中心は角の上 */
        const q = a0 - (Math.PI / 2) * (1 + i / 8);
        out.push([cx + r * Math.cos(q), cy + r * Math.sin(q)]);
      } else out.push([cx + sx * r + r * Math.cos(t), cy + sy * r + r * Math.sin(t)]);
    }
  }
  return out;
}

/** 基板の影・厚み・面を描き、面の輪郭を返す */
export function slab(g: G, X: View, s: Slab, narrow: boolean, tone: (c: string) => string): Pt[] {
  const r = narrow
      ? { square: 2, round: 7, notch: 4, cut: 5 }[s.shape]
      : { square: 3, round: 13, notch: 7, cut: 10 }[s.shape],
    pts = outline(s, r).map(([u, v]): Pt => [X(u, v), v]),
    shift = (dx: number, dy: number) => pts.map(([u, v]): Pt => [u + dx, v + dy]),
    edge = tone(mix(s.mask, '#d9c78e', 0.55)),
    thick = 5;
  poly(g, shift(6, 13), 'rgb(20 10 2 / .36)');
  for (let i = thick; i > 0; i--) poly(g, shift(0, i), i > 1 ? edge : mix(edge, '#000000', 0.12));
  poly(g, pts, tone(s.mask));
  /* 奥から手前へ、わずかに明るく */
  const sheen = g.createLinearGradient(0, s.back, 0, s.front);
  sheen.addColorStop(0, 'rgb(0 0 0 / .14)');
  sheen.addColorStop(0.6, 'rgb(255 255 255 / .05)');
  poly(g, pts, sheen);
  return pts;
}
/** 基板の輪郭をなぞる線。破線にもできる */
export function outlineStroke(g: G, pts: readonly Pt[], col: string, w: number, dash: number[] = []): void {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.setLineDash(dash);
  g.beginPath();
  pts.forEach(([u, v], i) => {
    if (i) g.lineTo(u, v);
    else g.moveTo(u, v);
  });
  g.closePath();
  g.stroke();
  g.setLineDash([]);
}

export interface ChipBox {
  x: number;
  w: number;
  back: number;
  front: number;
  /** 影を落としてよい右の端（基板の右の縁） */
  right: number;
}
/** IC の高さ */
const RISE = 8;
/** 上の面に窓のある IC。窓の位置（画面の座標）を返し、中身は呼ぶ側が描く */
export function chip(
  g: G,
  X: View,
  { x, w, back, front, right }: ChipBox,
  tone: (c: string) => string,
): { x: number; y: number; w: number; h: number } {
  const z = x + w,
    zr = Math.min(z + 7, right),
    q = (u: number, v: number, up: number): Pt => [X(u, v), v - up];
  poly(g, [q(x + 5, back, -2), q(zr, back, -2), q(zr, front, -5), q(x + 5, front, -5)], 'rgb(0 0 0 / .38)');
  poly(g, [q(x, front, RISE), q(z, front, RISE), q(z, front, 0), q(x, front, 0)], tone(CHIP.front));
  poly(g, [q(x, back, RISE - 4), q(z, back, RISE - 4), q(z, front, RISE), q(x, front, RISE)], tone(CHIP.top));
  const mid = (back + front) / 2,
    l = X(x, mid) + 4,
    y = back + 1,
    ww = X(z, mid) - 4 - l,
    h = front - RISE - y - 5;
  round(g, l, y, ww, h, 2.5, tone(CHIP.well));
  g.fillStyle = tone(CHIP.lip);
  g.fillRect(l, y, ww, 2.5);
  return { x: l, y, w: ww, h };
}

export interface Lead {
  /** 奥行きの位置 */
  v: number;
  col: string;
  /** 太さ */
  w: number;
}
/** 隣り合う基板の縁（面の座標 a と z）をつなぐケーブルと、両端の端子。線の数と間隔は leads で決まる */
export function ribbon(g: G, X: View, a: number, z: number, leads: readonly Lead[], narrow: boolean): void {
  const cw = narrow ? 5 : 12,
    up = narrow ? 3 : 5,
    v0 = Math.min(...leads.map((l) => l.v)),
    v1 = Math.max(...leads.map((l) => l.v)),
    l = X(a, (v0 + v1) / 2),
    r = X(z, (v0 + v1) / 2),
    sag = narrow ? 0 : 3;
  g.lineCap = 'butt';
  const path = (y: number, d: number, col: string, w: number) => {
    g.beginPath();
    g.moveTo(l - 1, y);
    g.bezierCurveTo(l + (r - l) * 0.3, y + d, l + (r - l) * 0.7, y + d, r + 1, y);
    g.strokeStyle = col;
    g.lineWidth = w;
    g.stroke();
  };
  for (const k of leads) path(k.v + 10, 3, 'rgb(20 10 2 / .26)', k.w);
  for (const k of leads) {
    path(k.v - up, sag, k.col, k.w);
    path(k.v - up - k.w * 0.22, sag, 'rgb(255 255 255 / .26)', k.w * 0.2);
  }
  for (const x of [l - cw - 1, r + 1]) {
    const t = v0 - 7 - up,
      d = v1 - v0 + 13;
    round(g, x + 2, t + up + 4, cw + 1, d, 1.5, 'rgb(0 0 0 / .35)');
    round(g, x, t + d - 2, cw, up + 2, [0, 0, 1.5, 1.5], '#aaa799');
    round(g, x, t, cw, d, 1.5, '#e9e6da');
    if (narrow) continue;
    g.fillStyle = '#c7c4b6';
    for (const k of leads) g.fillRect(x + 3, k.v - up - 3.4, cw - 6, 6);
  }
}

/** 奥の縁の電源の端子と、机の奥から来る赤と黒の線。xv が電源、xg がグランド、y が基板の奥の縁 */
export function supply(g: G, xv: number, xg: number, y: number): void {
  const l = Math.min(xv, xg) - 5.5,
    w = Math.abs(xv - xg) + 11;
  g.lineCap = 'butt';
  seg(g, (xv + xg) / 2 + 4, 0, (xv + xg) / 2 + 4, y - 6, 'rgb(20 10 2 / .3)', w - 4);
  for (const [x, c] of [
    [xv, WIRE.vdd],
    [xg, WIRE.gnd],
  ] as const) {
    seg(g, x, 0, x, y - 6, c, 4.4);
    seg(g, x - 1, 0, x - 1, y - 6, 'rgb(255 255 255 / .28)', 1);
  }
  round(g, l + 2, y - 2, w, 12, 1.5, 'rgb(0 0 0 / .35)');
  round(g, l, y - 4, w, 11, 1.5, '#aaa799');
  round(g, l, y - 8, w, 11, 1.5, '#e9e6da');
}
