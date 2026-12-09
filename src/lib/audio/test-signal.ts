/** 試し聴き用の音源（DOM に依存しない）: 正弦波・のこぎり波・減衰音・スイープ。PCM と ADPCM のページが使う */

const TAU = 2 * Math.PI;

/* ---------- 音源（どれも振幅の最大が 1。周期の音は長さに周期が整数回入るように周波数を丸める） ---------- */
const roundF = (f: number, dur: number) => Math.max(1, Math.round(f * dur)) / dur;
export function sine(f: number, F: number, dur: number): Float32Array {
  const n = Math.round(F * dur),
    w = (TAU * roundF(f, dur)) / F,
    x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin(w * i);
  return x;
}
/** のこぎり波（20 kHz までの倍音の和） */
export function saw(f: number, F: number, dur: number): Float32Array {
  const n = Math.round(F * dur),
    q = roundF(f, dur),
    H = Math.max(1, Math.floor(Math.min(20000, F / 2 - 1) / q)),
    x = new Float64Array(n);
  for (let h = 1; h <= H; h++) {
    const w = (TAU * q * h) / F,
      a = 1 / h,
      /* 漸化式で正弦を進める（倍音ごとに Math.sin を呼ぶと重い） */
      k = 2 * Math.cos(w);
    let s1 = 0,
      s2 = -Math.sin(w);
    for (let i = 0; i < n; i++) {
      const v = s1;
      x[i] += a * v;
      s1 = k * s1 - s2;
      s2 = v;
    }
  }
  return peak1(x);
}
/** 減衰音（440 Hz。1 秒で 20 dB 下がる） */
export function decay(F: number, dur: number): Float32Array {
  const n = Math.round(F * dur),
    x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / F;
    x[i] = Math.sin(TAU * 440 * t) * 10 ** -t * Math.min(1, t / 0.002);
  }
  return x;
}
/** スイープ（100 Hz〜20 kHz の対数掃引） */
export function sweep(F: number, dur: number): Float32Array {
  const n = Math.round(F * dur),
    f0 = 100,
    f1 = Math.min(20000, F / 2 - 1),
    k = Math.log(f1 / f0) / dur,
    x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / F;
    x[i] = Math.sin(TAU * (f0 / k) * (Math.exp(k * t) - 1)) * Math.min(1, t / 0.01, (dur - t) / 0.01);
  }
  return x;
}
function peak1(x: ArrayLike<number>): Float32Array {
  let m = 1e-9;
  for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  const o = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) o[i] = x[i] / m;
  return o;
}
export const normalize = peak1;
