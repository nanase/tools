/** 振動弁（櫛歯）1 本の計算。先端におもりの付いた片持ち梁の固有振動と、はじいた音 */
import { dbToAmp } from '@lib/num/db';

const E = 2.06e11,
  RHO = 7850,
  TAU = Math.PI * 2;

export interface Tooth {
  /** 長さ・厚み・幅 [m] と、先端のおもり [kg] */
  L: number;
  h: number;
  b: number;
  m: number;
}
export interface Mode {
  f: number;
  /** 梁の形の係数 */
  lam: number;
  /** はじいた直後の、先端の振れに占める割合 */
  tip: number;
  /** 根元の台へ伝わる力の割合（音の大きさ） */
  out: number;
  /** 振幅が 1/e になる時間 [s] */
  tau: number;
}

export type Case = 'none' | 'box';
/** 音色の設定。画面の「音色」の行と同じ単位で持つ（params.ts） */
export interface Tone {
  /** 歯の厚み [mm] */
  thick: number;
  /** ピンが当たる位置。歯の先からの距離 [mm] */
  at: number;
  /** 高い振動の強さ [dB] */
  high: number;
  /** 余韻の長さ [%] */
  ring: number;
  /** うなりの深さ [%] と、1000 Hz の歯でのうなりの速さ [回/秒] */
  beat: number;
  rate: number;
  /** ピンが歯を離す瞬間の音 [dB] */
  click: number;
  /** 箱の大きさ・響きの強さ [%] */
  size: number;
  body: number;
  box: Case;
}
export const TONE: Tone = {
  thick: 0.35,
  at: 0,
  high: 0,
  ring: 100,
  beat: 16,
  rate: 0.9,
  click: 0,
  size: 100,
  body: 100,
  box: 'box',
};

