/**
 * ピアノ 1 台のモデルと、打鍵 1 回の振動モード（DOM に依存しない）。
 * 弦は硬い弦のモード、ハンマーとの衝突は hammer.ts、駒での結合は lib/acoustics/eig.ts（同じ鍵のユニゾンの弦と、
 * ダンパーが上がっていて部分音の近い他の鍵の弦）、響板は有限要素法で求めたモードの表（board-data.ts）。
 * STRING_TOP より低い部分音は、響板とまとめて動かす計算（low.ts）へ始めの値を渡す
 */

import { coupled, csqrt, cvec, project } from '@lib/acoustics/eig';
import { bassW, type Partial1, phantoms } from './bass';
import type { BoardData } from './board-data';
import type { Variation } from './board-vary';
import { type LoadedBridge, loadedBridge } from './bridge';
import { type Contact, type HammerSpec, type StruckString, strike, WATCH } from './hammer';
import { STRING_TOP } from './low';
import {
  etaOf,
  inharm,
  KEY_HI,
  KEY_LO,
  KEYS,
  type KeyString,
  keyString,
  keyTable,
  type PianoType,
  tuning,
} from './strings';

/** 計算する弦のモードの上限（数と周波数 [Hz]） */
const N_MAX = 260,
  F_MAX = 12000;
/** 水平の偏波: 駒のアドミタンスの比、ハンマーが与える振幅の比、響板へ伝わる力の比、ダンパーの効きの比（概数） */
const YH = 0.3,
  HZ_AMP = 0.12,
  HZ_RAD = 0.3,
  HZ_DAMP = 0.3;
/**
 * 低音の弦の「残る成分」: ハンマーの力のうち水平の偏波へ分かれる割合と、部分音ごとのばらつきの幅 [dB]、
 * 垂直との周波数の差 [Hz]（700 Hz での最小と幅、周波数の指数）、ダンパーの効きの比。録音の 1 本弦の部分音は、
 * 速く減る成分と、それより 6〜10 dB 小さく長く残る成分に分かれ、0.1〜0.4 Hz の差でゆっくり揺らぐ
 */
const SLOW_AMP = 0.105,
  SLOW_DB = 8,
  SLOW_DF = [0.15, 0.25, 0.6],
  SLOW_DAMP = 0.8;
/** ハンマーの当たり方のむら（弦ごとの振幅のばらつきの幅）と、鍵ごとの倍率（[鍵, log10]） */
const IRREG = 0.1,
  IRREG_LOG: readonly [number, number][] = [
    [72, 0.2],
    [88, 0.2],
    [96, 0.5],
    [108, 0.5],
  ];
/** 駒の端での弦の損失の倍率（音にならずに失われる分。[鍵, log10]）。高い鍵の減り方を実物の単音に合わせた */
const END_LOG: readonly [number, number][] = [
  [84, 0],
  [90, 0.5],
  [96, 0.33],
  [108, -0.15],
];
export const endLoss = (key: number): number => keyTable(END_LOG, key);
/** ユニゾンの調律のずれの、鍵ごとの倍率（[鍵, log10]）。高い鍵のうなりの速さを実物の単音に合わせた */
const UNISON_LOG: readonly [number, number][] = [
  [66, 0],
  [78, 0.32],
  [90, 0.43],
  [96, 0.55],
  [108, 0.4],
];
/**
 * ユニゾンの弦ごとの非調和性係数のばらつきの幅（比）。弦の寸法がわずかに違うとする。すべての弦の非調和性が
 * 同じだと、調律のずれで生じるうなりの速さが部分音の周波数に比例してそろい、フランジャーのように動く
 * うねりに聞こえる。ばらつかせると部分音ごとのうなりの速さがそろわなくなる（強打の聴き比べで選んだ値）
 */
const B_VAR = 0.02;
/** 共鳴する弦を探す幅 [Hz]、部分音ごとの数の上限 */
const SYM_BW = 2.5,
  SYM_N = 3;
/** 共鳴を調べる部分音の上限 [Hz] */
const SYM_FMAX = 5000;
/** ダンパーのない鍵の下限（これより上はダンパーがない） */
export const NO_DAMPER = 90;

export interface PianoSpec {
  type: PianoType;
  /** A4 の周波数 [Hz]・ストレッチ調律・ユニゾンの調律のずれの幅 [セント] */
  a4: number;
  stretch: boolean;
  unison: number;
  /** ハンマーの硬さの倍率（整音） */
  hard: number;
  /** 響板の厚さと木材（省くと標準） */
  board?: Variation;
}

/** 鍵 1 つぶんの、ユニゾンの弦ごとの部分音（弦だけ） */
export interface KeyModes {
  s: KeyString;
  /** 弦ごとの f1 のずれ [セント] */
  cents: number[];
  /** 部分音の数 */
  N: number;
  /** 弦 j の部分音 n の角周波数 [rad/s]（w[j][n − 1]）と減衰率 [1/s] */
  w: Float64Array[];
  sg: Float64Array[];
  /** 部分音ごとの駒のアドミタンス（実部・虚部） [s/kg] */
  yr: Float64Array;
  yi: Float64Array;
  /** 打つ点（端から） [m] */
  x0: number;
}

