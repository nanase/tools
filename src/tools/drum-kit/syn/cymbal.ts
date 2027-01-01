/**
 * シンバル: 板の振動の形（モード）を 2,600〜3,900 個足し合わせる。
 * 強く叩くと、大きな揺れのエネルギーが高い振動数へ順に流れる（非線形の板で起きる乱れ）。
 * その流れを帯域ごとに計算し、モードの大きさに使う
 */
import { lcgNr } from '@lib/num/rng';
import { sumBank } from './bank';
import { besselJ } from './bessel';
import { RATE } from './fourier';

/** ls（減り方）の節の周波数 [Hz] */
export const KNOTS = [150, 450, 1000, 2000, 4000, 8000, 16000];
/** モードの上限 [Hz] */
const FMAX = 20000;

export interface Cymbal {
  /** 半径 [m] */
  a: number;
  /** モードの詰まり方 [Hz]: 振動数は C (m + 2n)² のまわりに散らばる */
  C: number;
  /** KNOTS の周波数ごとの減り方 [1/s] */
  ls: number[];
  /** 叩いた直後の、800 Hz より上の弱まり方 [dB/oct] */
  soft: number;
  /** 高い音へ流れる強さ・大きさによる変わり方・振動数による変わり方（どちらもべき） */
  flow: number;
  pow: number;
  fp: number;
  /** 音としての出方: 低い側を絞る境目 [Hz] と傾き [dB/oct] */
  rlo: number;
  tilt: number;
  /** 流れが強いときに位相が乱れる割合 */
  rough: number;
  /** モードごとの大きさと減り方の散らばり（対数の標準偏差）と、大きさの散らばりをならす境目 [Hz] */
  vary: number;
  spread: number;
  even: number;
  /** 椀の部分の広さと、そこで高くなる割合 */
  bell: number;
  dome: number;
  /** 2 枚目の板の、1 枚目に対する高さ（ハイハット） */
  twin?: number;
}
/** 触れ合う 2 枚の減り方（ハイハット）。lossHi は高い揺れほど、lossLo は低い揺れほど大きく効く */
export interface Clamp {
  loss: number;
  lossHi: number;
  lossLo: number;
  /** ぶつかって低い揺れが高い揺れに変わる速さ [1/s] */
  rattle: number;
}
export interface Tap {
  at: number;
  v: number;
  len: number;
  seed: number;
  /** ばちの触れている時間 [s] と、触れる広さ [m] */
  tc: number;
  r: number;
  /** ばちの先が当たる音の大きさと長さ [s] */
  click: number;
  ct: number;
  clamp?: Clamp;
}

function lossAt(ls: readonly number[], f: number): number {
  if (f <= KNOTS[0]) return ls[0];
  for (let k = 1; k < KNOTS.length; k++)
    if (f <= KNOTS[k]) {
      const a = Math.log(KNOTS[k - 1]),
        u = (Math.log(f) - a) / (Math.log(KNOTS[k]) - a);
      return ls[k - 1] * (ls[k] / ls[k - 1]) ** u;
    }
  return ls[KNOTS.length - 1];
}

/** エネルギーの流れを計算する帯域の数と範囲 [Hz] */
export const NB = 44;
const FLO = 60,
  FHI = 20000,
  bandF = (b: number): number => FLO * (FHI / FLO) ** ((b + 0.5) / NB);

/** 板のモード。w・g・h は大きさと減り方の散らばりに使う乱数 */
export interface PlateMode {
  f: number;
  m: number;
  k: number;
  band: number;
  w: number;
  g: number;
  h: number;
}
const plates = new Map<string, PlateMode[]>();
/** 板のモードを振動数の順に並べる。同じ板では、いつも同じ散らばり方にする */
export function modesOf(c: Cymbal): PlateMode[] {
  const key = [c.a, c.C, c.twin ?? 0].join(),
    had = plates.get(key);
  if (had) return had;
  const r = lcgNr(5),
    out: PlateMode[] = [],
    gauss = () => Math.max(-2.6, Math.min(2.6, Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r())));
  for (const pl of c.twin ? [1, c.twin] : [1])
    for (let m = 0; m < 260; m++)
      for (let n = 0; n < 130; n++) {
        if (m + 2 * n < 2) continue;
        const mid = pl * c.C * (m + 2 * n) ** 2,
          f0 = mid * (1 + 0.36 * (r() - 0.5));
        if (mid > FMAX * 1.2) break;
        if (f0 > FMAX) continue;
        const k = ((Math.PI / 2) * (m + 2 * n + 0.5)) / c.a;
        /* 節の直径があるモードは、向きの違う 2 つが少しずれた高さで鳴る */
        for (let s = 0; s < (m ? 2 : 1); s++) {
          const f = f0 * (1 + 0.012 * (r() - 0.5)),
            band = Math.max(0, Math.min(NB - 1, Math.floor((NB * Math.log(f / FLO)) / Math.log(FHI / FLO))));
          if (f > 28) out.push({ f, m, k, band, w: r(), g: gauss(), h: gauss() });
        }
      }
  out.sort((x, y) => x.f - y.f);
  if (plates.size > 6) plates.clear();
  plates.set(key, out);
  return out;
}

