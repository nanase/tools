/** 「光のスペクトル」の図。電球の光・スリット・プリズム・スクリーン・温度計の配置と描画 */
import { linearToSrgb } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';
import type { Area, Pt } from '@lib/ui/figure-notes';
import { css, VISIBLE } from './light';
import { beamColor, CELLS_WIDE, placeOf, strip } from './spectrum';

type G = CanvasRenderingContext2D;
const DEG = Math.PI / 180;
/** 選んだ温度計の色 */
const PICKED = '#ffd873';

/** 図の配置 [px] */
export interface Bench {
  /** 狭い図か */
  slim: boolean;
  /** 電球のフィラメントの位置 */
  bulb: Pt;
  /** スリットの横の位置と、ついたての高さの半分 */
  slit: number;
  tall: number;
  /** プリズムの中心の横の位置・1 辺の長さ・頂点・光が入る点 */
  prism: number;
  side: number;
  tri: [Pt, Pt, Pt];
  enter: Pt;
  /** プリズムから出る点。u はスクリーンでの位置 */
  exit: (u: number) => Pt;
  /** スクリーンの光が当たる範囲の左端・右端・中央の高さ・厚さ */
  x0: number;
  x1: number;
  y: number;
  deep: number;
  /** 温度計の長さ */
  tube: number;
}
export function layout({ x, w, h }: Area): Bench {
  const slim = w < 640;
  const pick = (a: number, b: number): number => (slim ? a : b);
  const by = h * pick(0.24, 0.3);
  const side = Math.min(h * 0.22, w * pick(0.17, 0.2));
  const px = x + w * pick(0.35, 0.33);
  /* 時計回りに 38° 傾けた正三角形。入る光は 30° ほど下へ、出る光は出口の面より外側へ進む */
  const r = side / Math.sqrt(3);
  const v = [-52, 68, 188].map((a): Pt => [r * Math.cos(a * DEG), r * Math.sin(a * DEG)]);
  const e: Pt = [v[2][0] + (v[0][0] - v[2][0]) * 0.45, v[2][1] + (v[0][1] - v[2][1]) * 0.45];
  const tri = v.map((q): Pt => [px + q[0], by + q[1] - e[1]]) as [Pt, Pt, Pt];
  const enter: Pt = [px + e[0], by];
  const exit = (u: number): Pt => {
    const a = (33 - 4 * u) * DEG;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const [A, B] = tri;
    const [ex, ey] = [B[0] - A[0], B[1] - A[1]];
    const k = ((A[0] - enter[0]) * ey - (A[1] - enter[1]) * ex) / (dx * ey - dy * ex);
    return [enter[0] + dx * k, enter[1] + dy * k];
  };
  const deep = h * 0.105;
  /* 図が低いときは、下の「可視光」「赤外線」の文字が入る高さまで上げ、その分だけ温度計を短くする */
  const y = Math.min(h * 0.76, h - deep / 2 - 58);
  const first = exit(0);
  return {
    slim,
    bulb: [x + w * pick(0.1, 0.115), by],
    slit: x + w * pick(0.215, 0.225),
    tall: h * pick(0.115, 0.2),
    prism: px,
    side,
    tri,
    enter,
    exit,
    x0: first[0] + (y - deep / 2 - first[1]) * pick(0.05, 0.12),
    x1: x + w * pick(0.965, 0.95),
    y,
    deep,
    tube: h * pick(0.25, 0.27) - (h * 0.76 - y),
  };
}
export const xOf = (b: Bench, u: number): number => b.x0 + (b.x1 - b.x0) * u;
export const uOf = (b: Bench, x: number): number => clamp((x - b.x0) / (b.x1 - b.x0), 0, 1);

