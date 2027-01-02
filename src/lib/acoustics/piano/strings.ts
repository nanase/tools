/**
 * ピアノの弦（DOM に依存しない）: 鍵ごとの弦の長さ・太さ・張力・本数（スケーリング）、硬い弦の周波数、損失、調律。
 * 弦の周波数は両端を単純支持した硬い弦（Fletcher 1964）、損失の形はギターと同じく Valette の空気の粘性と
 * 張力・曲げの内部損失の和。鍵は MIDI のノート番号（A0 = 21 〜 C8 = 108）で表す
 */
import { AIR, etaAir } from '@lib/acoustics/air';

export { AIR };

/** 鍵の範囲 */
export const KEY_LO = 21,
  KEY_HI = 108,
  KEYS = KEY_HI - KEY_LO + 1;
/**
 * 打ってからダンパーが弦に触れるまでの、いちばん短い時間 [s]。これより早く鍵を離しても、ダンパーはこの時刻に下りる。
 * C4 を強く短く弾いた測定（Askenfelt・Jansson）の約 80 ms を、すべての鍵に使う
 */
export const DAMPER_WAIT = 0.08;

/** 鋼（ピアノ線）と、巻線の銅の密度 [kg/m³]・ヤング率 [Pa] */
export const STEEL = { rho: 7850, E: 2.0e11 } as const;
export const COPPER = { rho: 8960 } as const;
/** 巻線の充填率 */
const WRAP_FILL = 0.8;

/** ピアノの大きさ: 最も長い弦の長さの上限 [m]・響板の面積 [m²]。どちらも概数 */
export interface PianoType {
  v: 'concert' | 'grand' | 'upright';
  name: string;
  /** 奥行き（アップライトは高さ） [cm] */
  size: number;
  Lmax: number;
  area: number;
  /** 巻弦の設計（ないときはグランドの設計） */
  wound?: WoundDesign;
}
/** 巻弦にする上限の鍵と、[鍵, 芯線の直径 mm, 張力 N] の表 */
export interface WoundDesign {
  hi: number;
  tab: readonly (readonly [number, number, number])[];
}
/**
 * アップライトの巻弦。Fletcher（JASA 36, 1964）の表 V にある Hamilton のアップライトの長さ・芯線・外径から求めた張力に
 * 合わせた。Pleyel のアップライトの C2 の 844 N（Chaigne ら、ICA 2010）とも合う
 */
const WOUND_UPRIGHT: WoundDesign = {
  hi: 47,
  tab: [
    [21, 1.4, 900],
    [30, 1.3, 930],
    [31, 1.14, 800],
    [36, 1.04, 850],
    [47, 0.94, 840],
  ],
};
export const PIANO_TYPES: readonly PianoType[] = [
  { v: 'concert', name: 'コンサートグランド', size: 274, Lmax: 2.1, area: 2.1 },
  { v: 'grand', name: 'グランド', size: 211, Lmax: 1.62, area: 1.5 },
  { v: 'upright', name: 'アップライト', size: 131, Lmax: 1.2, area: 1.4, wound: WOUND_UPRIGHT },
];
export const pianoTypeOf = (v: string): PianoType => PIANO_TYPES.find((p) => p.v === v) ?? PIANO_TYPES[0];

/** [鍵, log10 の倍率] の表を、鍵の間で直線でつないだ倍率 */
export function keyTable(tab: readonly (readonly [number, number])[], key: number): number {
  let i = 0;
  while (i < tab.length - 2 && key > tab[i + 1][0]) i++;
  const [k0, a0] = tab[i],
    [k1, a1] = tab[i + 1],
    u = Math.min(1, Math.max(0, (key - k0) / (k1 - k0)));
  return 10 ** (a0 + (a1 - a0) * u);
}

/** 平均律の周波数（A4 = a4 Hz） */
export const noteHz = (n: number, a4 = 440): number => a4 * 2 ** ((n - 69) / 12);

/** 1 つの鍵の弦（ユニゾンの各弦は同じ寸法） */
export interface KeyString {
  key: number;
  /** 弦の本数（1〜3） */
  ns: number;
  /** 振動する長さ [m] */
  L: number;
  /** 外径・芯線の直径 [m]（プレーン弦は同じ） */
  d: number;
  dc: number;
  wound: boolean;
  /** 線密度 [kg/m]・曲げ剛性 EI [N·m²]・張力 [N] */
  mu: number;
  B: number;
  T: number;
}

/* ---------- スケーリング ---------- */
/** 最も高い C8 の弦長 [m] と、高音部の 1 オクターブあたりの弦長の比 */
const L_C8 = 0.051,
  OCT_RATIO = 1.92;