export interface Piano {
  spec: PianoSpec;
  f1: Float64Array;
  keys: KeyModes[];
  board: BoardData;
  /** 共鳴を探す表: 部分音の周波数で並べた (周波数, 鍵, 弦, 部分音) */
  sym: { f: Float64Array; key: Int16Array; j: Int8Array; n: Int16Array };
}

/** 約 1 kHz より上の音で駒のアドミタンスを求めるときの、響板のモードの損失係数（実測の平均。Ege・Boutillon・Rébillat 2013） */
const ETA_BRIDGE = 0.02;
/**
 * 鍵 a と b（0 から）の駒の間のアドミタンス [s/kg]（角周波数 w）。a = b なら駆動点の値。
 * モードの表の上の端に近い所は、その手前の値でつなぐ。eta はモードごとの損失係数（図と計算結果では表の値を渡す）
 */
export function bridgeAdmittance(
  B: BoardData,
  a: number,
  b: number,
  w: number,
  eta?: ArrayLike<number>,
): [number, number] {
  const { f, n } = B,
    u = Math.min(w, 2 * Math.PI * f[n - 1] * 0.85),
    A = B.pb[a],
    D = B.pb[b];
  let re = 0,
    im = 0;
  for (let m = 0; m < n; m++) {
    const w2 = (2 * Math.PI * f[m]) ** 2,
      x = w2 - u * u,
      y = w2 * (eta ? eta[m] : ETA_BRIDGE),
      g = (A[m] * D[m] * u) / (x * x + y * y);
    re += g * y;
    im += g * x;
  }
  return [re, im];
}

/**
 * 打つ点の比（弦長に対する）。Engelbrecht・Mägi・Stulov (1999) の中型グランドの表の L/a（低音から F4 まで約 8.1、
 * そこから A4 で 9.0、C6 で 14.05、C7 で 18.4、C8 で 22.7）を補間する
 */
const STRIKE_LA: readonly [number, number][] = [
  [21, 8.05],
  [65, 8.17],
  [69, 9.01],
  [72, 9.65],
  [84, 14.05],
  [96, 18.37],
  [108, 22.73],
];
export function strikeRatio(key: number): number {
  let i = 0;
  while (i < STRIKE_LA.length - 2 && key > STRIKE_LA[i + 1][0]) i++;
  const [k0, a0] = STRIKE_LA[i],
    [k1, a1] = STRIKE_LA[i + 1];
  return 1 / (a0 + ((a1 - a0) * (key - k0)) / (k1 - k0));
}

/** 決まった乱数（鍵と弦ごと） */
const hash = (a: number, b: number) => {
  let x = Math.imul(a * 73856093 + b * 19349663, 0x9e3779b1) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
};

/** ユニゾンの弦ごとの f1 のずれ [セント]（幅 u の中に、決まった乱数で置く。平均は 0） */
function unisonCents(key: number, ns: number, u: number): number[] {
  if (ns === 1) return [0];
  const c = Array.from({ length: ns }, (_, j) => (j / (ns - 1) - 0.5) * u * (0.6 + 0.8 * hash(key, j)));
  const m = c.reduce((a, b) => a + b, 0) / ns;
  return c.map((x) => x - m);
}

export function makePiano(spec: PianoSpec, board: BoardData, fs: number): Piano {
  const f1 = tuning(spec.type, spec.a4, spec.stretch),
    fmax = Math.min(F_MAX, 0.45 * fs),
    keys: KeyModes[] = [];
  for (let k = KEY_LO; k <= KEY_HI; k++) {
    const s = keyString(k, spec.type, f1[k - KEY_LO]),
      B = inharm(s),
      f0 = Math.sqrt(s.T / s.mu) / (2 * s.L),
      cents = unisonCents(k, s.ns, spec.unison * keyTable(UNISON_LOG, k));
    let N = 0;
    while (N < N_MAX && (N + 1) * f0 * Math.sqrt(1 + B * (N + 1) ** 2) < fmax) N++;
    const w: Float64Array[] = [],
      sg: Float64Array[] = [];
    for (let j = 0; j < s.ns; j++) {
      const r = 2 ** (cents[j] / 1200),
        /* 弦ごとの非調和性（第 1 部分音の高さは変えない） */
        Bj = s.ns > 1 ? B * (1 + B_VAR * (2 * hash(k + 500, j) - 1)) : B,
        wj = new Float64Array(N),
        sj = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const n = i + 1,
          f = n * f0 * r * Math.sqrt(((1 + Bj * n * n) / (1 + Bj)) * (1 + B));
        wj[i] = 2 * Math.PI * f;
        sj[i] = (etaOf(s, n, f) * wj[i]) / 2;
      }
      w.push(wj);
      sg.push(sj);
    }
    const yr = new Float64Array(N),
      yi = new Float64Array(N);
    for (let i = 0; i < N; i++) [yr[i], yi[i]] = bridgeAdmittance(board, k - KEY_LO, k - KEY_LO, w[0][i]);
    keys.push({ s, cents, N, w, sg, yr, yi, x0: strikeRatio(k) * s.L });
  }
  /* 共鳴を探す表 */
  const items: [number, number, number, number][] = [];
  keys.forEach((km, ki) => {
    for (let j = 0; j < km.s.ns; j++)
      for (let i = 0; i < km.N; i++) {
        const f = km.w[j][i] / (2 * Math.PI);
        if (f > SYM_FMAX + SYM_BW) break;
        items.push([f, ki + KEY_LO, j, i + 1]);
      }
  });
  items.sort((a, b) => a[0] - b[0]);
  const sym = {
    f: Float64Array.from(items, (x) => x[0]),
    key: Int16Array.from(items, (x) => x[1]),
    j: Int8Array.from(items, (x) => x[2]),
    n: Int16Array.from(items, (x) => x[3]),
  };
  return { spec, f1, keys, board, sym };
}

