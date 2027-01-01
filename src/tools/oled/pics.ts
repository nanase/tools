/** 画面に映す絵。花火はその場で描き、ほかは写真を読む。出典は SOURCES.md */
import { mulberry32 } from '@lib/num/rng';
import { type Kind, type P2, type Sample, snap } from './pixel';

export const PICS = [
  ['fire', '花火'],
  ['bridge', '夜の橋'],
  ['wheel', '観覧車'],
] as const;
export type PicId = (typeof PICS)[number][0];
type G = CanvasRenderingContext2D;

/** 絵の大きさ [px] */
const [W, H] = [1600, 800];
/** ほかのページと共有する写真。y は、余る上下のうち上を切る割合 */
const PHOTO = {
  bridge: { file: 'image-stabilizer/night-0.webp', y: 0.62 },
  wheel: { file: 'lcd/wheel.jpg', y: 0.4 },
} as const;
/** 夜の橋のいちばん暗い色。暗い所が黒まで落ちていないので、この色を引いて黒にそろえる */
const DARK = [36, 44, 46];
/** 開いた直後に拡大する位置を、この近くから探す */
const START: Record<PicId, P2> = { fire: [0.42, 0.3], bridge: [0.72, 0.5], wheel: [0.345, 0.62] };

async function photo(g: G, id: 'bridge' | 'wheel'): Promise<void> {
  const im = new Image();
  im.src = `${import.meta.env.BASE_URL}${PHOTO[id].file}`;
  await im.decode();
  const k = Math.max(W / im.width, H / im.height);
  g.drawImage(im, (W - im.width * k) / 2, (H - im.height * k) * PHOTO[id].y, im.width * k, im.height * k);
  if (id !== 'bridge') return;
  const d = g.getImageData(0, 0, W, H);
  const a = d.data;
  for (let i = 0; i < a.length; i += 4)
    for (let c = 0; c < 3; c++) a[i + c] = Math.max(0, ((a[i + c] - DARK[c]) * 255) / (255 - DARK[c]));
  g.putImageData(d, 0, 0);
}

/** 花火 1 つ。c は先の色、c2 は中心に近い色 */
function burst(g: G, r: () => number, cx: number, cy: number, R: number, c: string, c2: string, n: number): void {
  const u = H / 100;
  const q = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.5);
  q.addColorStop(0, `${c2}40`);
  q.addColorStop(1, `${c2}00`);
  g.fillStyle = q;
  g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  const dot = (x: number, y: number, rad: number, color: string, a: number): void => {
    g.globalAlpha = a;
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, rad, 0, 7);
    g.fill();
  };
  for (let i = 0; i < n; i++) {
    const vy = 2 * r() - 1;
    const vx = Math.sqrt(1 - vy * vy) * Math.cos(r() * 2 * Math.PI);
    const len = 0.8 + 0.2 * r();
    let [px, py] = [cx, cy];
    for (let k = 1; k <= 26; k++) {
      const t = (k / 26) * len;
      const go = R * (1 - Math.exp(-2.2 * t)) * 1.13;
      const [x, y] = [cx + go * vx, cy + go * vy + R * 0.2 * t * t];
      if (t > 0.18) {
        g.globalAlpha = Math.min(1, 0.1 + t * t * 1.1);
        g.strokeStyle = t < 0.62 ? c2 : c;
        g.lineWidth = u * (0.22 + 0.32 * t);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(x, y);
        g.stroke();
      }
      [px, py] = [x, y];
    }
    dot(px, py, u * 0.38, '#fff', 1);
    dot(px, py, u * 0.95, c, 0.5);
  }
  g.globalAlpha = 1;
}
function fireworks(g: G): void {
  const r = mulberry32(12);
  const u = H / 100;
  g.globalCompositeOperation = 'lighter';
  burst(g, r, W * 0.33, H * 0.4, H * 0.34, '#ffb21c', '#ff5a10', 130);
  burst(g, r, W * 0.67, H * 0.33, H * 0.29, '#2f8cff', '#7ad8ff', 110);
  burst(g, r, W * 0.86, H * 0.62, H * 0.17, '#ff2c50', '#ff7aa8', 70);
  burst(g, r, W * 0.12, H * 0.68, H * 0.15, '#2ee06a', '#b8ff8c', 60);
  g.globalCompositeOperation = 'source-over';
  /* 岸の明かりと、水面に映った光 */
  for (let i = 0; i < 120; i++) {
    const x = r() * W;
    g.fillStyle = ['#ffcf7a', '#ff9d4a', '#fff1cf', '#9fd6ff'][Math.floor(r() * 4)];
    g.globalAlpha = 0.35 + 0.65 * r();
    g.fillRect(x, H * (0.925 + 0.02 * r()), u * 0.45, u * 0.45);
    g.globalAlpha *= 0.28;
    g.fillRect(x, H * 0.955, u * 0.4, u * (1 + 3 * r()));
  }
  g.globalAlpha = 1;
}

