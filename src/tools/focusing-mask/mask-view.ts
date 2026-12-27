/**
 * マスクの正面の図: 3D プリントした板を、明るい壁の前に置いた所。光は左上から当てる。
 * 溝の奥の壁には、望遠鏡の副鏡とスパイダーに隠れる所を暗く重ねる
 */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { onThemeChange } from '@lib/ui/theme';
import { keyOf, type Mask, type Scope } from './mask';
import { isWhole, keepLast, MASK_R, mouthOf, type Plate, plateOf, RIM } from './mask-plate';
import type { ScopeKind } from './params';
import { onRatioChange } from './ratio';

/** 図の大きさと、開口の円の中心・半径（CSS の px。style.css の .mf-w・.mf-drop と同じ） */
const W = 168,
  H = 152,
  CX = 79,
  CY = 71,
  R = MASK_R;
type G = CanvasRenderingContext2D;

export interface MaskIn {
  sc: Scope;
  m: Mask;
  form: ScopeKind;
}

/** w × h 画素の絵を、画素ごとの色 put で作る */
function image(w: number, h: number, put: (d: Uint8ClampedArray) => void): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  if (!g) return cv;
  const im = g.createImageData(w, h);
  put(im.data);
  g.putImageData(im, 0, 0);
  return cv;
}
/** 割合の表を、黒の不透明度にする */
const alpha = (a: ArrayLike<number>, w: number, k = 1) =>
  image(w, a.length / w, (d) => {
    for (let i = 0; i < a.length; i++) d[i * 4 + 3] = 255 * k * a[i];
  });

/** 板の面の色: 左上ほど明るい灰色に、積んだ層の筋と、縁の明るい角 */
function face(n: number, N: number, whole: boolean): HTMLCanvasElement {
  return image(N, N, (d) => {
    for (let j = 0, q = 0; j < N; j++)
      for (let i = 0; i < N; i++, q += 4) {
        const u = ((i + 0.5 - N / 2) * 2) / n,
          v = ((j + 0.5 - N / 2) * 2) / n,
          rim = RIM - (whole ? Math.max(Math.abs(u), Math.abs(v)) : Math.hypot(u, v)),
          s = Math.max(0, Math.min(1, 1 - rim / 0.05)),
          lit = s * s * (3 - 2 * s) * 26 * Math.max(0, Math.min(1, 0.2 - 0.7 * (u + v))),
          line = Math.floor(((u + v) * R + CX + CY) / 1.1) % 2 ? 2.5 : -2.5,
          l = 58 - 7 * (u + v) + line + lit;
        d[q] = l;
        d[q + 1] = l + 6;
        d[q + 2] = l + 11;
        d[q + 3] = 255;
      }
  });
}

/** 壁に落ちる影の濃さの表の細かさ（CSS の px）と、右下へのずれ・ぼかす幅（開口の半径を 1） */
const CELL = 4,
  SHIFT = [0.15, 0.17],
  SPREAD = 0.03;
/** 板の影: 板を粗いマス目に平均し、ずらしてぼかす */
function shadow(p: Plate): HTMLCanvasElement {
  const M = 40,
    ext = 1.5,
    sum = new Float32Array(M * M),
    cnt = new Float32Array(M * M),
    at = Uint8Array.from({ length: p.N }, (_, i) => (((i + 0.5 - p.N / 2) * 2) / p.n / ext + 1) * (M / 2));
  /* マス目より十分に細かいので、1 つおきに拾う */
  for (let j = 0; j < p.N; j += 2)
    for (let i = 0; i < p.N; i += 2) {
      const c = at[j] * M + at[i];
      sum[c] += p.solid[j * p.N + i];
      cnt[c]++;
    }
  for (let c = 0; c < sum.length; c++) if (cnt[c]) sum[c] /= cnt[c];
  const soft = (u: number, v: number) => {
      const x = ((u / ext + 1) * M) / 2 - 0.5,
        y = ((v / ext + 1) * M) / 2 - 0.5,
        i = Math.floor(x),
        j = Math.floor(y);
      if (i < 0 || j < 0 || i >= M - 1 || j >= M - 1) return 0;
      const fx = x - i,
        fy = y - j,
        o = j * M + i;
      return (1 - fy) * ((1 - fx) * sum[o] + fx * sum[o + 1]) + fy * ((1 - fx) * sum[o + M] + fx * sum[o + M + 1]);
    },
    w = W / CELL,
    out = new Float32Array(w * (H / CELL));
  for (let q = 0; q < out.length; q++) {
    const u = (((q % w) + 0.5) * CELL - CX) / R - SHIFT[0],
      v = ((Math.floor(q / w) + 0.5) * CELL - CY) / R - SHIFT[1];
    out[q] =
      (soft(u - SPREAD, v - SPREAD) +
        soft(u + SPREAD, v - SPREAD) +
        soft(u - SPREAD, v + SPREAD) +
        soft(u + SPREAD, v + SPREAD)) /
      4;
  }
  return alpha(out, w, 0.22);
}