/* ---------- ハンマー ---------- */
/**
 * 弦に当たるフェルトの硬さの補正（log10 の倍率、[鍵, 値]）。Stulov の近似式は平らな面や 1 本の弦を打って求めた
 * ハンマー全体の硬さで、2〜3 本の弦を打つ中音・高音では、1 本あたりのフェルトが硬すぎる（2 m/s で打ったときの
 * フェルトの最大の圧縮が 0.31 mm になる）。柳沢・中村 (1984) が実際に弦を打って測った圧縮（2 m/s で A0 0.55 mm、
 * A3 0.62 mm、A4 0.75 mm、A5 0.7 mm）になるように、コンサートグランドの弦で鍵ごとに求めた倍率（アップライトでも
 * ほぼ同じ）。合わせたあとの接触時間（A3 2.7 ms、A4 2.2 ms、A5 1.6 ms）も、同じ測定（2.6・1.9・1.6 ms）に合う。
 * A5 より上は測定がないので A5 の値のまま
 */
const FELT_LOG: readonly [number, number][] = [
  [21, 0.04],
  [27, -0.21],
  [33, -0.59],
  [39, -0.82],
  [45, -1.01],
  [51, -1.22],
  [57, -1.3],
  [63, -1.54],
  [69, -1.76],
  [75, -1.72],
  [81, -1.68],
];
/**
 * 実物の単音に合わせる、フェルトの硬さの補正（log10 の倍率、[鍵, 値]）。上の補正だけでは倍音の強さが実物と合わない
 * ので、2 台のピアノ（Steinway B・Yamaha C5）の単音の、強さ 3 段階の倍音の分布に合わせた。鍵ごとに別々に合わせると
 * 隣の鍵で大きく違う値になる（録音の 1 音ごとの癖を拾う）ので、鍵盤の上で滑らかな補正にしている
 */
const TONE_LOG: readonly [number, number][] = [
  [21, -0.69],
  [33, -0.25],
  [45, 0.08],
  [57, 0.16],
  [66, 0],
  [75, -0.25],
  [84, -0.16],
  [93, 0.39],
  [102, 0.91],
  [108, 1.19],
];

/**
 * 鍵ごとのハンマー（Stulov の鍵盤全体の近似式。n は鍵の番号 1〜88）: 質量 m = 11.074 − 0.074n + 0.0001n² [g]、
 * 指数 p = 3.7 + 0.015n、硬さ Q₀ = 183 e^{0.045n} [N/mm^p]（弦に当たるときの補正 FELT_LOG と、実物の単音に合わせる補正 TONE_LOG を掛ける）、
 * ヒステリシス α = 248 + 1.83n − 0.055n² [µs]（高音で負になるので 30 µs を下限とする）。hard は硬さに掛ける
 * 倍率（整音）。幅は概数
 */
export function hammerOf(key: number, hard = 1): Omit<HammerSpec, 'v'> {
  const n = key - KEY_LO + 1,
    p = 3.7 + 0.015 * n;
  return {
    m: (11.074 - 0.074 * n + 0.0001 * n * n) * 1e-3,
    p,
    K: 183 * Math.exp(0.045 * n) * keyTable(FELT_LOG, key) * keyTable(TONE_LOG, key) * hard * 1000 ** p,
    alpha: Math.max(30, 248 + 1.83 * n - 0.055 * n * n) * 1e-6,
    w: (10 - (6 * (n - 1)) / 87) * 1e-3,
  };
}

/** 打鍵の指定 */
export interface StrikeSpec {
  key: number;
  /** ハンマーの速さ [m/s] */
  v: number;
  /** ソフトペダル（ユニゾンの 1 本を打たない） */
  soft: boolean;
  /** ダンパーが上がっている鍵（共鳴できる弦） */
  free: (key: number) => boolean;
  /** 表示用の弦の揺れも求める */
  view?: boolean;
}

/** 響板とまとめて動かす低い部分音の、打った時刻での値: 弦 j・部分音 n（0 から）の駒の力の複素振幅 [N] */
export interface LowPart {
  j: number;
  n: number;
  /** 角周波数 [rad/s]・減衰率 [1/s]（駒へ逃げる分も入れた見積もり） */
  w: number;
  s: number;
  fr: number;
  fi: number;
}

