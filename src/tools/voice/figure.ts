/**
 * 口の図: 影絵の横顔。体の内側を生々しく見せないため、肉・骨・筋は描かず、音の通り道と動く部分だけを単純な形で描く。
 * 長さは cm で y は上。音の通り道は透けたままにし、下の層（air-gl.ts）の色を見せる
 */
import { HOT, tint } from './air-gl';
import { facePath, type Head, type P, tonguePath, tractPath, type View, wayPath } from './head';
import { N } from './tract';

export interface Scene {
  h: Head;
  v: View;
  /** 鼻への道の開き（0〜1）と、そこの空気の揺れの強さ */
  nose: number;
  np: number;
  /** 声帯のすき間（0〜1） */
  gap: number;
  dark: boolean;
  /** 図の中の名前の大きさ [px] */
  px: number;
  /** 声帯の様子（（ふるえる）・（開く））。声が出ていなければ空 */
  say: string;
}
interface Pal {
  body: string;
  edge: string;
  /** 動く部分（舌・軟口蓋） */
  move: string;
  moveEdge: string;
  fold: string;
  /** 音の通り道の地の色 */
  hole: [number, number, number];
  tooth: string;
  ink: string;
}
const LIGHT: Pal = {
    body: '#bccad4',
    edge: '#7f929f',
    move: '#8199a8',
    moveEdge: '#5d7584',
    fold: '#24313a',
    hole: [0.97, 0.97, 0.96],
    tooth: '#fff',
    ink: '#1b262d',
  },
  DARK: Pal = {
    body: '#3b4a55',
    edge: '#6c808d',
    move: '#63798a',
    moveEdge: '#93a8b6',
    fold: '#f0f3f4',
    hole: [0.11, 0.13, 0.15],
    tooth: '#e9eef0',
    ink: '#f0f3f4',
  };
export const palOf = (dark: boolean): Pal => (dark ? DARK : LIGHT);
/** 図に入れる範囲 [cm] */
export const BOX = { left: -4, right: 12.4, bottom: -10.8, top: 8.2 };
/** 鼻の穴の位置と、音の出る向き（向きは画面の座標で、y は下） */
export const NOSTRIL: P = [8.85, 1.95];
export const NOSE_DIR = [0.5, 0.86] as const;
const WIDE = 0.78;

const rgb = (c: readonly number[]): string => `rgb(${c.map((v) => Math.round(255 * v)).join(' ')})`;
/** 揺れの強さを混ぜた、通り道の色 */
const airColor = (hole: Pal['hole'], p: number): string => {
  const k = tint(p);
  return rgb(hole.map((v, i) => v + (HOT[i] - v) * k));
};
/** 図の全体から path を抜いた範囲だけに描く */
function outOf(g: CanvasRenderingContext2D, ...path: Path2D[]): void {
  for (const p of path) {
    const o = new Path2D();
    o.rect(-40, -40, 80, 80);
    o.addPath(p);
    g.clip(o, 'evenodd');
  }
}

