/** 図の部品の描き方（天体・矢印・縁のマーク・サムネイルの光）と、星の色のカラースケール */
import { hexA } from './fmt';
import { PAL, TAU } from './scenes';

/** 文字（図の上。テーマによらない） */
export const FONT = '11px system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';

/** 星の色のカラースケール（速さ・密度・質量）。5 色の間を線形に補う */
export const SPAL: Record<'speed' | 'dens' | 'mass', readonly (readonly [number, number, number])[]> = {
  speed: [
    [1.0, 0.3, 0.1],
    [1.0, 0.62, 0.28],
    [1.0, 0.92, 0.8],
    [0.62, 0.78, 1.0],
    [0.34, 0.5, 1.0],
  ],
  dens: [
    [0.28, 0.34, 1.0],
    [0.58, 0.42, 1.0],
    [1.0, 0.5, 0.62],
    [1.0, 0.76, 0.4],
    [1.0, 0.97, 0.86],
  ],
  mass: [
    [1.0, 0.42, 0.22],
    [1.0, 0.7, 0.42],
    [1.0, 0.95, 0.88],
    [0.7, 0.82, 1.0],
    [0.48, 0.64, 1.0],
  ],
};

const hexRGB = (h: string): [number, number, number] => {
  const n = Number.parseInt(h.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** 天体の色（0〜1） */
export const PALRGB = PAL.map(hexRGB);

/** カラースケールの t（0〜1）の色を out[o..o+2] へ */
export function palAt(P5: (typeof SPAL)['speed'], t: number, out: Float32Array | number[], o: number): void {
  const u = Math.max(0, Math.min(0.9999, t)) * 4,
    k = u | 0,
    f = u - k,
    a = P5[k],
    b = P5[k + 1];
  out[o] = a[0] + (b[0] - a[0]) * f;
  out[o + 1] = a[1] + (b[1] - a[1]) * f;
  out[o + 2] = a[2] + (b[2] - a[2]) * f;
}

/* 天体: 光の面に色の光の輪、上の面に縁の明るい球 */
const SPR = new Map<string, HTMLCanvasElement>();
function sprite(col: string): HTMLCanvasElement {
  let t = SPR.get(col);
  if (t) return t;
  t = document.createElement('canvas');
  const size = 128,
    a = size / 2;
  t.width = t.height = size;
  const g = t.getContext('2d');
  if (g) {
    const gl = g.createRadialGradient(a, a, 0, a, a, a);
    for (const [f, v] of [
      [0, 'ff'],
      [0.16, 'aa'],
      [0.25, '54'],
      [0.43, '21'],
      [0.68, '0c'],
      [1, '00'],
    ] as const)
      gl.addColorStop(f, col + v);
    g.fillStyle = gl;
    g.fillRect(0, 0, size, size);
    const c = g.createRadialGradient(a * 0.96, a * 0.95, 0, a, a, a / 5);
    c.addColorStop(0, '#ffffff');
    c.addColorStop(0.58, col);
    c.addColorStop(0.9, col);
    c.addColorStop(1, '#ffffff');
    g.fillStyle = c;
    g.beginPath();
    g.arc(a, a, a / 5, 0, TAU);
    g.fill();
  }
  SPR.set(col, t);
  return t;
}

/** 天体 1 つ。fx は光の面、ctx は上の面。star は恒星（光を大きく）、fixed は固定のマーク */
export function drawBody(
  ctx: CanvasRenderingContext2D,
  fx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  col: string,
  star: boolean,
  fixed: boolean,
): void {
  const d = r * (star ? 5 : 3.4);
  fx.globalCompositeOperation = 'lighter';
  fx.globalAlpha = star ? 1 : 0.75;
  fx.drawImage(sprite(col), x - d, y - d, 2 * d, 2 * d);
  fx.globalAlpha = 1;
  fx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  const g = ctx.createRadialGradient(x - 0.3 * r, y - 0.3 * r, 0, x, y, r);
  g.addColorStop(0, star ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  if (r > 3.5) {
    ctx.strokeStyle = 'rgba(255,255,255,.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r - 0.5, 0, TAU);
    ctx.stroke();
  }
  if (fixed) {
    ctx.strokeStyle = '#e6e8e4';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      ctx.moveTo(x + Math.cos(a) * (r + 3), y + Math.sin(a) * (r + 3));
      ctx.lineTo(x + Math.cos(a) * (r + 7), y + Math.sin(a) * (r + 7));
    }
    ctx.stroke();
  }
}

/** 矢印（天体の縁 r0 から） */
export function arrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  col: string,
  r0: number,
): void {
  const L = Math.hypot(dx, dy);
  if (L < r0 + 3) return;
  const ux = dx / L,
    uy = dy / L,
    sx = x + ux * (r0 + 2),
    sy = y + uy * (r0 + 2),
    ex = x + dx,
    ey = y + dy,
    h = Math.min(7, L * 0.35);
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex - ux * h * 0.6, ey - uy * h * 0.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ex, ey);
  ctx.lineTo(ex - ux * h - uy * h * 0.5, ey - uy * h + ux * h * 0.5);
  ctx.lineTo(ex - ux * h + uy * h * 0.5, ey - uy * h - ux * h * 0.5);
  ctx.closePath();
  ctx.fill();
}

/** 図の外の天体の向きを縁に三角で示す */
export function edgeMark(ctx: CanvasRenderingContext2D, W: number, H: number, s: readonly number[], col: string): void {
  const m = 10,
    x = Math.max(m, Math.min(W - m, s[0])),
    y = Math.max(m, Math.min(H - m, s[1])),
    a = Math.atan2(s[1] - y, s[0] - x);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.fillStyle = hexA(col, 0.85);
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -5);
  ctx.lineTo(-4, 5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 小さな絵の天体（光の輪と球） */
export function tGlow(g: CanvasRenderingContext2D, x: number, y: number, r: number, col: string): void {
  const gr = g.createRadialGradient(x, y, 0, x, y, r * 3.2);
  gr.addColorStop(0, `${col}ff`);
  gr.addColorStop(0.25, `${col}88`);
  gr.addColorStop(1, `${col}00`);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r * 3.2, 0, TAU);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = col;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.55)';
  g.beginPath();
  g.arc(x - 0.3 * r, y - 0.3 * r, r * 0.45, 0, TAU);
  g.fill();
}