/** 打鍵 1 回の結果（AudioWorklet へ送れる形） */
export interface StrikeMsg {
  key: number;
  /** モードの数 */
  N: number;
  /** 角周波数 [rad/s]・減衰率 [1/s]・駒の力の複素振幅（打った時刻での値） [N] */
  w: Float64Array;
  s: Float64Array;
  fr: Float64Array;
  fi: Float64Array;
  /** モードの持ち主の鍵（ダンパーで止める相手）と、ダンパーが触れたときに増える減衰率 [1/s] */
  own: Int16Array;
  sd: Float64Array;
  /** 衝突の間の、自由振動からのずれの力 [N]（打った時刻から） */
  att: Float32Array;
  /** 低い部分音（w・s などの列には入れない） */
  low: LowPart[];
}

/** 表示用: 弦（その鍵の 1 本目）の変位の部分音ごとの成分（固有モードの和） */
export interface StringView {
  key: number;
  L: number;
  x0: number;
  /**
   * 部分音 n の成分: 固有モードごとの複素振幅 [m] と複素角周波数、モードの持ち主の鍵（そのダンパーが下りると
   * 止まる）
   */
  parts: { n: number; ar: number[]; ai: number[]; lr: number[]; li: number[]; own: number[] }[];
  /** 共鳴する弦（打った鍵のほかの、ダンパーが上がっている鍵の弦。初めは止まっていて、駒を通して揺れ始める） */
  sym?: StringView[];
}

export interface Strike {
  msg: StrikeMsg;
  view: StringView;
  contact: Contact;
  hammer: HammerSpec;
  /** 打った弦の数 */
  struck: number;
}

/**
 * ダンパーで止まる時間: 鍵と、第 1 部分音の T60 [s]。間は鍵の番号に対して対数でつなぎ、C5 から上は同じ値にする。
 * G2・G3 は Lehtonen・Askenfelt・Välimäki 2009 の実測から取った概数、A0 はそれを延ばした値。G3 より上は測定がなく、
 * 短い音の聴き比べをもとに決めた
 */
const DAMP_T60: readonly (readonly [number, number])[] = [
  [21, 1.5],
  [43, 0.75],
  [55, 0.45],
  [59, 0.415],
  [72, 0.55],
];
/** 鍵 key のダンパーで止まる時間（第 1 部分音の T60 [s]） */
function dampT60(key: number): number {
  const i = DAMP_T60.findIndex(([k]) => k >= key);
  if (i < 0) return DAMP_T60[DAMP_T60.length - 1][1];
  if (i === 0) return DAMP_T60[0][1];
  const [k0, a] = DAMP_T60[i - 1],
    [k1, b] = DAMP_T60[i];
  return a * (b / a) ** ((key - k0) / (k1 - k0));
}
/**
 * ダンパーが触れたときに増える減衰率 [1/s]（部分音 n）。第 1 部分音は DAMP_T60 の時間で止まる。
 * フェルトは弦長の 0.12〜0.18 の区間を押さえるとし、その区間での sin²(nπx/L) の平均で、第 1 部分音との比を決める
 * （区間の中に節がある部分音は止まりにくい。Bank 2000 の 7 次ごとの部分音）。部分音の番号による傾きは付けない。
 * pol は偏波の重み（ダンパーは主に垂直の振動を止める）
 */
export function damperRate(km: KeyModes, n: number, pol = 1): number {
  const key = km.s.key;
  if (key >= NO_DAMPER) return 0;
  const a = 0.12,
    b = 0.18,
    grip = (q: number): number => {
      const k = 2 * q * Math.PI;
      return 0.15 + 1.7 * (0.5 - (Math.sin(k * b) - Math.sin(k * a)) / (2 * k * (b - a)));
    };
  return (pol * (Math.log(1000) / dampT60(key)) * grip(n)) / grip(1);
}

/**
 * 鍵を打つ。ハンマーの衝突を解き、離れたあとの弦のモードを、駒で結合したモードに分ける。
 * 垂直の偏波は、ダンパーが上がっていて部分音が近いほかの弦も含めて結合を解く（共鳴）。
 * known は、同じ鍵・速さ・ソフトペダルで前に解いた衝突（あれば解き直さない）
 */