/** 映す絵と、その色の読み取り */
export class Pic {
  constructor(
    readonly id: PicId,
    readonly image: TexImageSource,
    /** W×H の RGBA */
    private readonly d: Uint8ClampedArray,
  ) {}
  /** (u, v) の線形の色 */
  readonly at: Sample = (u, v) => {
    const clamp = (x: number, n: number): number => Math.min(n - 1, Math.max(0, Math.floor(x * n)));
    const i = (clamp(v, H) * W + clamp(u, W)) * 4;
    const f = (c: number): number => (this.d[i + c] / 255) ** 2.2;
    return [f(0), f(1), f(2)];
  };
  /** 開いた直後に拡大する位置。3 色とも光っていて、赤か青に寄った所を探す */
  start(kind: Kind): P2 {
    const [u, v] = START[this.id];
    const [X, Y] = [Math.round(u * W) - 60, Math.round(v * H) - 60];
    let [best, at] = [-1, 0];
    for (let i = 0; i < 14400; i++) {
      const o = ((Y + Math.floor(i / 120)) * W + X + (i % 120)) * 4;
      const [r, g, b] = [this.d[o], this.d[o + 1], this.d[o + 2]];
      const k = Math.min(r, 235) + Math.min(g, 175) + Math.min(b, 110) - Math.max(0, b - 130) - Math.max(0, g - 200);
      if (k > best) [best, at] = [k, i];
    }
    return snap(kind, (X + (at % 120) + 0.5) / W, (Y + Math.floor(at / 120) + 0.5) / H);
  }
  /** (u, v) が黒くて、r [px] 以内に光っている所があれば、いちばん近いものを返す */
  lit(u: number, v: number, r: number): P2 {
    const lum = (x: number, y: number): number => Math.max(...this.at(x, y));
    if (lum(u, v) > 0.03) return [u, v];
    let [best, near]: [P2, number] = [[u, v], Number.POSITIVE_INFINITY];
    const n = Math.round(r);
    for (let j = -n; j <= n; j += 2)
      for (let i = -n; i <= n; i += 2) {
        const d = Math.hypot(i, j);
        const [x, y] = [u + i / W, v + j / H];
        if (d < near && d <= n && x > 0 && x < 1 && y > 0 && y < 1 && lum(x, y) > 0.12) [near, best] = [d, [x, y]];
      }
    return best;
  }
}
/** 絵の横の画素の数 */
export const PIC_W = W;

/** 一度用意した絵は使い回す。読めなかったときは、次に選んだときに読み直す */
const got = new Map<PicId, Promise<Pic>>();
async function make(id: PicId): Promise<Pic> {
  const cv = document.createElement('canvas');
  [cv.width, cv.height] = [W, H];
  const g = cv.getContext('2d', { willReadFrequently: true }) as G;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  if (id === 'fire') fireworks(g);
  else await photo(g, id);
  return new Pic(id, cv, g.getImageData(0, 0, W, H).data);
}
export function load(id: PicId): Promise<Pic> {
  const old = got.get(id);
  if (old) return old;
  const p = make(id);
  got.set(id, p);
  p.catch(() => got.delete(id));
  return p;
}
