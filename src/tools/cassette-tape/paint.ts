/** 図の色と文字、元の音とテープの音を重ねるグラフ */
import { dbToAmp } from '@lib/num/db';
import { AHEAD, LAP } from './flaws';
import { FS, SPEED } from './head';
import { type Frame, pick, sway } from './look';

type G = CanvasRenderingContext2D;
/** 図は配色の設定に関わらず暗いので、色はここで決める */
export const INK = '#e6e8e4',
  DIM = '#aab3b8';
const ORIG = '#8fa3ad';
export const ORIG_TEXT = '#b9c5cb',
  TAPE = '#f2c230';
type Rgb = readonly [number, number, number];
const RUST: Rgb = [104, 68, 48],
  RIGHT: Rgb = [255, 92, 52],
  LEFT: Rgb = [52, 150, 255];

/** 磁気の向きと強さの色。右向きは赤、左向きは青、弱い所はテープの茶色 */
export function hue(m: number, light = 1): string {
  const k = Math.min(1, Math.abs(m)) ** 0.62,
    c = m > 0 ? RIGHT : LEFT,
    q = (i: number): number => Math.round((RUST[i] + (c[i] - RUST[i]) * k) * light);
  return `rgb(${q(0)},${q(1)},${q(2)})`;
}
export function text(
  g: G,
  s: string,
  x: number,
  y: number,
  o: { size?: number; color?: string; align?: CanvasTextAlign } = {},
): void {
  g.font = `600 ${o.size ?? 13}px -apple-system,"Hiragino Sans","Noto Sans JP",sans-serif`;
  g.textAlign = o.align ?? 'left';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(8,10,12,.85)';
  g.strokeText(s, x, y);
  g.fillStyle = o.color ?? INK;
  g.fillText(s, x, y);
}

/** テープの 1 µm が何 px か */
export const pxPerUm = (f: Frame, w: number): number => w / ((f.span / FS) * SPEED * 1000);
/** 右の端を x にした、長さの目盛り。切りのよい長さを選ぶ */
export function ruler(g: G, per: number, x: number, y: number): void {
  const um = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find((u) => u * per > 36) ?? 2000,
    w = um * per;
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.beginPath();
  for (const q of [x - w, x]) {
    g.moveTo(q, y - 4);
    g.lineTo(q, y + 4);
  }
  g.moveTo(x - w, y);
  g.lineTo(x, y);
  g.stroke();
  text(g, um >= 100 ? `${um / 1000} mm` : `${um} µm`, x - w - 8, y, { size: 12, align: 'right' });
}
/** 幅 w の図の、x の位置にあるサンプル。テープは左から右へ動くので、右ほど先に読んだ部分 */
export const sampleAt = (f: Frame, x: number, w: number): number => f.at - (x / w - 0.5) * f.span;

/** 線の高さの上限（グラフの半分の高さに対する割合） */
const OVER = 1.25;
/** at(x)（−1〜1）を、y0 を中心に高さ a で結ぶ */
function trace(g: G, w: number, y0: number, a: number, at: (x: number) => number): void {
  g.beginPath();
  for (let x = 0; x <= w; x += 1.5) g.lineTo(x, y0 - a * Math.max(-OVER, Math.min(OVER, at(x))));
}
function pen(g: G, color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.stroke();
}
function level(g: G, w: number, y: number, color: string, width: number): void {
  g.beginPath();
  g.moveTo(0, y);
  g.lineTo(w, y);
  pen(g, color, width);
}

/** 元の音（灰色の面）と、テープの音（黄色の線） */
export function waves(g: G, f: Frame, w: number, y0: number, a: number): void {
  const k = f.zoom * 0.95;
  level(g, w, y0, 'rgba(170,179,184,.25)', 1);
  trace(g, w, y0, a, (x) => pick(f, f.x, sampleAt(f, x, w)) * k);
  pen(g, ORIG, 1.6);
  g.lineTo(w, y0);
  g.lineTo(0, y0);
  g.fillStyle = 'rgba(143,163,173,.26)';
  g.fill();
  const top = f.cap * k;
  if (f.id === 'level' && top < 1.1) {
    g.setLineDash([6, 5]);
    for (const s of [-1, 1]) level(g, w, y0 + s * a * top, 'rgba(255,120,80,.85)', 1.4);
    g.setLineDash([]);
    text(g, '磁気の上限', 12, y0 - a * top - 9, { size: 12, color: '#ff9a78' });
  }
  trace(g, w, y0, a, (x) => pick(f, f.y, sampleAt(f, x, w)) * k);
  pen(g, TAPE, 2.4);
}
/** 回転むら: 音の高さのずれ。span は図に出す長さ [s] */
export function pitch(g: G, f: Frame, w: number, y0: number, a: number, span: number): void {
  const at = (x: number): number => 1200 * Math.log2(1 + sway(f, f.at - (x / w - 0.5) * span * FS)),
    top = Math.max(10, f.t.wow * 38),
    now = Math.round(at(w / 2));
  level(g, w, y0, ORIG, 1.6);
  trace(g, w, y0, a, (x) => at(x) / top);
  pen(g, TAPE, 2.4);
  g.fillStyle = TAPE;
  g.beginPath();
  g.arc(w / 2, y0 - (a * at(w / 2)) / top, 5, 0, 7);
  g.fill();
  text(g, `今 ${now > 0 ? '+' : now < 0 ? '−' : ''}${Math.abs(now)} セント`, w - 14, 14, {
    align: 'right',
    color: TAPE,
  });
}
/** 図に出す、いちばん小さい音 [dB] と、テープのノイズの大きさ */
const FLOOR = -62,
  HISS = dbToAmp(-50);
/** 転写: 音の大きさの推移。env は位置 [サンプル] の音の大きさ */
export function levels(
  g: G,
  f: Frame,
  w: number,
  y1: number,
  h: number,
  span: number,
  env: (s: number) => number,
): void {
  const y = (v: number): number => y1 - h * Math.max(0, Math.min(1, 1 - (20 * Math.log10(v + 1e-5)) / FLOOR)),
    lap = LAP * FS,
    k = dbToAmp(f.t.print),
    tape = (s: number): number => Math.max(env(s), k * AHEAD * env(s + lap), k * env(s - lap), HISS);
  for (const [at, color, fill] of [
    [tape, TAPE, 'rgba(242,194,48,.28)'],
    [env, ORIG, 'rgba(143,163,173,.5)'],
  ] as const) {
    g.beginPath();
    for (let x = 0; x <= w; x += 2) g.lineTo(x, y(at(f.at - (x / w - 0.5) * span * FS)));
    pen(g, color, 2);
    g.lineTo(w, y1);
    g.lineTo(0, y1);
    g.fillStyle = fill;
    g.fill();
  }
}