/** マスクなしで見える対物レンズか補正板のガラス: 薄い青と、斜めの照り返し 2 本 */
function glass(g: G): void {
  g.save();
  g.beginPath();
  g.arc(CX, CY, R, 0, Math.PI * 2);
  const t = g.createRadialGradient(CX, CY, 0, CX, CY, R);
  t.addColorStop(0, 'rgba(96,140,170,.24)');
  t.addColorStop(1, 'rgba(96,140,170,.36)');
  g.fillStyle = t;
  g.fill();
  /* 斜めの向き: 0 が左上、1 が右下 */
  const s = g.createLinearGradient(CX - R, CY - R, CX + R, CY + R);
  for (const [c, a, b, w] of [
    [0.345, 0.005, 0.0225, 0.1],
    [0.405, 0.0025, 0.0125, 0.06],
  ])
    for (const [o, k] of [
      [c - b, 0],
      [c - a, w],
      [c + a, w],
      [c + b, 0],
    ])
      s.addColorStop(o, `rgba(255,255,255,${k})`);
  g.fillStyle = s;
  g.globalCompositeOperation = 'lighter';
  g.fill();
  g.restore();
}

export function maskView(cv: HTMLCanvasElement): (v: MaskIn) => void {
  let last: MaskIn | null = null;
  const work = document.createElement('canvas'),
    faceOf = keepLast<HTMLCanvasElement>(),
    behindOf = keepLast<HTMLCanvasElement>();
  const paint = () => {
    if (!last) return;
    const { sc, m, form } = last,
      d = pixelRatio(2),
      g = cv.getContext('2d'),
      q = work.getContext('2d');
    if (!g || !q) return;
    resizeCanvas(cv, W, H, d);
    g.setTransform(d, 0, 0, d, 0, 0);
    const dark = getComputedStyle(document.documentElement).colorScheme.includes('dark'),
      n = Math.round(2 * R * d),
      p = plateOf(sc, m, n),
      whole = isWhole(m);
    /* 壁 */
    const wall = g.createRadialGradient(40, 20, 0, 40, 20, 340);
    wall.addColorStop(0, dark ? 'rgb(196,203,204)' : 'rgb(226,229,222)');
    wall.addColorStop(1, dark ? 'rgb(118,122,122)' : 'rgb(136,137,133)');
    g.fillStyle = wall;
    g.fillRect(0, 0, W, H);
    g.drawImage(shadow(p), 0, 0, W, H);
    /* 副鏡とスパイダーに隠れる所。円い口の縁は板の縁に隠れるので、少し内側までにする */
    const own = whole || m.kind === 'jwst';
    if (!own && (sc.obs || sc.vanes)) {
      const behind = behindOf(keyOf([sc, n]), () => {
        const o = mouthOf(sc, m, n),
          r2 = (0.985 * n) ** 2;
        return alpha(
          o.map((v, i) => {
            const x = ((i % n) + 0.5) * 2 - n,
              y = (Math.floor(i / n) + 0.5) * 2 - n;
            return x * x + y * y > r2 ? 0 : 1 - v;
          }),
          n,
          0.84,
        );
      });
      g.drawImage(behind, CX - R, CY - R, 2 * R, 2 * R);
    }
    if (m.kind === 'none' && form !== 'newt') glass(g);
    /* 板: 同じ形を右下から順に重ねて厚みにし、最後に面を置く。溝が細いほど薄くして、奥の壁をふさがない */
    const { N } = p,
      shape = alpha(p.solid, N),
      half = (N / n) * R,
      deep = m.kind === 'bahtinov' || m.kind === 'tri' || m.kind === 'carey' ? Math.min(1, m.p / 0.093) : 2,
      put = (fill: string | HTMLCanvasElement, s: number) => {
        resizeCanvas(work, N, N, 1);
        q.globalCompositeOperation = 'copy';
        q.drawImage(shape, 0, 0);
        q.globalCompositeOperation = 'source-in';
        if (typeof fill === 'string') {
          q.fillStyle = fill;
          q.fillRect(0, 0, N, N);
        } else q.drawImage(fill, 0, 0);
        g.drawImage(work, CX - half + 0.9 * s * deep, CY - half + 0.78 * s * deep, 2 * half, 2 * half);
      };
    put('rgb(30,33,36)', 1);
    put('rgb(42,45,48)', 0.75);
    put('rgb(41,44,47)', 0.5);
    put('rgb(53,56,59)', 0.25);
    put(
      faceOf(`${n} ${whole}`, () => face(n, N, whole)),
      0,
    );
  };
  onThemeChange(paint);
  onRatioChange(paint);
  return (v) => {
    last = v;
    paint();
  };
}