const trace = (g: G, p: readonly Pt[]): void => {
  g.beginPath();
  for (const q of p) g.lineTo(...q);
};
/** 1 行分の光の色を、横に並んだ画素にする */
function pixels(g: G, rgb: Float32Array): void {
  const im = g.createImageData(CELLS_WIDE, 1);
  for (let i = 0; i < CELLS_WIDE; i++) {
    for (let j = 0; j < 3; j++) im.data[i * 4 + j] = 255 * linearToSrgb(1 - Math.exp(-rgb[i * 3 + j]));
    im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
}

/** 光とスクリーン。下の図に足し合わせて重ねる。beam は光の強さ 0〜1、row は 1 行分の色を置く場所 */
export function drawLight(
  g: G,
  b: Bench,
  o: { w: number; h: number; dpr: number; T: number; beam: number; ir: boolean },
  row: G,
): void {
  const { slim, slit, tri, enter, exit, x0, x1, deep } = b;
  const [bx, by] = b.bulb;
  const [top, bottom] = [b.y - deep / 2, b.y + deep / 2];
  const edge = slim ? 8 : 18;
  const c = beamColor(o.T);
  const color = css(c);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.fillStyle = '#000';
  g.fillRect(0, 0, o.w, o.h);
  trace(g, [
    [x0 - edge, top - 10],
    [x1 + edge, top - 10],
    [x1 + edge + 6, bottom + 12],
    [x0 - edge - 6, bottom + 12],
  ]);
  g.fillStyle = '#1b1e22';
  g.fill();
  g.fillStyle = '#0a0b0d';
  g.fillRect(x0 - edge - 6, bottom + 12, x1 - x0 + 2 * edge + 12, 6);
  g.globalCompositeOperation = 'lighter';

  /* スリットからプリズムまでの細い光。中心が明るく、まわりへにじむ */
  const r = slim ? 11 : 16;
  const soft = g.createLinearGradient(0, by - r, 0, by + r);
  for (let i = 0; i <= 12; i++) {
    const y = i / 6 - 1;
    const q = 0.95 * Math.exp(-((y / 0.13) ** 2)) + 0.22 * Math.exp(-((y / 0.42) ** 2)) * (1 - y * y);
    soft.addColorStop(i / 12, css(c.map((v) => v * q * o.beam)));
  }
  const [A, , C] = tri;
  const face = (y: number): number => C[0] + ((A[0] - C[0]) * (y - C[1])) / (A[1] - C[1]);
  trace(g, [
    [slit, by - r],
    [face(by - r), by - r],
    [face(by + r), by + r],
    [slit, by + r],
  ]);
  g.fillStyle = soft;
  g.fill();

  /* 電球からスリットへ広がる光 */
  const cone = g.createLinearGradient(bx, 0, slit, 0);
  cone.addColorStop(0, color);
  cone.addColorStop(1, '#000');
  trace(g, [
    [bx, by],
    [slit, by - b.tall * 0.9],
    [slit, by + b.tall * 0.9],
  ]);
  g.globalAlpha = 0.2 * o.beam;
  g.fillStyle = cone;
  g.fill();

  /* プリズムからスクリーンまで、横に広げながら 1 行ずつ描く */
  const [first, last] = [exit(0), exit(1)];
  const start = exit(0.5)[1];
  const put = (y: number, high: number, alpha: number, k: number): void => {
    const a = first[0] + (x0 - first[0]) * k;
    const z = last[0] + (x1 - last[0]) * k;
    g.globalAlpha = alpha;
    g.drawImage(row.canvas, 0, 0, CELLS_WIDE, 1, a, y, z - a, high);
  };
  pixels(row, strip(o.T, o.ir, [7, 0.5]));
  g.save();
  trace(g, [first, [x0, top], [x1, top], last]);
  g.clip();
  const step = 1 / o.dpr;
  for (let y = Math.floor((first[1] - 14) * o.dpr) * step; y < top - 0.01; y += step) {
    const k = Math.max(0, (y - start) / (top - start));
    put(y, step, Math.min(1, 0.95 / (1 + k * 2.6)), k);
  }
  g.restore();

  /* プリズムの中の光 */
  trace(g, [[enter[0], by - 2], first, last, [enter[0], by + 2]]);
  g.globalAlpha = 0.5 * o.beam;
  g.fillStyle = color;
  g.fill();

  pixels(row, strip(o.T, o.ir, [13, 2.6]));
  put(top, deep, 1, 1);
  g.globalAlpha = 1;
}

/** ついたてとプリズム */
export function drawOptics(g: G, { slim, slit, tall, tri, bulb: [, by] }: Bench): void {
  const plate = g.createLinearGradient(slit - 7, 0, slit + 7, 0);
  plate.addColorStop(0, '#5a5048');
  plate.addColorStop(0.3, '#3a3c42');
  plate.addColorStop(1, '#17191d');
  const gap = slim ? 3 : 4;
  g.fillStyle = plate;
  g.fillRect(slit - 6, by - tall, 12, tall - gap);
  g.fillRect(slit - 6, by + gap, 12, tall);

  trace(g, tri);
  g.closePath();
  const glass = g.createLinearGradient(tri[2][0], tri[2][1], tri[0][0], tri[1][1]);
  glass.addColorStop(0, 'rgb(190 220 235/.26)');
  glass.addColorStop(0.5, 'rgb(160 190 205/.08)');
  glass.addColorStop(1, 'rgb(190 220 235/.2)');
  g.fillStyle = glass;
  g.fill();
  g.lineJoin = 'round';
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgb(215 235 245/.75)';
  g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = 'rgb(215 235 245/.1)';
  g.stroke();
}
/** スクリーンの下の、可視光と赤外線の範囲 */
export function drawRanges(g: G, b: Bench, font: string): void {
  const [violet, red] = VISIBLE.map((nm) => xOf(b, placeOf(nm)));
  const y = b.y + b.deep / 2 + 30;
  g.font = `600 ${b.slim ? 12 : 13}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'miter';
  for (const [from, to, name] of [
    [violet, red - 3, '可視光'],
    [red + 3, b.x1, '赤外線'],
  ] as const) {
    trace(g, [
      [from, y - 6],
      [from, y],
      [to, y],
      [to, y - 6],
    ]);
    g.strokeStyle = 'rgb(230 232 228/.55)';
    g.lineWidth = 1.2;
    g.stroke();
    g.fillStyle = '#e6e8e4';
    g.fillText(name, (from + to) / 2, y + 18);
  }
}

/** 温度計。u は位置、t は示している温度 [℃] */
export interface Thermo {
  u: number;
  t: number;
}
/** 温度計の目盛りの下端と、管に収まる上限 [℃] */
const [LOW, HIGH] = [18, 27.6];
function drawThermo(g: G, b: Bench, { u, t }: Thermo, picked: boolean): void {
  const { slim, tube } = b;
  const [x, yb] = [xOf(b, u), b.y];
  const [r, tw] = slim ? [6.5, 4] : [8, 5];
  const y = (v: number): number => yb - r - 14 - ((Math.min(HIGH, v) - LOW) / 10) * (tube - r - 26);
  g.lineCap = 'round';
  g.fillStyle = 'rgb(16 19 23/.62)';
  g.strokeStyle = picked ? PICKED : 'rgb(220 228 232/.75)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.roundRect(x - tw - 3, yb - tube - 4, (tw + 3) * 2, tube - r + 2, tw + 3);
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgb(220 228 232/.6)';
  g.lineWidth = 1;
  for (let v = LOW; v <= 27; v++) {
    trace(g, [
      [x + tw + 2, y(v)],
      [x + tw + (v % 5 ? -2 : -5), y(v)],
    ]);
    g.stroke();
  }
  g.strokeStyle = '#e2483d';
  g.lineWidth = tw * 0.9;
  trace(g, [
    [x - 1, yb],
    [x - 1, y(t)],
  ]);
  g.stroke();
  const red = g.createRadialGradient(x - r * 0.4, yb - r * 0.4, 1, x, yb, r + 2);
  red.addColorStop(0, '#ff9c8f');
  red.addColorStop(0.5, '#d63a30');
  red.addColorStop(1, '#6f1712');
  g.fillStyle = red;
  g.beginPath();
  g.arc(x, yb, r + 1, 0, 7);
  g.fill();
  g.strokeStyle = 'rgb(240 244 246/.7)';
  g.lineWidth = 1.2;
  g.stroke();
}
/** 温度計と、その上の数値。picked は選んでいる温度計の番号。近い温度計の数値は段をずらす */
export function drawThermos(
  g: G,
  b: Bench,
  all: readonly Thermo[],
  picked: number,
  { w, font }: { w: number; font: string },
): void {
  const order = [...all.keys()];
  for (const i of [...order].sort((p, q) => Number(p === picked) - Number(q === picked)))
    drawThermo(g, b, all[i], i === picked);
  const wide = b.slim ? 50 : 66;
  let [last, up] = [Number.NEGATIVE_INFINITY, 0];
  g.font = `600 ${b.slim ? 12 : 14}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const i of [...order].sort((p, q) => all[p].u - all[q].u)) {
    const x = clamp(xOf(b, all[i].u), 34, w - 34);
    up = x - last < wide + 1 ? up + 1 : 0;
    last = x;
    const y = b.y - b.tube - 16 - up * 25;
    g.fillStyle = 'rgb(12 14 17/.85)';
    g.strokeStyle = i === picked ? PICKED : 'rgb(120 130 138/.8)';
    g.lineWidth = 1;
    g.beginPath();
    g.roundRect(x - wide / 2, y - 16, wide, 22, 5);
    g.fill();
    g.stroke();
    g.fillStyle = '#f2f2ee';
    g.fillText(`${all[i].t.toFixed(1)}${b.slim ? '' : ' '}℃`, x, y - 4.5);
  }
}
/** 光の強さ。q は標準の明るさに対する比 */
export const beamOf = (q: number): number => 1 - Math.exp(-2.4 * Math.max(0, q) ** 0.6);
