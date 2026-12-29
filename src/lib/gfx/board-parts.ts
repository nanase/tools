/**
 * 電子部品の絵（canvas）で、I2C・SPI・UART のページが共有する部品: 色・面と線の塗り・穴・水晶振動子・奥行きの見え方。
 * 部品の色はテーマで変えない。輪郭線を引かず、面ごとに明るさを変えて塗る。tone は、機器の状態に合わせて色を沈める関数
 */
import { mix } from './color';

export type G = CanvasRenderingContext2D;
export type Pt = readonly [number, number];

/** 暗い部品の上の色（ダークのテーマの色と同じ） */
export const ON = {
  ch1: '#f2c230',
  ch2: '#52c4dd',
  m: '#ff9a52',
  s: '#5fd08a',
  m2: '#b48cf0',
  warn: '#ff6f8c',
  ink: '#eef1ee',
} as const;

/** はんだの付いた穴と端子 */
export const PAD = '#c9ced2';
/** IC の面と、中のスイッチの金属。しくみの図（SVG）も同じ色で描く */
export const CHIP = {
  top: '#434a50',
  front: '#15181a',
  well: '#101315',
  lip: '#2a2f34',
  pin: '#dfe4e7',
  /** 抵抗の両端の金属の側面と、抵抗の上の面 */
  edge: '#8b949a',
  resistor: '#30363b',
} as const;
export function poly(g: G, ps: readonly Pt[], fill: string | CanvasGradient): void {
  g.beginPath();
  ps.forEach((p, i) => {
    if (i) g.lineTo(p[0], p[1]);
    else g.moveTo(p[0], p[1]);
  });
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}
/** 1 本の線 */
export function seg(
  g: G,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: string | CanvasGradient,
  w: number,
): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.strokeStyle = col;
  g.lineWidth = w;
  g.stroke();
}
export function disc(g: G, x: number, y: number, r: number, fill: string, ry = r): void {
  g.beginPath();
  g.ellipse(x, y, r, ry, 0, 0, 2 * Math.PI);
  g.fillStyle = fill;
  g.fill();
}
export function round(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number | number[],
  fill: string | CanvasGradient,
): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}
/** 幅 room に入らなければ横に縮めて書く（左端 x・上下の中央 y） */
export function fitText(g: G, t: string, x: number, y: number, room: number): void {
  const w = g.measureText(t).width;
  g.save();
  g.translate(x, y);
  if (w > room) g.scale(room / w, 1);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(t, 0, 0);
  g.restore();
}

/** 取り付けの穴。中に机の色が見える */
export function hole(g: G, x: number, y: number, under: string, tone: (c: string) => string): void {
  disc(g, x, y, 7.2, tone('#c9b272'), 6.2);
  disc(g, x, y, 5.4, mix(under, '#1a0e04', 0.55), 4.6);
}
/** 立てた水晶振動子（足元の中央が x, y） */
export function crystal(g: G, x: number, y: number, tone: (c: string) => string): void {
  round(g, x - 9, y - 5, 26, 13, 6, 'rgb(0 0 0 / .32)');
  round(g, x - 12, y - 15, 24, 20, 6, tone('#929ba1'));
  round(g, x - 12, y - 15, 24, 15, 6, tone('#c4cbd0'));
  round(g, x - 9.5, y - 13, 19, 10, 4.5, tone('#dfe4e7'));
}

/** 面の座標 u・v から画面の x へ */
export type View = (u: number, v: number) => number;
/** 奥の縁（v = back）で、幅を far の割合だけ狭める */
export const viewOf =
  (w: number, back: number, front: number, far = 0.06): View =>
  (u, v) =>
    w / 2 + (u - w / 2) * (1 - (far * (front - v)) / (front - back));