export function strikeKey(P: Piano, sp: StrikeSpec, fs: number, known?: Contact): Strike {
  const ki = sp.key - KEY_LO,
    km = P.keys[ki],
    s = km.s,
    N = km.N,
    hs: HammerSpec = { ...hammerOf(sp.key, P.spec.hard * (sp.soft ? 0.75 : 1)), v: sp.v },
    /* 打つ弦（ソフトペダルなら 3 本弦は 2 本、2 本弦は 1 本） */
    struck = Array.from({ length: s.ns }, (_, j) => !(sp.soft && s.ns > 1 && j === s.ns - 1)),
    nStruck = struck.filter(Boolean).length,
    st: StruckString = { L: s.L, mu: s.mu, T: s.T, ns: nStruck, x0: km.x0, w: km.w[0], s: km.sg[0] },
    ct = known ?? strike(st, hs, fs),
    g = s.T / s.L,
    /* ct.fb の最後のサンプルが、ハンマーが離れたあとの q・dq の時刻 */
    T1 = (ct.n1 - 1) / fs;
  const out = newModes(),
    { W, S, FR, FI, OWN, SD } = out;
  const view: StringView = { key: sp.key, L: s.L, x0: km.x0, parts: [] },
    symView = new Map<number, StringView>();
  const low = bassW(sp.key),
    loss = endLoss(sp.key),
    irreg = IRREG * keyTable(IRREG_LOG, sp.key),
    lows: (LowPart & { own: number })[] = [],
    /* 偏波（垂直・水平）ごとの、部分音の最も大きいモード（ファントム部分音のもと） */
    pol: (Partial1 | undefined)[][] = [[], []];
  /* 表示の弦の揺れは、低い側の音の計算と同じ条件の駒で求める */
  const bridge = sp.view ? loadedBridge(P) : null;
  bridge?.damp((k) => k === ki || sp.free(k + KEY_LO));
  const biggest = (a: number, b: number): Partial1 | undefined => {
    let q = -1,
      top = 0;
    for (let m = a; m < b; m++) {
      const h = Math.hypot(FR[m], FI[m]);
      if (OWN[m] === sp.key && h > top) {
        top = h;
        q = m;
      }
    }
    return q < 0 ? undefined : { w: W[q], s: S[q], fr: FR[q], fi: FI[q], sd: SD[q] };
  };
  /* 打った弦の部分音の、ハンマーが離れた時刻の駒の力の複素振幅 F = T (nπ/L) (−1)^{n+1} A */
  for (let i = 0; i < N; i++) {
    const n = i + 1,
      wn = km.w[0][i],
      sgn = km.sg[0][i],
      /* 変位の解析信号 A: q = Re A、q̇ = Re(A (iω − σ)) */
      Ar = ct.q[i],
      Ai = -(ct.dq[i] + sgn * ct.q[i]) / wn,
      kb = ((s.T * n * Math.PI) / s.L) * (n % 2 ? 1 : -1),
      Fr = kb * Ar,
      Fi = kb * Ai;
    if (Math.hypot(Fr, Fi) < 1e-9) continue;
    const yR = km.yr[i],
      yI = km.yi[i];
    /* 結合する弦: ユニゾンの弦と、共鳴する弦 */
    const osc: Osc[] = [];
    for (let j = 0; j < s.ns; j++)
      osc.push({ key: sp.key, j, n, w: km.w[j][i], sg: km.sg[j][i], g, yr: yR * loss, yi: yI, rho: 1 });
    const f = wn / (2 * Math.PI),
      isLow = f < STRING_TOP;
    /* 低い部分音の共鳴の音は、響板とまとめて動かす側が出す。ここでは表示にだけ使う */
    if (f < SYM_FMAX && (!isLow || sp.view)) {
      const near = symNear(P, f, sp.key, sp.free);
      for (const x of near) {
        const o = P.keys[x.key - KEY_LO];
        osc.push({
          key: x.key,
          j: x.j,
          n: x.n,
          w: o.w[x.j][x.n - 1],
          sg: o.sg[x.j][x.n - 1],
          g: o.s.T / o.s.L,
          yr: o.yr[x.n - 1],
          yi: o.yi[x.n - 1],
          rho: transferRatio(P, ki, i, x.key - KEY_LO, x.n - 1),
        });
      }
    }
    /* 垂直の偏波 */
    const slow = low * SLOW_AMP * 10 ** ((SLOW_DB * (hash(sp.key * 13, n) - 0.5)) / 20),
      amps = osc.map((o, k) =>
        k < s.ns && struck[k] ? (1 - slow) * (1 + irreg * (2 * hash(sp.key * 7 + o.j, n) - 1)) : 0,
      ),
      m0 = W.length;
    let vc: CoupledView[], big: Partial1 | undefined;
    if (isLow) {
      big = { ...addLow(osc.slice(0, s.ns), amps, i, Fr, Fi, T1, lows), sd: damperRate(km, n) };
      vc = bridge ? addCoupled(loaded(bridge, osc), 1, amps, Fr, Fi, T1, newModes(), P) : [];
    } else {
      vc = addCoupled(osc, 1, amps, Fr, Fi, T1, out, P);
      big = biggest(m0, W.length);
    }
    const m1 = W.length;
    /* 表示: 共鳴する弦は、鍵ごとに最も若い番号の弦を描く（部分音ごとに） */
    const seen = new Map<string, number>();
    for (let j = s.ns; sp.view && j < osc.length; j++) {
      const o = osc[j],
        id = `${o.key}:${o.n}`,
        prev = seen.get(id);
      if (prev === undefined || o.j < osc[prev].j) seen.set(id, j);
    }
    for (const j of seen.values()) {
      const o = osc[j],
        ko = P.keys[o.key - KEY_LO],
        kbo = ((ko.s.T * o.n * Math.PI) / ko.s.L) * (o.n % 2 ? 1 : -1);
      let sv = symView.get(o.key);
      if (!sv) {
        sv = { key: o.key, L: ko.s.L, x0: ko.x0, parts: [] };
        symView.set(o.key, sv);
      }
      sv.parts.push({
        n: o.n,
        ar: vc.map((c) => c.cr[j] / kbo),
        ai: vc.map((c) => c.ci[j] / kbo),
        lr: vc.map((c) => c.lr),
        li: vc.map((c) => c.li),
        own: vc.map((c) => c.own),
      });
    }
    /* 水平の偏波（ユニゾンの弦だけ） */
    const oh = osc.slice(0, s.ns);
    if (low > 0) {
      /* 低音の残る成分。垂直と少し違う周波数で揺れ、響板へも垂直と同じだけ伝わる */
      const df =
        (hash(sp.key * 17, n) < 0.5 ? -1 : 1) *
        (SLOW_DF[0] + SLOW_DF[1] * hash(sp.key * 19, n)) *
        (f / 700) ** SLOW_DF[2];
      addCoupled(
        oh.map((o) => ({ ...o, w: o.w + 2 * Math.PI * df, yr: yR })),
        YH,
        oh.map((_, k) => (struck[k] ? slow : 0)),
        Fr,
        Fi,
        T1,
        out,
        P,
        1,
        SLOW_DAMP,
      );
      pol[0][n] = big;
      pol[1][n] = biggest(m1, W.length);
    } else {
      /* ハンマーのむらで少しだけ揺れる */
      const ah = oh.map((o, k) => (struck[k] ? HZ_AMP * (2 * hash(sp.key * 11 + o.j, n + 1000) - 1) : 0));
      addCoupled(oh, YH, ah, Fr, Fi, T1, out, P, HZ_RAD, HZ_DAMP);
    }
    /* 表示: 1 本目の弦の垂直の変位の成分は、駒の力 ÷ (T nπ/L (−1)^{n+1}) */
    if (sp.view && n <= 40) {
      view.parts.push({
        n,
        ar: vc.map((c) => c.cr[0] / kb),
        ai: vc.map((c) => c.ci[0] / kb),
        lr: vc.map((c) => c.lr),
        li: vc.map((c) => c.li),
        own: vc.map((c) => c.own),
      });
    }
  }
  /* 縦振動の線（ファントム部分音） */
  const M0 = W.length;
  for (const p of phantoms(s, pol, nStruck)) {
    W.push(p.w);
    S.push(p.s);
    FR.push(p.fr);
    FI.push(p.fi);
    OWN.push(sp.key);
    SD.push(p.sd);
  }
  /*
   * 衝突の間の力と、自由振動を打った時刻まで戻した力の差（自由振動は 1 サンプルずつ複素数を掛けて回す）。
   * 縦振動の線は、衝突の間に 0 から立ち上げる。
   * 弦ごとの当たり方のむらはモードの和にだけ入っているので、n1 で差が残る。ハンマーが離れたあとの WATCH の間に
   * 差を 0 へ下ろす。下ろさないと力が跳び、打鍵のたびに小さなノイズが鳴る
   */
  const att = new Float32Array(ct.n1),
    M = W.length,
    zr = Float64Array.from(FR),
    zi = Float64Array.from(FI),
    mr = new Float64Array(M),
    mi = new Float64Array(M);
  for (let m = 0; m < M; m++) {
    const e = Math.exp(-S[m] / fs);
    mr[m] = e * Math.cos(W[m] / fs);
    mi[m] = e * Math.sin(W[m] / fs);
  }
  /* 低い部分音は、駒へ逃げない減り方で戻す（響板とまとめて動かす側が、逃げる分を計算する） */
  const LR = lows.map((o) => o.fr),
    LI = lows.map((o) => o.fi),
    lr = lows.map((o) => Math.exp(-o.own / fs) * Math.cos(o.w / fs)),
    li = lows.map((o) => Math.exp(-o.own / fs) * Math.sin(o.w / fs));
  for (let t = 0; t < ct.n1; t++) {
    const rise = Math.cos((Math.PI * t) / (2 * ct.n1)) ** 2,
      fall = Math.cos((Math.PI / 2) * Math.min(1, Math.max(0, 1 + (t + 1 - ct.n1) / (WATCH * fs)))) ** 2;
    let free = 0,
      line = 0;
    for (let m = 0; m < M; m++) {
      const r = zr[m],
        i = zi[m];
      if (m < M0) free += r;
      else line += r;
      zr[m] = r * mr[m] - i * mi[m];
      zi[m] = r * mi[m] + i * mr[m];
    }
    for (let m = 0; m < lows.length; m++) {
      const r = LR[m],
        i = LI[m];
      free += r;
      LR[m] = r * lr[m] - i * li[m];
      LI[m] = r * li[m] + i * lr[m];
    }
    att[t] = (ct.fb[t] * nStruck - free) * fall - line * rise;
  }
  const msg: StrikeMsg = {
    key: sp.key,
    N: M,
    w: Float64Array.from(W),
    s: Float64Array.from(S),
    fr: Float64Array.from(FR),
    fi: Float64Array.from(FI),
    own: Int16Array.from(OWN),
    sd: Float64Array.from(SD),
    att,
    low: lows.map(({ own: _, ...o }) => o),
  };
  view.sym = [...symView.values()];
  return { msg, view, contact: ct, hammer: hs, struck: nStruck };
}