/**
 * 1 ms ごとの、帯域のエネルギー env と、上の帯域へ流れ出す割合 rate [1/s]。
 * 流れはエネルギー密度の差に比例し、揺れ全体が大きいほど速い
 */
export function cascade(
  c: Cymbal,
  e0: Float64Array,
  ms: number,
  clamp?: Clamp,
): { env: Float32Array; rate: Float32Array } {
  const env = new Float32Array(ms * NB),
    rate = new Float32Array(ms * NB),
    E = Float64Array.from(e0),
    F = new Float64Array(NB + 1),
    f = Float64Array.from({ length: NB }, (_, b) => bandF(b)),
    wd = f.map((x) => x * (FHI / FLO) ** (0.5 / NB) - x * (FHI / FLO) ** (-0.5 / NB)),
    loss = f.map((x) => {
      const k = x / 1000;
      return 2 * (lossAt(c.ls, x) + (clamp ? clamp.loss + clamp.lossHi * k + clamp.lossLo / Math.max(0.1, k) : 0));
    }),
    /* ハイハットの 2 枚がぶつかって生まれる高い揺れの分け方 */
    HI = 1800,
    hiSum = f.reduce((s, x, b) => s + (x >= HI ? wd[b] / x : 0), 0),
    hi = f.map((x, b) => (x >= HI ? wd[b] / x / hiSum : 0));
  for (let t = 0; t < ms; t++) {
    env.set(E, t * NB);
    const sub = t < 60 ? 4 : t < 250 ? 2 : 1,
      dt = 0.001 / sub;
    for (let s = 0; s < sub; s++) {
      let below = 0;
      for (let b = 0; b < NB - 1; b++) {
        below += E[b];
        const o = t * NB + b,
          speed = c.flow * Math.min(1e4, below ** c.pow) * (f[b] / 1000) ** c.fp,
          q = Math.min((0.3 * E[b]) / dt, (speed * Math.max(0, E[b] / wd[b] - E[b + 1] / wd[b + 1]) * wd[b] * NB) / 40);
        F[b + 1] = q;
        rate[o] = E[b] > 1e-12 ? Math.max(rate[o] * 0.5, q / E[b]) : 0;
      }
      if (clamp) {
        let moved = 0;
        for (let b = 0; b < NB; b++)
          if (f[b] < HI) {
            const d = Math.min(0.2, clamp.rattle * dt) * E[b];
            E[b] -= d;
            moved += d;
          }
        for (let b = 0; b < NB; b++) if (f[b] >= HI) E[b] += moved * hi[b];
      }
      for (let b = 0; b < NB; b++) E[b] = Math.max(0, E[b] + dt * (F[b] - F[b + 1])) * Math.exp(-loss[b] * dt);
    }
  }
  return { env, rate };
}

/** 触れている時間 tc のばちが、振動数 f のモードを動かす割合 */
function push(f: number, tc: number): number {
  const x = 2 * f * tc,
    d = 1 - x * x,
    y = Math.abs(d) < 1e-3 ? Math.PI / 4 : Math.abs(Math.cos((Math.PI * x) / 2) / d);
  return Math.sqrt(y * y + 0.02 / (1 + x ** 4));
}