export function drawFig(g: CanvasRenderingContext2D, s: Scene): void {
  const C = palOf(s.dark),
    { h, v } = s,
    /* 線の太さ [cm] */
    line = 1.6 / v.k,
    hole = tractPath(h, new Path2D()),
    face = facePath(h, new Path2D()),
    body = new Path2D(),
    x0 = h.out[0][0],
    x1 = h.inn[0][0],
    y0 = h.out[0][1];
  g.save();
  g.translate(v.x, v.y);
  g.scale(v.k, -v.k);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  body.addPath(face);
  body.addPath(hole);
  g.fillStyle = C.body;
  g.fill(body, 'evenodd');

  g.save();
  g.clip(face);
  /* 気管: 通り道をそのまま下へ */
  g.fillStyle = rgb(C.hole);
  g.beginPath();
  for (const [x, y] of [
    [x0 - 0.1, y0 + 0.02],
    [x1 + 0.1, y0 + 0.02],
    [x1 + 0.35, y0 - 1.2],
    [x1 + 0.35, -20],
    [x0 - 0.35, -20],
    [x0 - 0.35, y0 - 1.2],
  ])
    g.lineTo(x, y);
  g.closePath();
  g.fill();
  /* 鼻への通り道 */
  outOf(g, hole);
  const way = wayPath(new Path2D());
  g.strokeStyle = C.edge;
  g.lineWidth = WIDE + 2 * line;
  g.stroke(way);
  g.strokeStyle = airColor(C.hole, s.np * 1.4 * s.nose);
  g.lineWidth = WIDE;
  g.stroke(way);
  /* 軟口蓋。上がって鼻への道をふさぎ、下がって開く */
  const e = s.nose,
    flap = new Path2D();
  flap.moveTo(2.3, 2.25);
  flap.quadraticCurveTo(1.45, 1.95, 0.42 + 0.62 * e, 0.72 - 0.62 * e);
  g.strokeStyle = C.moveEdge;
  g.lineWidth = 0.62 + 2 * line;
  g.stroke(flap);
  g.strokeStyle = C.move;
  g.lineWidth = 0.62;
  g.stroke(flap);
  g.restore();

  g.save();
  g.clip(face);
  const tg = tonguePath(h, new Path2D());
  g.fillStyle = C.move;
  g.fill(tg);
  g.strokeStyle = C.moveEdge;
  g.lineWidth = line;
  g.stroke(tg);
  g.restore();

  /* 上と下の前歯 */
  g.fillStyle = C.tooth;
  g.strokeStyle = C.edge;
  g.lineWidth = line * 0.8;
  const a = h.out[39],
    b = h.inn[40];
  for (const [x, y] of [
    [a[0] - 0.12, a[1] - 0.35],
    [b[0] - 0.42, b[1] - 0.62],
  ]) {
    g.beginPath();
    g.roundRect(x, y, 0.36, 0.98, 0.16);
    g.fill();
    g.stroke();
  }

  /* 通り道と顔の線 */
  g.strokeStyle = C.edge;
  g.save();
  g.clip(body, 'evenodd');
  g.lineWidth = 2 * line;
  g.stroke(hole);
  g.restore();
  g.save();
  /* 口の開きには線を引かない */
  const u = h.out[N],
    l = h.inn[N],
    gap = new Path2D();
  gap.rect(Math.min(u[0], l[0]) - 0.3, l[1] + line, 0.6 + Math.abs(u[0] - l[0]), Math.max(0, u[1] - l[1] - 2 * line));
  outOf(g, gap, hole);
  g.lineWidth = line;
  g.stroke(face);
  g.restore();

  /* 声帯: 向かい合う 2 枚の板。すき間が開いたり閉じたりする */
  const mx = (x0 + x1) / 2,
    r = Math.abs(x1 - x0) / 2,
    w = Math.max(0.12, r + 0.12 - s.gap * r * 0.85);
  g.fillStyle = C.fold;
  for (const x of [mx + r + 0.12 - w, mx - r - 0.12]) {
    g.beginPath();
    g.roundRect(x, y0 - 0.3, w, 0.4, 0.12);
    g.fill();
  }
  g.restore();
  names(g, s, C, [x1, y0 - 0.1]);
}
/** 部分の名前と引き出し線。fold は声帯の右端 */
function names(g: CanvasRenderingContext2D, { h, v, px, say }: Scene, C: Pal, fold: P): void {
  const at = (p: P): [number, number] => [v.x + p[0] * v.k, v.y - p[1] * v.k],
    put = (t: string, p: P, al: CanvasTextAlign = 'center'): void => {
      g.textAlign = al;
      g.fillText(t, ...at(p));
    },
    lead = (a: P, b: P): void => {
      g.beginPath();
      g.moveTo(...at(a));
      g.lineTo(...at(b));
      g.stroke();
    };
  g.save();
  g.font = `600 ${px}px system-ui, sans-serif`;
  g.fillStyle = g.strokeStyle = C.ink;
  g.lineWidth = Math.max(1, px / 13);
  g.textBaseline = 'middle';
  lead([fold[0] + 0.25, fold[1]], [3.75, fold[1]]);
  put(`声帯${say}`, [3.95, fold[1]], 'left');
  put('舌', [4.1, -1.7 - h.jaw * 0.4]);
  put('鼻', [4.2, 6.15]);
  lead([-0.75, 1.6], [1.35, 1.6]);
  put('軟口蓋', [-1, 1.6], 'right');
  g.restore();
}