/**
 * 低い部分音の、打った時刻での値を out に足す。ハンマーが離れた時刻 T1 から、弦だけの減り方で戻す。
 * 返すのは、弦の和（ファントム部分音のもと）
 */
function addLow(
  osc: readonly Osc[],
  amps: readonly number[],
  n: number,
  Fr: number,
  Fi: number,
  T1: number,
  out: (LowPart & { own: number })[],
): { w: number; s: number; fr: number; fi: number } {
  const s = (o: Osc) => o.sg + o.g * o.yr;
  let tr = 0,
    ti = 0;
  osc.forEach((o, j) => {
    const e = Math.exp(o.sg * T1),
      c = Math.cos(o.w * T1),
      q = Math.sin(o.w * T1),
      fr = e * amps[j] * (Fr * c + Fi * q),
      fi = e * amps[j] * (Fi * c - Fr * q);
    if (!amps[j]) return;
    out.push({ j, n, w: o.w, s: s(o), own: o.sg, fr, fi });
    tr += fr;
    ti += fi;
  });
  return { w: osc[0].w, s: s(osc[0]), fr: tr, fi: ti };
}

/**
 * 鍵 key の第 1 部分音の、初めと後の減衰率 [1/s]（表示用。ソフトペダルなし、ほかの鍵のダンパーは下りている）。初めは最も大きいモード（弦がそろって揺れる）、
 * 後は最大の 1/100 より大きいモードのうち最も遅く減るもの（弦が互い違いに揺れる、または水平の偏波）。
 * 弦どうしの当たり方のむらは、打鍵のモデルと同じにする
 */
