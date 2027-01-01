/** 1 打の間の面の動きを、音の計算と同じモードの値から取り出す */
import { lcgNr } from '@lib/num/rng';
import { besselJ } from './bessel';
import { ringing } from './cymbal';
import { drumWave } from './drum';
import { RATE } from './fourier';
import { SOUNDS, type SoundId, speed, type Tune } from './kit';
import { type Blow, drumOf, isDrum, plateOf } from './models';

/** 時刻の数・周方向の波の数・半径の刻みの数・時刻の刻み [標本] */
const N = 1600,
  NM = 12,
  NR = 23,
  STEP = 6;
/** シンバルで使うモードの上限 [Hz] */
const TOP = 2400;

/**
 * p[(t * NM + m) * NR + i] が、時刻 t・周方向の波の数 m・半径の刻み i の高さ。
 * 面の高さは、m について cos(m (θ − 叩いた向き)) を掛けて足す
 */
export interface Scan {
  p: Float32Array;
  N: number;
  NM: number;
  NR: number;
  /** 時刻の刻み [s] */
  dt: number;
  max: number;
  /** 振動が最大の 1 割を下回る時刻 [s] */
  end: number;
}

/** hole は面の中心の穴の半径（半径に対する割合） */
export function scan(id: SoundId, at: number, s: number, hole: number, tune: Tune): Scan {
  const z = SOUNDS[id],
    p = new Float32Array(N * NM * NR),
    dt = STEP / RATE,
    blow: Blow = {
      ...tune,
      at,
      v: speed(z, s),
      seed: 3,
      grip: z.grip,
      size: z.size ?? 1,
      ten: (z.ten ?? 1) * tune.ten,
      len: N * dt,
    },
    shape = (m: number, ka: number) =>
      Float64Array.from({ length: NR }, (_, i) => besselJ(m, ka * (hole + ((1 - hole) * i) / (NR - 1)))),
    add = (t: number, m: number, q: number, J: Float64Array) => {
      const o = (t * NM + m) * NR;
      for (let i = 0; i < NR; i++) p[o + i] += q * J[i];
    };
  if (isDrum(z.model)) {
    const [d, mallet, hit] = drumOf(z.model, blow);
    let J: Float64Array[] | undefined;
    drumWave(d, mallet, hit, (i, B) => {
      if (i % STEP) return;
      J ??= Array.from(B.k, (k, j) => shape(B.m[j], k * d.a));
      for (let j = 0; j < B.n; j++) if (B.m[j] < NM && Math.abs(B.q[j]) > 1e-9) add(i / STEP, B.m[j], B.q[j], J[j]);
    });
  } else {
    const [c, hit] = plateOf(z.model, blow),
      { modes, amp, size } = ringing(c, hit, lcgNr(hit.seed));
    modes.forEach(({ f, m, k }, i) => {
      if (f > TOP || m >= NM) return;
      const J = shape(m, k * c.a).map((x) => x * Math.sqrt(k)),
        g = Math.sign(amp[i]) || 1;
      for (let t = 0; t < N; t++) add(t, m, (-g * size(i, t * dt * 1000) * Math.sin(2 * Math.PI * f * t * dt)) / f, J);
    });
  }
  /* 叩いた向きの線の上で、いちばん大きい高さ */
  const top = new Float64Array(N);
  for (let t = 0; t < N; t++)
    for (let i = 0; i < NR; i++) {
      let y = 0;
      for (let m = 0; m < NM; m++) y += p[(t * NM + m) * NR + i];
      top[t] = Math.max(top[t], Math.abs(y));
    }
  const max = Math.max(1e-12, ...top);
  let t = N - 1;
  while (t > 0 && top[t] <= max * 0.1) t--;
  return { p, N, NM, NR, dt, max, end: t * dt };
}