/** 1 打の間の、モードごとの大きさの決め方 */
export interface Ringing {
  modes: PlateMode[];
  /** 叩いた直後の揺れ（符号つき） */
  amp: Float64Array;
  /** 時刻 t [ms] の i 番のモードの揺れの大きさ。t は端数があってよい（帯域の値は 1 ms ごと） */
  size: (i: number, t: number) => number;
  /** 時刻 t [ms] の、1 ms あたりの位相の乱れ [rad] */
  turn: (i: number, t: number) => number;
  /** 始めの位相 [rad] */
  phase: Float64Array;
  /** 音としての出方 */
  out: Float64Array;
}
export function ringing(c: Cymbal, hit: Tap, r: () => number): Ringing {
  const modes = modesOf(c),
    n = modes.length,
    ms = Math.ceil(Math.round(hit.len * RATE) / (RATE / 1000)) + 1,
    amp = new Float64Array(n),
    E0 = new Float64Array(NB),
    count = new Float64Array(NB),
    dome = hit.at < c.bell ? c.dome : 1;
  modes.forEach(({ f, m, k, band }, i) => {
    /* 強いほど触れる時間が短く、高い音が増える */
    const phi =
      besselJ(m, (k * hit.at * c.a) / dome) *
      Math.sqrt(k) *
      Math.exp(-((k * hit.r) ** 2) / 8) *
      Math.cos(m * 0.7 * r() + (r() - 0.5) * 0.6);
    amp[i] = phi * push(f, hit.tc * hit.v ** -0.2) * hit.v * (f > 800 ? (f / 800) ** (-c.soft / 6.02) : 1);
    E0[band] += amp[i] ** 2;
    count[band]++;
  });
  const { env, rate } = cascade(c, E0, ms, hit.clamp),
    own = new Float64Array(n),
    share = new Float64Array(n),
    out = new Float64Array(n),
    decay = new Float64Array(n),
    phase = new Float64Array(n);
  /* own は叩いて直接受け取った分の割合。流れてきた分 share は、叩いた場所によらずどのモードにも分かれる */
  modes.forEach(({ f, band, w, g, h }, i) => {
    const vary = c.vary / Math.sqrt(1 + (f / c.even) ** 2);
    own[i] = E0[band] > 0 ? amp[i] ** 2 / E0[band] : 0;
    share[i] = ((0.25 + 1.5 * w) * Math.exp(vary * g - (vary * vary) / 2)) / Math.max(1, count[band]);
    out[i] = (amp[i] < 0 ? -1 : 1) * (1 / Math.sqrt(1 + (c.rlo / f) ** 4)) * (f / 1000) ** (c.tilt / 6.02);
    decay[i] = -lossAt(c.ls, f) * (Math.exp(c.spread * h) - 1) * 0.001;
    phase[i] = 6.2832 * r();
  });
  /* 帯域のエネルギーのうち、叩いて直接受け取ったままの割合 */
  const keep = new Float32Array(ms * NB),
    rough = new Float32Array(ms * NB);
  for (let b = 0; b < NB; b++) {
    let k = E0[b];
    for (let t = 0; t < ms; t++) {
      const o = t * NB + b;
      keep[o] = env[o] > 0 ? Math.min(1, k / env[o]) : 0;
      rough[o] = c.rough * Math.sqrt(rate[o] * 0.001);
      k *= Math.exp(-0.001 * rate[o]);
      if (t + 1 < ms) k *= Math.min(1, env[o + NB] / Math.max(1e-30, env[o]));
    }
  }
  const slot = (i: number, t: number) => Math.min(ms - 1, t | 0) * NB + modes[i].band;
  return {
    modes,
    amp,
    size: (i, t) => {
      const o = slot(i, t);
      return Math.sqrt(env[o] * (own[i] * keep[o] + share[i] * (1 - keep[o]))) * Math.exp(decay[i] * t);
    },
    turn: (i, t) => rough[slot(i, t)],
    phase,
    out,
  };
}

/** 1 打の波形（大きさは kit.ts がそろえる） */
export function cymbalWave(c: Cymbal, hit: Tap): Float32Array {
  const out = new Float32Array(Math.round(hit.len * RATE)),
    r = lcgNr(hit.seed),
    { modes, size, turn, phase, out: gain } = ringing(c, hit, r);
  sumBank(
    out,
    Float64Array.from(modes, (m) => m.f),
    phase,
    (i, t) => size(i, t) * gain[i],
    turn,
    r,
  );
  /* ばちの先が当たる短い音 */
  let l = 0;
  for (let i = 0; i < Math.min(out.length, 0.05 * RATE); i++) {
    const x = r() * 2 - 1;
    l += 0.5 * (x - l);
    out[i] += hit.click * hit.v ** 1.2 * (x - l) * Math.exp(-i / (hit.ct * RATE)) * Math.min(1, i / 5);
  }
  return out;
}