export function firstDecay(P: Piano, key: number): [number, number] {
  const km = P.keys[key - KEY_LO],
    { s } = km,
    irreg = IRREG * keyTable(IRREG_LOG, key),
    far: Osc[] = km.w.map((w, j) => ({
      key,
      j,
      n: 1,
      w: w[0],
      sg: km.sg[j][0],
      g: s.T / s.L,
      yr: km.yr[0] * endLoss(key),
      yi: km.yi[0],
      rho: 1,
    })),
    isLow = km.w[0][0] < 2 * Math.PI * STRING_TOP,
    bridge = loadedBridge(P);
  bridge.damp((k) => k === key - KEY_LO);
  const osc = isLow ? loaded(bridge, far) : far,
    out: Modes = { W: [], S: [], FR: [], FI: [], OWN: [], SD: [] },
    hz = Math.max(HZ_AMP, bassW(key) * SLOW_AMP);
  addCoupled(
    osc,
    1,
    osc.map((o) => 1 + irreg * (2 * hash(key * 7 + o.j, 1) - 1)),
    1,
    0,
    0,
    out,
    P,
  );
  addCoupled(
    osc,
    YH,
    osc.map(() => hz),
    1,
    0,
    0,
    out,
    P,
  );
  const amp = out.FR.map((r, i) => Math.hypot(r, out.FI[i])),
    top = amp.indexOf(Math.max(...amp));
  return [out.S[top], Math.min(...out.S.filter((_, i) => amp[i] > amp[top] / 100))];
}

/** osc（先頭が打った鍵の弦）の駒のアドミタンスと結合の比を、駒 B の値に替えたもの */
function loaded(B: LoadedBridge, osc: readonly Osc[]): Osc[] {
  const a = osc[0].key - KEY_LO,
    top = Math.hypot(...B.at(a, a, osc[0].w));
  return osc.map((o) => {
    const b = o.key - KEY_LO,
      [yr, yi] = B.at(b, b, o.w),
      rho = a === b ? 1 : Math.min(1, Math.hypot(...B.at(a, b, osc[0].w)) / Math.sqrt(top * Math.hypot(yr, yi)));
    return { ...o, yr, yi, rho };
  });
}

/** 2 つの鍵の駒の間の伝わりやすさ（駆動点の値の相乗平均に対する比。i・j は部分音の番号） */
function transferRatio(P: Piano, a: number, i: number, b: number, j: number): number {
  const p = P.keys[a],
    q = P.keys[b],
    [x, y] = bridgeAdmittance(P.board, a, b, p.w[0][i]);
  return Math.min(1, Math.hypot(x, y) / Math.sqrt(Math.hypot(p.yr[i], p.yi[i]) * Math.hypot(q.yr[j], q.yi[j])));
}

/** 足していくモードの列 */
interface Modes {
  W: number[];
  S: number[];
  FR: number[];
  FI: number[];
  OWN: number[];
  SD: number[];
}
const newModes = (): Modes => ({ W: [], S: [], FR: [], FI: [], OWN: [], SD: [] });

/**
 * 結合した部分音を解いて、モードを out に足す。osc は結合する弦の部分音（先頭がユニゾンの弦）、
 * yk は駒のアドミタンスに掛ける比（水平の偏波）、amps は弦ごとの打つ強さ、(Fr, Fi) は打った弦 1 本の駒の力、
 * rad は響板へ伝わる力の比、damp はダンパーの効きの比。時刻は、ハンマーが離れた時刻 T1 から打った時刻へ戻して出す。
 * 返すのは、固有モードごとの 1 本目の弦の駒の力の成分（表示用）
 */