/** 区間を半分に分けていき、low(x) が真から偽に変わる所を求める */
function halve(lo: number, hi: number, low: (x: number) => boolean): number {
  let [a, b] = [lo, hi];
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (low(m)) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
/** 片持ち梁の形。x は 0（根元）〜1（先端） */
export function shape(lam: number, x: number): number {
  const s = (Math.cos(lam) + Math.cosh(lam)) / (Math.sin(lam) + Math.sinh(lam)),
    z = lam * x;
  return Math.cosh(z) - Math.cos(z) - s * (Math.sinh(z) - Math.sin(z));
}
/** おもりの割合 mu のときの固有値を小さい順に n 個 */
function roots(mu: number, n: number): number[] {
  /* cosh で割って大きな値を避ける */
  const g = (l: number): number => 1 / Math.cosh(l) + Math.cos(l) + mu * l * (Math.cos(l) * Math.tanh(l) - Math.sin(l));
  const out: number[] = [];
  let a = 0.2,
    ga = g(a);
  while (out.length < n) {
    const b = a + 0.05,
      gb = g(b);
    if (ga * gb < 0) {
      out.push(halve(a, b, (l) => g(a) * g(l) > 0));
    }
    a = b;
    ga = gb;
  }
  return out;
}
/** 固有振動を低い順に n 個。from はピンが当たる位置（先からの距離 [m]）で、そこを決まった高さまで持ち上げて離す */
export function modes(t: Tooth, n = 4, from = 0): Mode[] {
  const mass = RHO * t.b * t.h * t.L,
    mu = t.m / mass,
    k = t.h * Math.sqrt(E / (12 * RHO));
  const raw = roots(mu, n).map((lam) => {
    const f = (lam * lam * k) / (TAU * t.L * t.L);
    let sum = 0;
    const N = 60;
    for (let i = 0; i <= N; i++) sum += shape(lam, i / N) ** 2 * (i === 0 || i === N ? 0.5 : 1);
    const at = shape(lam, 1),
      push = shape(lam, 1 - from / t.L),
      w = TAU * f,
      M = mass * (sum / N) + t.m * at * at;
    return {
      f,
      lam,
      tip: (at * push) / (M * w * w),
      lift: (push * push) / (M * w * w),
      tau: 0.78 * (900 / (f + 300)) ** 0.85,
    };
  });
  const all = raw.reduce((s, r) => s + r.lift, 0);
  return raw.map(({ lift: _, ...r }) => ({ ...r, tip: r.tip / all, out: (r.tip / all) * (r.f / raw[0].f) ** 1.15 }));
}
/** 音の高さ f [Hz] に合わせた、厚み thick [mm] の歯。低い歯ほど長く、先におもりが付く */
export function toothFor(f: number, thick = TONE.thick): Tooth {
  const h = thick / 1000,
    b = 8.2e-4,
    L0 = 0.0178 * (440 / f) ** 0.2;
  const base = { L: L0, h, b, m: 0 };
  if (modes(base, 1)[0].f <= f) {
    /* おもりなしで低いなら、短くする */
    return { ...base, L: halve(0.004, L0, (L) => modes({ ...base, L }, 1)[0].f > f) };
  }
  return { ...base, m: halve(0, 4e-3, (m) => modes({ ...base, m }, 1)[0].f > f) };
}

/** 木の箱の響き [Hz, 広がり, 強さ] */
const BOX = [
  [285, 7, 1.1],
  [520, 6, 1.5],
  [910, 5, 1.7],
  [1500, 4, 1.3],
  [2400, 3, 0.9],
] as const;
/** 周波数 f の音が、箱と空気へ出る大きさ */
export function radiate(f: number, o: Pick<Tone, 'box' | 'size' | 'body'>): number {
  /* 小さな機械だけでは、低い音ほど空気を押せない */
  const bare = (0.34 * (f / 1000) ** 0.75) / (1 + (f / 5200) ** 2);
  if (o.box === 'none') return bare;
  let s = 0.5;
  /* 箱の板と中の空気は、箱が大きいほど低い音で響く */
  for (const [f1, q, a] of BOX) {
    const f0 = (f1 * 100) / o.size;
    s += a / Math.sqrt(1 + (q * (f / f0 - f0 / f)) ** 2);
  }
  /* 響きの強さは dB の割合で効かせる。0 % で箱なし、100 % で標準の箱と同じになる */
  return bare * ((0.62 * s) / (1 + (f / 4600) ** 2) / bare) ** (o.body / 100);
}
/** 波形の長さの上限 [s] */
const LONGEST = 8;
/** はじいた音の波形。sr は標本化周波数 */
export function render(ms: readonly Mode[], sr: number, o: Tone): Float32Array<ArrayBuffer> {
  /* 箱に付けると、振動が箱へ逃げて少し早く弱まる */
  const slow = (o.ring / 100) * (o.box === 'box' ? 0.86 ** (o.body / 100) : 1),
    full = ms[0].tau * slow * 7.5,
    n = Math.round(Math.min(LONGEST, full) * sr),
    out = new Float32Array(n),
    high = dbToAmp(o.high),
    /* 高さのわずかに違う 2 つの揺れの割合。深さ 100 % で同じ強さになる */
    side = o.beat / (100 + o.beat);
  ms.forEach((m, j) => {
    if (m.f > sr * 0.45) return;
    const tau = m.tau * slow,
      a = m.out * radiate(m.f, o) * 0.32 * (j ? high : 1),
      len = Math.min(n, Math.ceil(tau * 7.5 * sr));
    for (const [d, g] of [
      [0, 1 - side],
      [o.rate / 1000, side],
    ] as const) {
      if (!g) continue;
      const w = (TAU * m.f * (1 + d)) / sr,
        k = 2 * Math.cos(w),
        r = Math.exp(-1 / (tau * sr));
      let y1 = -Math.sin(w + j * 0.7),
        y2 = -Math.sin(2 * w + j * 0.7),
        e = a * g;
      for (let i = 0; i < len; i++) {
        const y = k * y1 - y2;
        y2 = y1;
        y1 = y;
        out[i] += y * e * Math.min(1, i / (sr * 0.0007));
        e *= r;
      }
    }
  });
  /* ピンが歯を離す瞬間の、短い打音 */
  let lp = 0,
    seed = 12345;
  const cn = Math.round(sr * 0.012),
    click = 0.05 * dbToAmp(o.click);
  for (let i = 0; i < cn; i++) {
    seed = (seed * 16807) % 2147483647;
    lp += 0.35 * (seed / 1073741823.5 - 1 - lp);
    out[i] += lp * click * Math.exp(-i / (sr * 0.0022));
  }
  /* 上限の長さで切れる音は、長めに絞って消す */
  const fade = Math.round(full > LONGEST ? n * 0.3 : sr * 0.04);
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return out;
}
const NAMES = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
/** 音の名前。オクターブは付けない */
export const kana = (n: number): string => NAMES[n % 12];