/** 巻弦（2 本弦まで）の上限と、1 本弦の上限（Engelbrecht・Mägi・Stulov 1999 の中型グランド: 1〜10 鍵が 1 本、11〜25 鍵が 2 本の巻弦） */
const WOUND_HI = 45,
  SINGLE_HI = 30;

/** 振動する長さ [m]: 高音部は 1 オクターブで OCT_RATIO 倍、低音部は大きさの上限へ滑らかに縮める */
export function lengthOf(key: number, t: PianoType): number {
  const lp = L_C8 * OCT_RATIO ** ((KEY_HI - key) / 12);
  return lp / Math.sqrt(1 + (lp / t.Lmax) ** 2);
}

/** プレーン弦の外径 [m]（C8 の 0.775 mm から A♯2 の 1.125 mm へ太くする。Engelbrecht ら 1999 の表の範囲） */
const plainD = (key: number) => (0.775 + ((1.125 - 0.775) * Math.min(62, KEY_HI - key)) / 62) * 1e-3;

/**
 * 巻弦の曲げ剛性の、芯線だけの値に対する倍率。巻線も曲げ剛性に少し寄与する。ピアノの録音（Iowa 大学の
 * Musical Instrument Samples）の部分音から求めた非調和性係数は、A0 で約 2.8 × 10⁻⁴、E1〜C2 で約 1.3〜1.6 × 10⁻⁴、
 * G2 で約 1.3 × 10⁻⁴ と、芯線だけの値より低い弦ほど大きかった。強打の聴き比べで選んだ倍率は A0 で 2 倍で、
 * G2 で 1 倍へ直線で戻す
 */
const WRAP_STIFF = 2,
  WRAP_STIFF_KEY = 43;
const wrapStiff = (key: number) =>
  1 + (WRAP_STIFF - 1) * Math.min(1, Math.max(0, (WRAP_STIFF_KEY - key) / (WRAP_STIFF_KEY - KEY_LO)));

/** 巻弦の芯線 [m] と張力の目安 [N]（低い弦ほど太く強く張る） */
function woundDesign(key: number, d?: WoundDesign): { dc: number; T: number } {
  if (d) {
    const i = Math.max(
        0,
        d.tab.findLastIndex(([k]) => k <= key),
      ),
      [k0, c0, T0] = d.tab[i],
      [k1, c1, T1] = d.tab[Math.min(i + 1, d.tab.length - 1)],
      u = k1 > k0 ? (key - k0) / (k1 - k0) : 0;
    return { dc: (c0 + (c1 - c0) * u) * 1e-3, T: T0 + (T1 - T0) * u };
  }
  const u = (WOUND_HI - key) / (WOUND_HI - KEY_LO);
  return { dc: (1.15 + 0.45 * u) * 1e-3, T: 750 + 850 * u };
}

/**
 * 鍵 key の弦。f は第 1 部分音の周波数（調律で決まる）。プレーン弦は外径を決めて張力を求め、
 * 巻弦は芯線と張力の目安を決めて、音程が合う線密度になる巻線の太さを求める
 */
export function keyString(key: number, t: PianoType, f: number): KeyString {
  const L = lengthOf(key, t),
    hi = t.wound?.hi ?? WOUND_HI,
    ns = key <= SINGLE_HI ? 1 : key <= hi ? 2 : 3,
    q = Math.PI / 4;
  if (key > hi) {
    const d = plainD(key),
      mu = q * STEEL.rho * d * d,
      B = (STEEL.E * Math.PI * d ** 4) / 64;
    /* f1 = (1/2L) √(T/μ) √(1 + π² B / (T L²)) → T = 4 L² μ f² − π² B / L² */
    return { key, ns, L, d, dc: d, wound: false, mu, B, T: 4 * L * L * mu * f * f - (Math.PI ** 2 * B) / (L * L) };
  }
  const { dc, T } = woundDesign(key, t.wound),
    B = ((STEEL.E * Math.PI * dc ** 4) / 64) * wrapStiff(key),
    mu = (T + (Math.PI ** 2 * B) / (L * L)) / (4 * L * L * f * f),
    d = Math.sqrt(dc * dc + (mu / q - STEEL.rho * dc * dc) / (WRAP_FILL * COPPER.rho));
  return { key, ns, L, d, dc, wound: true, mu, B, T };
}