function addCoupled(
  osc: Osc[],
  yk: number,
  amps: number[],
  Fr: number,
  Fi: number,
  T1: number,
  out: Modes,
  P: Piano,
  rad = 1,
  damp = 1,
): CoupledView[] {
  const n = osc.length,
    d = cvec(n),
    v = cvec(n),
    w0 = cvec(n),
    sqg: number[] = [];
  osc.forEach((o, j) => {
    const yr = yk * o.yr,
      yi = yk * o.yi,
      r2 = o.rho * o.rho;
    /* 弦だけ + 階数 1 で表せない分の駒の損失（ほかの鍵の弦） */
    d.re[j] = o.w - (1 - r2) * o.g * yi + 1e-7 * o.w * (j + 1);
    d.im[j] = o.sg + (1 - r2) * o.g * yr;
    const [a, b] = csqrt(o.g * yr * r2, o.g * yi * r2);
    v.re[j] = a;
    v.im[j] = b;
    sqg.push(Math.sqrt(o.g));
    /* w = F / √g */
    w0.re[j] = (amps[j] * Fr) / sqg[j];
    w0.im[j] = (amps[j] * Fi) / sqg[j];
  });
  const c = coupled(d, v),
    cc = project(c, w0),
    view: CoupledView[] = [];
  for (let m = 0; m < n; m++) {
    const u = c.u[m];
    /* 響板へ入る力 Σ_j √g_j u_mj c_m と、持ち主（成分の最も大きい弦の鍵） */
    let sr = 0,
      si = 0,
      best = 0,
      own = osc[0].key,
      on = osc[0].n;
    for (let j = 0; j < n; j++) {
      sr += sqg[j] * u.re[j];
      si += sqg[j] * u.im[j];
      const a = Math.hypot(u.re[j], u.im[j]);
      if (a > best) {
        best = a;
        own = osc[j].key;
        on = osc[j].n;
      }
    }
    const lr = c.lam.re[m],
      li = c.lam.im[m],
      /* T1 から 0 へ戻す: × e^{−iλ T1} */
      e = Math.exp(li * T1),
      cs = Math.cos(lr * T1),
      sn = Math.sin(lr * T1),
      back = (xr: number, xi: number): [number, number] => [e * (xr * cs + xi * sn), e * (xi * cs - xr * sn)],
      [fr, fi] = back(sr * cc.re[m] - si * cc.im[m], sr * cc.im[m] + si * cc.re[m]),
      /* 弦ごとの成分（表示用）: F_j = √g_j u_mj c_m */
      cr = new Float64Array(n),
      ci = new Float64Array(n);
    for (let j = 0; j < n; j++)
      [cr[j], ci[j]] = back(
        sqg[j] * (u.re[j] * cc.re[m] - u.im[j] * cc.im[m]),
        sqg[j] * (u.re[j] * cc.im[m] + u.im[j] * cc.re[m]),
      );
    view.push({ cr, ci, lr, li, own });
    if (Math.hypot(fr, fi) < 1e-9) continue;
    out.W.push(lr);
    out.S.push(Math.max(1e-3, li));
    out.FR.push(fr * rad);
    out.FI.push(fi * rad);
    out.OWN.push(own);
    out.SD.push(damperRate(P.keys[own - KEY_LO], on, damp));
  }
  return view;
}

/** 結合する弦の部分音 */
/** 結合したモード 1 つの、弦ごとの駒の力の複素振幅（打った時刻） [N]・複素角周波数・持ち主の鍵 */
interface CoupledView {
  cr: Float64Array;
  ci: Float64Array;
  lr: number;
  li: number;
  own: number;
}

interface Osc {
  key: number;
  j: number;
  n: number;
  w: number;
  sg: number;
  /** T / L [N/m] */
  g: number;
  /** 駒のアドミタンス */
  yr: number;
  yi: number;
  /** 打った鍵の弦との結合の比（ほかの鍵の弦は弱い） */
  rho: number;
}

/** 部分音 f [Hz] の近くの、ダンパーが上がっているほかの鍵の弦の部分音（近い順に SYM_N 個まで） */
function symNear(
  P: Piano,
  f: number,
  key: number,
  free: (k: number) => boolean,
): { key: number; j: number; n: number }[] {
  const { sym } = P,
    lo = f - SYM_BW;
  /* 二分探索 */
  let a = 0,
    b = sym.f.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (sym.f[m] < lo) a = m + 1;
    else b = m;
  }
  const cand: { key: number; j: number; n: number; df: number }[] = [];
  for (let i = a; i < sym.f.length && sym.f[i] <= f + SYM_BW; i++) {
    const k = sym.key[i];
    if (k === key || !free(k)) continue;
    cand.push({ key: k, j: sym.j[i], n: sym.n[i], df: Math.abs(sym.f[i] - f) });
  }
  cand.sort((x, y) => x.df - y.df);
  return cand.slice(0, SYM_N);
}

export { KEYS };
