/** 箱の特性を音に当てる計算。鳴らすためのインパルス応答と、図に出す短い時間の動き */
import { fft, fftArrays, plan } from '@lib/dsp/fft';
import { cdiv, cmul, type Pair } from '@lib/num/complex-pair';
import { type Box, type State, solve } from './model';

/** インパルス応答の長さ [サンプル] */
export const TAPS = 8192;
/** 応答の前に置く遅れ [サンプル]。高い音を打ち切ったために前へ出る揺れを、この中に収める */
const LEAD = 48,
  /** 応答の終わりを 0 へ下げる長さ [サンプル] */
  TAIL = 1024,
  ONE: Pair = [1, 0];

/** 箱のインパルス応答。中音の大きさを 1 とする */
export function impulse(box: Box, sr: number): Float32Array<ArrayBuffer> {
  const re = new Float64Array(TAPS),
    im = new Float64Array(TAPS);
  for (let k = 1; k <= TAPS / 2; k++) {
    const f = (k * sr) / TAPS,
      a = (-2 * Math.PI * k * LEAD) / TAPS,
      /* 標本化周波数の半分の手前で、なめらかに切る */
      w = f > sr * 0.42 ? Math.cos(((f - sr * 0.42) / (sr * 0.08)) * (Math.PI / 2)) ** 2 : 1,
      [x, y] = cmul(solve(box, f).out, [Math.cos(a) * w, Math.sin(a) * w]);
    re[k] = x;
    if (k === TAPS / 2) break;
    im[k] = y;
    re[TAPS - k] = x;
    im[TAPS - k] = -y;
  }
  fftArrays(re, im, true);
  return Float32Array.from(re, (v, i) => (v / TAPS) * Math.min(1, (TAPS - i) / TAIL));
}

/** 短い時間の動き。どれも時刻の順に並ぶ */
export interface Snap {
  /** サンプリング間隔 [s] */
  dt: number;
  n: number;
  /** コーンの動き [m] */
  x: Float32Array;
  /** ポートから出る空気の量 [m³] */
  port: Float32Array;
  /** 箱の中の圧力 [Pa] */
  p: Float32Array;
  /** 電流 [A] */
  i: Float32Array;
}
/** 図に表示する部分の長さ [サンプル] */
const SPAN = 3072,
  /** 最初をなめらかに立ち上げる長さ [サンプル] */
  RISE = 2048;

/** 音 buf の最後の部分を入力にした、コーンと空気の動き。cut は図に出す高さの上限 [Hz]。無音なら null */
export function motionOf(buf: Float32Array, sr: number, box: Box, cut = 160): Snap | null {
  if (!buf.some((v) => Math.abs(v) > 1e-4)) return null;
  const M = buf.length,
    pl = plan(M);
  for (let i = 0; i < M; i++) {
    pl.re[i] = buf[i] * Math.min(1, i / RISE);
    pl.im[i] = 0;
  }
  fft(pl);
  const top = Math.min(M / 2, Math.ceil((1200 * M) / sr)),
    bins: { k: number; s: State; v: Pair }[] = [];
  for (let k = 1; k < top; k++) {
    const f = (k * sr) / M,
      r = f / cut,
      lp = cdiv(ONE, [1 - r * r, Math.SQRT2 * r]);
    bins.push({ k, s: solve(box, f), v: cmul(cmul(lp, lp), [pl.re[k], pl.im[k]]) });
  }
  const wave = (of: (s: State) => Pair): Float32Array => {
    pl.re.fill(0);
    pl.im.fill(0);
    /* 正の周波数だけを共役にして変換し、実部を 2 倍する */
    for (const { k, s, v } of bins) {
      const [x, y] = cmul(of(s), v);
      pl.re[k] = x;
      pl.im[k] = -y;
    }
    fft(pl);
    return Float32Array.from({ length: SPAN }, (_, i) => (2 * pl.re[M - SPAN + i]) / M);
  };
  return {
    dt: 1 / sr,
    n: SPAN,
    x: wave((s) => s.x),
    port: wave((s) => s.port),
    p: wave((s) => s.p),
    i: wave((s) => s.i),
  };
}
