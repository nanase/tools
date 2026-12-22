/** 受信機の IF フィルタ（振幅特性と FIR）。DOM に依存しない */
import { besselI0 } from '@lib/radio/dsp';

/** 振幅特性を近づけるバターワースの次数 */
const IF_ORDER = 4;

/**
 * IF フィルタの振幅特性を返す。セラミックフィルタを、4 次のバターワースの形で近づける。
 * bw は −6 dB の幅（両側）[Hz]、f は中心からの周波数 [Hz]。
 * 4 次は、たとえば −6 dB の幅 6 kHz で ±7.5 kHz が −37 dB、±9 kHz が −43 dB になる（市販の 455 kHz の
 * セラミックフィルタの、6 dB の幅 ±3 kHz・40 dB の幅 ±7.5 kHz 前後という仕様に近い。目安）
 */
export function ifMag(bw: number, f: number): number {
  const fc = bw / 2 / 3 ** (1 / (2 * IF_ORDER));
  return 1 / Math.sqrt(1 + (Math.abs(f) / fc) ** (2 * IF_ORDER));
}

/** IF フィルタの FIR の係数の数 */
export const IF_TAPS = 255;
/** 振幅特性を標本化する点の数（0〜fs/2） */
const IF_POINTS = 1024;
/** 窓のカイザーの β */
const IF_BETA = 6;
/** 覚えておく係数の組の数の上限。超えたら忘れる */
const IF_CACHE_MAX = 200;

const ifCache = new Map<string, Float32Array>();

/**
 * IF フィルタの FIR（標本化周波数 fs、直線位相）を返す。振幅特性を周波数で標本化して、カイザー窓（β = 6）をかける。
 * 幅は 100 Hz に丸め、100 Hz 刻みで覚えておく。中心（0 Hz）の利得は 1
 */
export function ifFir(bw: number, fs: number): Float32Array {
  const rounded = Math.round(bw / 100) * 100,
    key = `${rounded}/${fs}`,
    hit = ifCache.get(key);
  if (hit) return hit;
  /* 0〜fs/2 を IF_POINTS 点で標本化し、余弦の和で逆変換する。
     余弦は回転の漸化式で作る（音声スレッドで条件が変わったときに 1 ms 以内で終わるように） */
  const n = IF_TAPS,
    mid = (n - 1) / 2,
    K = IF_POINTS,
    b0 = besselI0(IF_BETA),
    h = new Float32Array(n),
    mag = new Float64Array(K + 1);
  for (let k = 0; k <= K; k++) mag[k] = ifMag(rounded, (k / K) * (fs / 2));
  for (let i = 0; i <= mid; i++) {
    const t = i - mid,
      w = (Math.PI * t) / K,
      cw = Math.cos(w),
      sw = Math.sin(w);
    let c = 1,
      d = 0,
      a = mag[0] / 2;
    for (let k = 1; k < K; k++) {
      const x = c * cw - d * sw;
      d = c * sw + d * cw;
      c = x;
      a += mag[k] * c;
    }
    a = (a + (mag[K] / 2) * Math.cos(Math.PI * t)) / K;
    h[i] = h[n - 1 - i] = (a * besselI0(IF_BETA * Math.sqrt(Math.max(0, 1 - (t / mid) ** 2)))) / b0;
  }
  let sum = 0;
  for (let i = 0; i < n; i++) sum += h[i];
  for (let i = 0; i < n; i++) h[i] /= sum;
  if (ifCache.size > IF_CACHE_MAX) ifCache.clear();
  ifCache.set(key, h);
  return h;
}
