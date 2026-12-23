/**
 * 画像の拡大縮小の月面の見本を、月の高さのデータに日を当てて描き、public/image-resize/limb.webp に書く。
 *
 *   bun scripts/image-resize-moon.ts [出力の置き場]
 *
 * 高さと色は public/moon を使う。cwebp と ffmpeg が要る
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { writeWebp } from './image-resize-scenes/webp';

const root = (p: string): string => fileURLToPath(new URL(`../${p}`, import.meta.url));
const [out = root('public/image-resize')] = process.argv.slice(2);
const W = 768,
  H = 512,
  R = 1737.4,
  RAD = Math.PI / 180;

const raw = (f: string, w: number, h: number): Buffer => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {
    maxBuffer: 1 << 28,
  });
  if (r.stdout.length !== w * h * 3) throw new Error(`${f} を読めません`);
  return r.stdout;
};
/** public/moon は経度 −100〜100・緯度 90〜−90、1° あたり 8 画素 */
const MW = 1600,
  MH = 1440,
  col = raw(root('public/moon/color8.jpg'), MW, MH);
const albedo = (lon: number, lat: number): number => {
  const x = Math.min(MW - 2, Math.max(0, (lon + 100) * 8 - 0.5)),
    y = Math.min(MH - 2, Math.max(0, (90 - lat) * 8 - 0.5)),
    i = Math.floor(x),
    j = Math.floor(y),
    g = (a: number, b: number): number => (col[(b * MW + a) * 3 + 1] / 255) ** 2.2,
    fx = x - i,
    fy = y - j;
  return (g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy;
};
const img = new Float64Array(W * H);

function limb(): void {
  const b = raw(root('public/moon/height8.png'), MW, MH),
    z = new Float32Array(MW * MH);
  for (let i = 0; i < z.length; i++) z[i] = ((b[i * 3] << 8) | b[i * 3 + 1]) * 0.01 - 10;
  const hgt = (lon: number, lat: number): number => {
    const x = Math.min(MW - 1.01, Math.max(0, (lon + 100) * 8 - 0.5)),
      y = Math.min(MH - 1.01, Math.max(0, (90 - lat) * 8 - 0.5)),
      i = x | 0,
      j = y | 0,
      fx = x - i,
      fy = y - j,
      q = j * MW + i;
    return (z[q] * (1 - fx) + z[q + 1] * fx) * (1 - fy) + (z[q + MW] * (1 - fx) + z[q + MW + 1] * fx) * fy;
  };
  const RP = 556,
    CX = 104,
    CY = 330,
    /* 日は右。中央の少し左が日の出の境目 */
    sa = 101 * RAD,
    sun = [Math.sin(sa) * 0.995, 0.1, Math.cos(sa)],
    tilt = -0.32,
    ct = Math.cos(tilt),
    st = Math.sin(tilt),
    at = (X: number, Y: number, Z: number): number => {
      const r = Math.hypot(X, Y, Z);
      /* 画面の座標から月の座標へ。画面の中で少し回す */
      const x = X * ct - Y * st,
        y = X * st + Y * ct;
      return hgt(Math.atan2(x, Z) / RAD, Math.asin(y / r) / RAD);
    },
    SS = 3;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = 0; k < SS * SS; k++) {
        const X = (x + ((k % SS) + 0.5) / SS - CX) / RP,
          Y = -(y + (Math.floor(k / SS) + 0.5) / SS - CY) / RP,
          rr = X * X + Y * Y;
        if (rr >= 1) continue;
        const Z = Math.sqrt(1 - rr),
          h = at(X, Y, Z),
          e = 0.0022,
          ux = [Z, 0, -X].map((v) => v / Math.hypot(Z, X)),
          uy = [Y * ux[2] - Z * ux[1], Z * ux[0] - X * ux[2], X * ux[1] - Y * ux[0]],
          dh = (u: number[]): number =>
            (at(X + u[0] * e, Y + u[1] * e, Z + u[2] * e) - at(X - u[0] * e, Y - u[1] * e, Z - u[2] * e)) / (2 * e * R),
          gx = dh(ux) * 1.25,
          gy = dh(uy) * 1.25;
        let N = [X, Y, Z].map((v, i) => v - gx * ux[i] - gy * uy[i]);
        const l = Math.hypot(...N);
        N = N.map((v) => v / l);
        const mu0 = N[0] * sun[0] + N[1] * sun[1] + N[2] * sun[2],
          mu = Math.max(0.06, N[2]),
          mx = X * ct - Y * st,
          my = X * st + Y * ct,
          al = albedo(Math.atan2(mx, Z) / RAD, Math.asin(my) / RAD);
        let vis = 1;
        if (mu0 > 0) {
          const r0 = 1 + h / R;
          for (let q = 0.003; q < 0.09; q += 0.0018) {
            const P = [X * r0 + sun[0] * q, Y * r0 + sun[1] * q, Z * r0 + sun[2] * q],
              c = (Math.hypot(P[0], P[1], P[2]) - 1) * R - at(P[0], P[1], P[2]);
            vis = Math.min(vis, 0.5 + c / (q * R * 0.012));
            if (vis <= 0) break;
          }
        }
        /* 縁の 1.5 画素で暗くして、ギザギザに見えないようにする */
        const edge = Math.min(1, ((1 - Math.sqrt(rr)) * RP) / 1.5);
        s += al * edge * (mu0 > 0 ? Math.max(0, vis) * ((0.9 * mu0) / (mu0 + mu) + 0.8 * mu0) : 0) + 0.0004;
      }
      img[y * W + x] = s / (SS * SS);
    }
}

limb();
/* 明るい側 0.5% が白の少し手前になるように決める */
const srt = Float64Array.from(img).sort(),
  k = 0.86 / srt[Math.floor(srt.length * 0.995)],
  g = (x: number): number => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055),
  rgb = Buffer.alloc(W * H * 3);
for (let i = 0; i < img.length; i++) {
  const v = img[i] * k,
    t = v < 0.7 ? v : 0.7 + 0.3 * (1 - Math.exp(-(v - 0.7) / 0.3));
  /* わずかに暖かい灰色 */
  rgb[i * 3] = Math.round(255 * g(Math.min(1, t * 1.01)));
  rgb[i * 3 + 1] = Math.round(255 * g(t * 0.985));
  rgb[i * 3 + 2] = Math.round(255 * g(t * 0.95));
}
mkdirSync(out, { recursive: true });
const png = `${tmpdir()}/image-resize-limb.png`,
  enc = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', png],
    { input: rgb, encoding: 'utf8' },
  );
if (enc.status !== 0) throw new Error(`ffmpeg: ${enc.error?.message ?? enc.stderr}`);
writeWebp(png, `${out}/limb`, 40000);
