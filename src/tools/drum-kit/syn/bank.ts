/**
 * たくさんの減っていく正弦波を速く足す。鳴り始めは 1 本ずつ、その後は短い区間ごとにスペクトルへ山を置き、
 * 逆フーリエ変換で波形にして重ねる（FFT⁻¹ 合成）
 */
import { RATE, transform } from './fourier';

/** 変換の長さ・区間の間隔・1 本ずつ足す長さ・山の表の細かさ・山の片側の幅 */
const N = 1024,
  HOP = 256,
  HEAD = 1024,
  FINE = 64,
  HALF = 4;
const MS = RATE / 1000;

/** ブラックマン＝ハリス窓（中心が 0） */
const bh = (x: number): number =>
  0.35875 + 0.48829 * Math.cos(x) + 0.14128 * Math.cos(2 * x) + 0.01168 * Math.cos(3 * x);

/** スペクトルに置く山の形と、重ねるときの窓 */
let shape: { lobe: Float64Array; win: Float64Array } | undefined;
function prepare(): { lobe: Float64Array; win: Float64Array } {
  if (shape) return shape;
  const lobe = new Float64Array((2 * HALF + 2) * FINE + 1);
  for (let i = 0; i < lobe.length; i++) {
    const x = i / FINE - HALF - 1;
    let s = 0;
    for (let n = -N / 2; n < N / 2; n++) s += bh((2 * Math.PI * n) / N) * Math.cos((2 * Math.PI * x * n) / N);
    lobe[i] = s / N;
  }
  const win = Float64Array.from({ length: 2 * HOP }, (_, i) => {
    const n = i - HOP;
    return (1 - Math.abs(n) / HOP) / bh((2 * Math.PI * n) / N);
  });
  shape = { lobe, win };
  return shape;
}

/**
 * f [Hz] の波を始めの位相 phase で足す。amp(i, t) は i 番の波の時刻 t [ms] の大きさ、
 * turn(i, t) は 1 ms あたりの位相の乱れの大きさ [rad]
 */
export function sumBank(
  out: Float32Array,
  f: Float64Array,
  phase: Float64Array,
  amp: (i: number, t: number) => number,
  turn: (i: number, t: number) => number,
  rand: () => number,
): void {
  const { lobe, win } = prepare(),
    n = f.length,
    len = out.length,
    STEP = 32,
    ph = Float64Array.from(phase),
    head = HEAD + HOP,
    jitter = (i: number, t: number, span: number) => turn(i, t) * Math.sqrt(span / MS) * (rand() + rand() - 1) * 2.45;
  /* 鳴り始め */
  for (let i = 0; i < n; i++) {
    const w = (2 * Math.PI * f[i]) / RATE;
    let re = Math.cos(ph[i]),
      im = Math.sin(ph[i]),
      a = amp(i, 0),
      extra = 0;
    for (let o = 0; o < head; o += STEP) {
      const to = amp(i, (o + STEP) / MS),
        jit = jitter(i, o / MS, STEP),
        dw = w + jit / STEP,
        cr = Math.cos(dw),
        ci = Math.sin(dw),
        da = (to - a) / STEP;
      extra += jit;
      for (let j = 0; j < STEP; j++) {
        const p = o + j;
        if (p < len) out[p] += a * re * (p < HEAD ? 1 : 1 - (p - HEAD) / HOP);
        a += da;
        const x = re * cr - im * ci;
        im = re * ci + im * cr;
        re = x;
      }
      a = to;
    }
    ph[i] = (ph[i] + w * head + extra) % (2 * Math.PI);
  }
  /* その後 */
  const re = new Float64Array(N),
    im = new Float64Array(N);
  for (let c = head; c - HOP < len; c += HOP) {
    re.fill(0);
    im.fill(0);
    const t = c / MS;
    for (let i = 0; i < n; i++) {
      const a = amp(i, t),
        x = (f[i] * N) / RATE,
        k0 = Math.ceil(x - HALF),
        k1 = Math.min(N / 2 - 1, k0 + 2 * HALF),
        cr = a * Math.cos(ph[i]),
        ci = a * Math.sin(ph[i]);
      let q = (k0 - x + HALF + 1) * FINE;
      for (let k = Math.max(0, k0); k < k1; k++) {
        const z = Math.floor(q),
          g = lobe[z] + (q - z) * (lobe[z + 1] - lobe[z]);
        re[k] += cr * g;
        im[k] -= ci * g;
        q += FINE;
      }
      ph[i] = (ph[i] + (2 * Math.PI * f[i] * HOP) / RATE + jitter(i, t, HOP)) % (2 * Math.PI);
    }
    transform(re, im);
    for (let j = 0; j < 2 * HOP; j++) {
      const p = c - HOP + j;
      if (p < len) out[p] += re[(j - HOP + N) % N] * win[j];
    }
  }
}
