/** 形を波形と倍音にし、帯域を限った表を作る。表は worklet.ts が読んで鳴らす */
import { fftArrays } from '@lib/dsp/fft';
import { baseOf, type Form, roundOf } from './form';

/** 1 周期の点の数 */
export const N = 4096;
/** 表の段の数。段 k は倍音を 512 >> k 本まで含む */
export const LEVELS = 10;

/** ワークレットへ渡す表 */
export interface Table {
  mips: Float32Array[];
  /** 大きさをそろえる倍率 */
  g: number;
}
export interface Wave {
  /** 1 周期の形（−1〜1） */
  y: Float32Array;
  /** 倍音の振幅。基音を 1 とし、0 番は使わない */
  h: Float64Array;
  table: Table;
}

/** 高い倍音ほど強く減らす。round が 1 で、ほぼ基音だけになる。最大を 1 にそろえて返す */
function soften(y: Float32Array, round: number): Float32Array {
  const n = y.length,
    re = Float64Array.from(y),
    im = new Float64Array(n),
    s = (round * 1.35) ** 2 / 2;
  fftArrays(re, im);
  re[0] = im[0] = 0;
  for (let i = 1; i < n; i++) {
    const k = Math.min(i, n - i),
      w = Math.exp(-(k * k - 1) * s);
    re[i] *= w;
    im[i] *= w;
  }
  fftArrays(re, im, true);
  const top = re.reduce((a, v) => Math.max(a, Math.abs(v)), 1e-9);
  return Float32Array.from(re, (v) => v / top);
}

/** 形を n 点（2 の累乗）の波形にする。角を丸めてから段をつける */
export function shapeOf(s: Form, n = N): Float32Array {
  const f = baseOf(s),
    round = roundOf(s),
    m = s.steps - 1;
  let y: Float32Array = Float32Array.from({ length: n }, (_, i) => f(i / n));
  if (round > 0) y = soften(y, round);
  return m > 0 ? y.map((v) => (Math.round(((v + 1) / 2) * m) / m) * 2 - 1) : y;
}

/** A 特性の振幅の倍率（IEC 61672-1。1 kHz で 1） */
export function aWeight(f: number): number {
  const q = f * f;
  return (
    (1.2589 * 12194 ** 2 * q * q) /
    ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2))
  );
}

/** 鳴らす波形を作る。f は大きさをそろえるときの音の高さ [Hz] */
export function waveOf(s: Form, f: number): Wave {
  const y = shapeOf(s),
    re = Float64Array.from(y),
    im = new Float64Array(N),
    amp = new Float64Array(513);
  fftArrays(re, im);
  let power = 0;
  for (let k = 1; k <= 512; k++) {
    amp[k] = (2 * Math.hypot(re[k], im[k])) / N;
    if (k * f < 18000) power += (amp[k] * aWeight(k * f)) ** 2 / 2;
  }
  const upTo = (max: number): Float32Array => {
    const a = new Float64Array(N),
      b = new Float64Array(N);
    for (let k = 1; k <= max; k++) {
      /* 打ち切りの揺れを抑えるため、上の 1/4 をなだらかに落とす */
      const t = max < 4 ? 0 : Math.max(0, (k / max - 0.75) * 4),
        w = 0.5 + 0.5 * Math.cos(Math.PI * t);
      for (const i of [k, N - k]) {
        a[i] = re[i] * w;
        b[i] = im[i] * w;
      }
    }
    fftArrays(a, b, true);
    return Float32Array.from(a, (v) => v / N);
  };
  return {
    y,
    h: amp.map((v) => v / (amp[1] || 1e-9)),
    table: {
      mips: Array.from({ length: LEVELS }, (_, k) => upTo(512 >> k)),
      /* A 特性の実効値でそろえる。低い音は倍率が大きくなるので、割れない大きさで止める */
      g: Math.min(0.66, 0.08 / Math.sqrt(power + 1e-12)),
    },
  };
}

/** 小さな波形の絵の path。幅 w・高さ h に cyc 周期分を描く。ph は左端の位相 */
export function wavePath(y: ArrayLike<number>, w: number, h: number, cyc: number, ph: number): string {
  const n = Math.round(72 * cyc);
  let d = '',
    last = Number.NaN;
  for (let i = 0; i <= n; i++) {
    const v = y[Math.floor(((i / 72 + ph) % 1) * y.length)],
      py = (h / 2 - (v * h) / 2).toFixed(2);
    /* 急な飛びは縦の線にする */
    if (Math.abs(v - last) > 0.45) d += `V${py}`;
    d += `${i ? 'L' : 'M'}${((i / n) * w).toFixed(2)} ${py}`;
    last = v;
  }
  return d;
}