/** 非調和性係数 B（f_n = n f₀ √(1 + B n²)） */
export const inharm = (s: KeyString): number => (Math.PI ** 2 * s.B) / (s.T * s.L * s.L);
/** 弦だけの周波数 f₀ = (1/2L)√(T/μ)（曲げ剛性なし） */
export const f0Of = (s: KeyString): number => Math.sqrt(s.T / s.mu) / (2 * s.L);
/** 第 n 部分音の周波数 */
export const partialHz = (s: KeyString, n: number): number => n * f0Of(s) * Math.sqrt(1 + inharm(s) * n * n);

/**
 * ピアノ線の損失係数: 張力の側（熱弾性 Q⁻¹）・曲げの側（粘弾性 δ）は、Ege・Chaigne（arXiv:1101.4511）が両端を固定して測った
 * ピアノ線（L = 28.1 cm、f₁ = 810 Hz）の第 1〜6 部分音の減衰率（第 3 部分音を除く）に、Valette の損失の形で
 * 合わせた値（外径 0.95 mm とした。ギターの鋼弦の値 2.03 × 10⁻⁴・0.0045 では 3〜4 kHz の減衰が 2 倍ほど速い）。
 */
const ETA_F = 1.25e-4,
  ETA_B = 2.6e-3;
/**
 * 巻弦の損失係数（同じ形）と、低い周波数で増える分 [1/s]（巻線の摩擦）。録音（Steinway B・Yamaha C5）の低音は、
 * 0.5〜1.6 kHz の部分音が長く残る。ピアノ線の値のままだと弦の損失がその 2〜5 倍になり、高い部分音が
 * 1 秒足らずで消えた
 */
const WOUND_F = 2.5e-5,
  WOUND_B = 3.12e-4,
  WOUND_X = 0.12;

/**
 * 上の損失係数に掛ける、鍵ごとの倍率（[鍵, log10]）。実物の単音 2 台の、部分音ごとの減り方に合わせた。
 * 張力の側と曲げの側で別に持つ
 */
const PLAIN_F: readonly [number, number][] = [
    [21, 0.1],
    [52, 0.1],
    [66, 0],
    [78, -0.3],
    [90, 0.1],
    [108, 0.1],
  ],
  PLAIN_B: readonly [number, number][] = [
    [21, -1.3],
    [52, -1.3],
    [66, -0.8],
    [78, -0.3],
    [90, 0.1],
    [108, 0.1],
  ],
  WOUND_KF: readonly [number, number][] = [
    [21, 0],
    [33, 0.1],
    [45, 0.8],
  ],
  WOUND_KB: readonly [number, number][] = [
    [21, 0.25],
    [33, -0.1],
    [45, -1],
  ];

/** 弦だけの損失係数 η（モードの減衰率は η ω / 2） */
export function etaOf(s: KeyString, n: number, f: number): number {
  const k = (n * Math.PI) / s.L,
    bk = s.B * k * k;
  return (
    etaAir(s.d, s.mu, f) +
    (s.wound
      ? WOUND_X / (2 * Math.PI * f) +
        (keyTable(WOUND_KF, s.key) * s.T * WOUND_F + keyTable(WOUND_KB, s.key) * bk * WOUND_B) / (s.T + bk)
      : (keyTable(PLAIN_F, s.key) * s.T * ETA_F + keyTable(PLAIN_B, s.key) * bk * ETA_B) / (s.T + bk))
  );
}

/* ---------- 調律 ---------- */
/**
 * 調律した第 1 部分音 [Hz]。平均律（stretch = false）か、ストレッチ（A3〜A4 を平均律にし、
 * それより上は 1 オクターブ下の第 2 部分音に、下は 1 オクターブ上の第 2 部分音へ自分の第 4 部分音を合わせる）。
 * 部分音の比は弦の非調和性から求める（硬い弦の f_n / f_1 = n √((1 + B n²) / (1 + B))）
 */
export function tuning(t: PianoType, a4: number, stretch: boolean): Float64Array {
  const f = new Float64Array(KEYS);
  for (let k = KEY_LO; k <= KEY_HI; k++) f[k - KEY_LO] = noteHz(k, a4);
  if (!stretch) return f;
  /* 非調和性は音程でほとんど変わらないので、平均律の音で求める */
  const B = Array.from({ length: KEYS }, (_, i) => inharm(keyString(i + KEY_LO, t, f[i]))),
    ratio = (i: number, n: number) => n * Math.sqrt((1 + B[i] * n * n) / (1 + B[i]));
  for (let k = 70; k <= KEY_HI; k++) {
    const i = k - KEY_LO;
    f[i] = f[i - 12] * ratio(i - 12, 2);
  }
  for (let k = 56; k >= KEY_LO; k--) {
    const i = k - KEY_LO;
    f[i] = (f[i + 12] * ratio(i + 12, 2)) / ratio(i, 4);
  }
  return f;
}
