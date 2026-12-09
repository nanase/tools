/** 振り子時計の音: 周波数の格子の上で当たりの音を作る（FFT・刻む音・力の抜け） */

import { cmul } from '@lib/num/complex-pair';
import type { EscType } from './esc';
import { GEO, W } from './model';
import {
  ANCHOR,
  type Arbor,
  arborT,
  basisGrid,
  ESC_ARBOR,
  type Hit,
  MESH,
  NOM,
  partsH,
  small,
  W3_ARBOR,
} from './sfx-parts';
import type { Cx } from './sfx-plate';

/* ===== FFT（基数 2） ===== */
function fft(re: Float64Array, im: Float64Array, inv: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inv ? 2 : -2) * Math.PI) / len,
      wr = Math.cos(ang),
      wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k,
          b = a + len / 2,
          tr = re[b] * cr - im[b] * ci,
          ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
/** 刻む音の伝わり H（型・左右ごと）: 歯の力 n はがんぎ車の軸へ、反作用 −n はアンクルの軸へ */
const HCACHE = new Map<string, { fs: number; N: number; re: Float64Array; im: Float64Array }>();
export function tickGrid(type: EscType, side: 0 | 1, fs: number, N: number) {
  const key = `${type}-${side}`,
    hit0 = HCACHE.get(key);
  if (hit0 && hit0.fs === fs && hit0.N === N) return hit0;
  const bg = basisGrid(fs, N),
    nm = NOM[type][side],
    h: Hit = { type, side, p: nm.p, n: nm.n },
    A = ANCHOR[type],
    re = new Float64Array(N / 2 + 1),
    im = new Float64Array(N / 2 + 1),
    [nx, ny] = nm.n,
    /* 歯の力のトルク [N·m / N]（反時計回りが正）と、かみ合いの力の向き t（がんぎ車の中心から 3 番車への向きを 90° 回す） */
    tq = (nm.p[0] * nm.n[1] - nm.p[1] * nm.n[0]) * 1e-3,
    ux = W.w3.c[0] - GEO.E[0],
    uy = W.w3.c[1] - GEO.E[1],
    ul = Math.hypot(ux, uy),
    tx = -uy / ul,
    ty = ux / ul;
  for (let k = 1; k <= bg.kmax; k++) {
    const w = (2 * Math.PI * k * fs) / N,
      Te = arborT(ESC_ARBOR, w),
      Ta = arborT(A.arbor, w),
      eR = nx * bg.H[0].re[k] + ny * bg.H[1].re[k],
      eI = nx * bg.H[0].im[k] + ny * bg.H[1].im[k],
      aR = nx * bg.H[2].re[k] + ny * bg.H[3].re[k],
      aI = nx * bg.H[2].im[k] + ny * bg.H[3].im[k],
      sp = partsH(h, w),
      /* かみ合いの力: トルク τ = p × n（1 N あたり）、かなへ −τG/rp t、3 番車へ +τG/rp t */
      T3 = arborT(W3_ARBOR, w),
      mR = (tq / MESH.rp) * MESH.share,
      mI = 0,
      pinR = tx * bg.H[0].re[k] + ty * bg.H[1].re[k],
      pinI = tx * bg.H[0].im[k] + ty * bg.H[1].im[k],
      w3R = tx * bg.H[8].re[k] + ty * bg.H[9].re[k],
      w3I = tx * bg.H[8].im[k] + ty * bg.H[9].im[k],
      /* かな側 −Te × H_E、3 番車側 +T3 × H_3 */
      cR = -(Te[0] * pinR - Te[1] * pinI) + (T3[0] * w3R - T3[1] * w3I),
      cI = -(Te[0] * pinI + Te[1] * pinR) + (T3[0] * w3I + T3[1] * w3R),
      meshR = mR * cR - mI * cI,
      meshI = mR * cI + mI * cR,
      f = (k * fs) / N,
      fmax = Math.min(fs / 2 - 500, 16500),
      roll = f > fmax - 2000 ? 0.5 + 0.5 * Math.cos((Math.PI * (f - fmax + 2000)) / 2000) : 1;
    re[k] = Te[0] * eR - Te[1] * eI - (Ta[0] * aR - Ta[1] * aI) + meshR + roll * sp[0];
    im[k] = Te[0] * eI + Te[1] * eR - (Ta[0] * aI + Ta[1] * aR) + meshI + roll * sp[1];
  }
  const g = { fs, N, re, im };
  HCACHE.set(key, g);
  return g;
}
/** 機械の中の別の所（基底 b）の当たり: 軸の型 arbor と部品の型 own を通す */
export function partGrid(key: string, b: number, arbor: Arbor | null, own: [number, number][], fs: number, N: number) {
  const hit0 = HCACHE.get(key);
  if (hit0 && hit0.fs === fs && hit0.N === N) return hit0;
  const bg = basisGrid(fs, N),
    re = new Float64Array(N / 2 + 1),
    im = new Float64Array(N / 2 + 1);
  for (let k = 1; k <= bg.kmax; k++) {
    const w = (2 * Math.PI * k * fs) / N,
      T: Cx = arbor ? arborT(arbor, w) : [1, 0],
      v = cmul(T, [bg.H[b].re[k], bg.H[b].im[k]]),
      sp = own.length ? small(own, 0.004, 0.0005, 3e-4, 0.01, w) : [0, 0];
    re[k] = v[0] + 0.1 * sp[0];
    im[k] = v[1] + 0.1 * sp[1];
  }
  const g = { fs, N, re, im };
  HCACHE.set(key, g);
  return g;
}
/** H × 源のスペクトル S(f) を時間へ戻し、長さ len [s] で切る（終わり 40 ms は弱める） */
export function synth(
  g: { fs: number; N: number; re: Float64Array; im: Float64Array },
  src: (f: number) => Cx,
  len: number,
): Float32Array {
  const { fs, N } = g,
    re = new Float64Array(N),
    im = new Float64Array(N);
  for (let k = 1; k <= N / 2; k++) {
    if (g.re[k] === 0 && g.im[k] === 0) continue;
    const s = src((k * fs) / N),
      v = cmul([g.re[k], g.im[k]], s);
    re[k] = v[0];
    im[k] = v[1];
    if (k < N / 2) {
      re[N - k] = v[0];
      im[N - k] = -v[1];
    }
  }
  fft(re, im, true);
  const n = Math.min(N, Math.round(len * fs)),
    o = new Float32Array(n),
    fade = Math.round(0.04 * fs),
    sc = fs / N;
  for (let i = 0; i < n; i++)
    o[i] = re[i] * sc * (i > n - fade ? 0.5 + 0.5 * Math.cos((Math.PI * (i - n + fade)) / fade) : 1);
  return o;
}
/** 長さ tau の半正弦の山（面積 1）のスペクトル。山の真ん中までの遅れを含む */
export function halfSine(f: number, tau: number): Cx {
  const u = f * tau,
    mag = Math.abs(u - 0.5) < 1e-6 ? Math.PI / 4 : Math.cos(Math.PI * u) / (1 - 4 * u * u),
    ph = -Math.PI * u;
  return [mag * Math.cos(ph), mag * Math.sin(ph)];
}
/** 力が長さ tr で滑らかに 0 へ抜ける（大きさ 1 N）: −(1/jω) × 面積 1 の山 */
export function release(f: number, tr: number): Cx {
  const w = 2 * Math.PI * f,
    s = halfSine(f, tr);
  /* −s / (jω) = j s / ω */
  return [-s[1] / w, s[0] / w];
}
