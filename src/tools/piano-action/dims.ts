/** 整調の値の寸法線。縦の線は選んでいる鍵の中心の面に置き、静止の姿勢と弦の高さだけで決める */
import type { P3 } from '@lib/gfx/solid';
import type { Area } from '@lib/ui/figure-notes';
import type { Camera } from './camera';
import { gp, pose, type Rig } from './model';
import { REGS, type RegKey } from './params';

/** 図の座標 [mm] での寸法線。lo・hi は縦の線の両端の y、side は両端の水平の線の x の範囲 */
export interface Dim {
  x: number;
  lo: number;
  hi: number;
  side: readonly [number, number];
  /** 0 mm の線を 1 本で描く */
  flat: boolean;
}
/** 鍵の前の上面の点（鍵の座標 [m]） */
const KEY_TOP = [0.2278, 0.0261] as const;
/** 整調の行 k の値 v [mm] の寸法線。ばねにはない */
export function dimOf(k: RegKey, v: number, rig: Rig, q0: ArrayLike<number>): Dim | null {
  if (k === 'spring') return null;
  if (k === 'dip') {
    const y = gp(pose(q0), 'key', KEY_TOP)[1] * 1000;
    return { x: 247, lo: y - v, hi: y, side: [226, 250], flat: false };
  }
  const y = rig.str * 1000;
  return { x: -204, lo: Math.min(y, y - v), hi: Math.max(y, y - v), side: [-226, -200], flat: v === 0 };
}
/** 「打弦距離 48.0 mm」 */
export const dimText = (k: RegKey, v: number): string =>
  `${REGS.find((d) => d.k === k)?.nm} ${v.toFixed(1).replace('-', '−')} mm`;
/** 寸法線を出せる視点か。近くで、分解せず、横から見ているとき */
export function dimShown(c: Camera): boolean {
  const { az, el } = c.now;
  return (
    (c.one || c.cut) && c.mm >= 0.4 && c.boom < 0.05 && el >= -20 && el <= 45 && Math.cos((az * Math.PI) / 180) > 0.2
  );
}

type Pt = readonly [number, number];
/** 矢じりの長さと幅の半分・内側に置ける縦の線の長さ・外から挟むときの線の長さ [px] */
const HEAD = 8,
  HALF = 3.5,
  INSIDE = 22,
  OUT = 16,
  /** 文字を図の端から離す長さ [px] */
  EDGE = 8;
const COLOR = '#ffc74d',
  /** 「解説」のボタンに隠れない左の端 [px] */
  LEFT = 100;
/** 画面の上の寸法線。文字の四角は [左, 上, 右, 下] */
export interface DimBox {
  lines: readonly (readonly [Pt, Pt, number])[];
  heads: readonly (readonly [Pt, Pt, Pt])[];
  text: string;
  box: readonly [number, number, number, number];
}
/** 矢じり。先が p、向き d（長さ 1） */
const head = (p: Pt, d: Pt): [Pt, Pt, Pt] => {
  const bx = p[0] - d[0] * HEAD,
    by = p[1] - d[1] * HEAD;
  return [p, [bx - d[1] * HALF, by + d[0] * HALF], [bx + d[1] * HALF, by - d[0] * HALF]];
};
/**
 * 寸法線を画面の位置にする。xy は図の点を画面へ移す関数、z は鍵の中心、tw は文字の幅。
 * 端が図の外か解説の文の裏に出るときは null
 */
export function placeDim(
  d: Dim,
  k: RegKey,
  text: string,
  z: number,
  xy: (p: P3) => Pt,
  area: Area,
  w: number,
  tw: number,
): DimBox | null {
  let dx = 0;
  const left = Math.min(xy([d.x, d.lo, z])[0], xy([d.x, d.hi, z])[0]);
  if (left < area.x + LEFT) {
    /* 奏者の側へずらす */
    const per = xy([d.x + 1, d.hi, z])[0] - xy([d.x, d.hi, z])[0];
    if (per > 0.01) dx = (area.x + LEFT - left) / per;
  }
  const a = xy([d.x + dx, d.lo, z]),
    b = xy([d.x + dx, d.hi, z]),
    inside = (p: Pt) => p[0] >= area.x && p[0] <= area.x + area.w && p[1] >= area.y && p[1] <= area.y + area.h;
  if (!inside(a) || !inside(b)) return null;
  const len = Math.hypot(a[0] - b[0], a[1] - b[1]),
    /* 下の端から上の端への向き。長さ 0 でも決まるように、10 mm 上の点で測る */
    c = xy([d.x + dx, d.hi + 10, z]),
    cl = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1,
    up: Pt = [(c[0] - b[0]) / cl, (c[1] - b[1]) / cl],
    dn: Pt = [-up[0], -up[1]],
    off = (p: Pt, v: Pt, l: number): Pt => [p[0] + v[0] * l, p[1] + v[1] * l],
    across = (y: number): [Pt, Pt, number] => [xy([d.side[0], y, z]), xy([d.side[1] + dx, y, z]), 1];
  const lines: [Pt, Pt, number][] = d.flat ? [across(d.hi)] : [across(d.lo), across(d.hi)],
    heads: [Pt, Pt, Pt][] = [];
  if (len >= INSIDE) {
    lines.push([a, b, 1.5]);
    heads.push(head(b, up), head(a, dn));
  } else {
    lines.push([off(b, up, OUT), b, 1.5], [off(a, dn, OUT), a, 1.5]);
    heads.push(head(b, dn), head(a, up));
  }
  return { lines, heads, text, box: textBox(k, a, b, len >= INSIDE, xy([d.side[1] + dx, d.hi, z])[0], area, w, tw) };
}
/** 文字の四角。弦の側は線の右、鍵の深さは線の上に右端をそろえて置く。図の端に近ければ線の反対側へ移す */
function textBox(
  k: RegKey,
  a: Pt,
  b: Pt,
  inner: boolean,
  right: number,
  area: Area,
  w: number,
  tw: number,
): [number, number, number, number] {
  const H = 20,
    W = tw + 10;
  let x: number, y: number;
  if (k === 'dip') {
    const out = inner ? 0 : OUT;
    x = Math.min(right, w - EDGE) - W;
    y = b[1] - out - 16 - H / 2;
    if (y < EDGE) y = a[1] + out + 16 - H / 2;
  } else {
    x = Math.max(a[0], b[0]) + 6;
    y = (a[1] + b[1]) / 2 - H / 2;
    if (x + W > w - EDGE) x = Math.min(a[0], b[0]) - 6 - W;
  }
  x = Math.max(x, area.x + EDGE);
  return [x, y, x + W, y + H];
}
/** 寸法線の文字の字体 */
export const dimFont = (family: string): string => `700 13px ${family}`;
export function paintDim(g: CanvasRenderingContext2D, d: DimBox, font: string): void {
  g.strokeStyle = g.fillStyle = COLOR;
  g.lineCap = 'butt';
  for (const [p, q, w] of d.lines) {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...p);
    g.lineTo(...q);
    g.stroke();
  }
  for (const [p, q, r] of d.heads) {
    g.beginPath();
    g.moveTo(...p);
    g.lineTo(...q);
    g.lineTo(...r);
    g.closePath();
    g.fill();
  }
  const [x0, y0, x1, y1] = d.box;
  g.fillStyle = 'rgb(13 17 22/.85)';
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, 4);
  g.fill();
  g.fillStyle = COLOR;
  g.font = font;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(d.text, x0 + 5, (y0 + y1) / 2 + 0.5);
}
