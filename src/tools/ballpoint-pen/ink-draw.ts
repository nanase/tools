/** 線を 2D のキャンバスへ描く。紙と、拡大図に貼る絵の両方で使う */
import { mix } from './ink';
import type { Dot } from './writing';

const hash = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** 位置で決まる、滑らかに変わる 0〜1 の値 */
export function noise(x: number, y: number): number {
  const i = Math.floor(x),
    j = Math.floor(y),
    f = x - i,
    g = y - j,
    u = f * f * (3 - 2 * f),
    v = g * g * (3 - 2 * g);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

/** 紙の (ox, oy) [mm] を原点に、1 mm を k 画素で描く。濃さが足りない区間は細い筋に分け、一部だけ残す（かすれ） */
export function drawSegment(
  c: CanvasRenderingContext2D,
  a: Dot,
  b: Dot,
  k: number,
  ox: number,
  oy: number,
  color: string,
): void {
  const x0 = (a.x - ox) * k,
    y0 = (a.y - oy) * k,
    x1 = (b.x - ox) * k,
    y1 = (b.y - oy) * k,
    len = Math.hypot(x1 - x0, y1 - y0),
    w = b.w * k;
  if (len < 1e-4 || b.d < 0.02) return;
  c.strokeStyle = color;
  if (b.d > 0.97) {
    c.lineCap = 'round';
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
    return;
  }
  const n = Math.max(3, Math.min(9, Math.round(w / 1.2))),
    nx = -(y1 - y0) / len,
    ny = (x1 - x0) / len;
  c.lineCap = 'butt';
  c.lineWidth = (w / n) * 1.25;
  for (let i = 0; i < n; i++) {
    const o = (i + 0.5) / n - 0.5,
      q = noise(b.s * 3.2 + i * 17.3, i * 7.7 + b.s * 0.13) * 0.75 + noise(b.s * 11, i * 3.1) * 0.25;
    if (q > b.d * 1.12 - Math.abs(o) * 0.25) continue;
    c.beginPath();
    c.moveTo(x0 + nx * o * w, y0 + ny * o * w);
    c.lineTo(x1 + nx * o * w, y1 + ny * o * w);
    c.stroke();
  }
}
