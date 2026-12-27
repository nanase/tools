/**
 * 低音の弦（巻弦）の音に固有の成分と補正（DOM に依存しない）。
 * 録音（Iowa 大学の Steinway B、Salamander の Yamaha C5）とモデルを 4 回聴き比べて選んだ（design/pages/piano.md の
 * 「低音の作り直し」）。中音・高音は録音との差が小さく、同じ補正を掛けると打鍵音の低い響きが 30 dB ほど
 * 増えるので、G♭2 までに全部、E3 から上には掛けない
 */
import type { ReverbSpec } from '@lib/audio/reverb';
import { coef, type FilterType } from '@lib/dsp/biquad';
import { type KeyString, STEEL } from './strings';

const ramp = (key: number, full: number, none: number) => Math.min(1, Math.max(0, (none - key) / (none - full)));
/** 低音の補正を掛ける割合（G♭2 まで 1、E3 から上は 0） */
export const bassW = (key: number): number => ramp(key, 42, 52);

/**
 * 1 本弦の駒の損失に掛ける倍率。録音の 1 本弦の部分音は、弦の損失より駒から逃げる分で速く減り始める。
 * 2 本弦では、弦がそろって揺れるモードがすでに速く減るので、C2 で 1 倍に戻す
 */
const BRIDGE_LOSS = 5;
export const bridgeLoss = (key: number): number => 1 + (BRIDGE_LOSS - 1) * ramp(key, 30, 36);

/* ---------- 縦振動（ファントム部分音） ---------- */
/** 縦のモードへ伝わる割合 */
const PH_C = 1.1,
  /** 縦のモードの Q */
  PH_Q = 40,
  /** 組にする部分音の番号の差の上限（垂直・水平の偏波）。水平は小さいので近い組だけ */
  PH_K = [8, 2],
  /** 高い線ほど響板へ伝わりやすい分の傾き（PH_F0 で 1）と、その頭打ちの周波数 [Hz] */
  PH_E = 1.5,
  PH_F0 = 1500,
  PH_F1 = 3500,
  /** 線の周波数の上限 [Hz] と、最大の線に対して捨てる大きさ */
  PH_FMAX = 7000,
  PH_REL = 2e-3;
/** 番号の離れた組がまとめて作る背景: 力の 2 乗に掛ける係数と、高域通過の境目（縦の基本周波数に対する比） */
const BG_C = 0.032,
  BG_HP = 0.6;

/** 芯線の伸び剛性 EA [N] */
const stretch = (s: KeyString) => STEEL.E * (Math.PI / 4) * s.dc ** 2;
/** 縦振動の基本の角周波数 [rad/s]（巻線は質量だけを足す） */
const longW = (s: KeyString) => (Math.PI / s.L) * Math.sqrt(stretch(s) / s.mu);

/** 部分音 1 つのモード（周波数・減衰率・駒の力の複素振幅・ダンパーの減衰率） */
export interface Partial1 {
  w: number;
  s: number;
  fr: number;
  fi: number;
  sd: number;
}

/**
 * ファントム部分音。弦が横に揺れると張力が振幅の 2 乗で変わり、縦の力が駒へ伝わる。部分音 m と n の組は、
 * 張力の空間の成分 cos(kπx/L)（k = |m − n|）で縦のモード k（角周波数 ω_k = k ω_L）を揺らすので、和の周波数
 * ω = ω_m + ω_n の駒の力は EA/T² ·（傾きの積）· ω²/(ω² − ω_k²) になる（k = 0 は一様な張力の変化）。
 * ω_k が ω よりずっと高い組は弱く、番号の近い組だけが残って、部分音のすぐ下に細い線が並ぶ。
 * 力をそのまま 2 乗すると、すべての組の和が一面に広がり、録音にない雑音のような音になる
 * @param pol 偏波ごとの、部分音の番号を添字にしたモード（なければ undefined）。力は打った弦すべての和
 * @param n 打った弦の数 × 響板への伝わりやすさ（1 本ぶんの弦の力へ戻す）
 */
export function phantoms(s: KeyString, pol: readonly (readonly (Partial1 | undefined)[])[], n: number): Partial1[] {
  const w = bassW(s.key);
  if (!s.wound || w <= 0) return [];
  const wL = longW(s),
    c = (-w * PH_C * stretch(s)) / (s.T * s.T * n),
    out: Partial1[] = [];
  pol.forEach((ps, q) => {
    for (let k = 0; k <= PH_K[q]; k++)
      for (let m = 1; m + k < ps.length; m++) {
        const a = ps[m],
          b = ps[m + k];
        if (!a || !b) continue;
        const wn = a.w + b.w,
          f = wn / (2 * Math.PI);
        if (f > PH_FMAX) break;
        /* 縦のモードの応答 ω²/(ω² − ω_k² − iωω_k/Q) */
        const wk = k * wL,
          x = 1 - (wk / wn) ** 2,
          y = wk / (wn * PH_Q),
          d = x * x + y * y,
          /* 同じ部分音の 2 乗は、違う部分音の組の半分 */
          g = c * (k ? 0.25 : 0.125) * (k % 2 ? -1 : 1) * ((f / PH_F0) ** PH_E / (1 + (f / PH_F1) ** 4)),
          pr = a.fr * b.fr - a.fi * b.fi,
          pi = a.fr * b.fi + a.fi * b.fr;
        out.push({
          w: wn,
          s: a.s + b.s,
          fr: (g * (pr * x - pi * y)) / d,
          fi: (g * (pr * y + pi * x)) / d,
          sd: a.sd + b.sd,
        });
      }
  });
  const lim = PH_REL * out.reduce((t, p) => Math.max(t, Math.hypot(p.fr, p.fi)), 0);
  return out.filter((p) => Math.hypot(p.fr, p.fi) > lim);
}

/** 背景の成分の、力の 2 乗に掛ける係数 [1/N] と高域通過の境目 [Hz]（巻弦でなければ 0） */
export const background = (s: KeyString): [number, number] =>
  s.wound ? [(bassW(s.key) * BG_C * stretch(s)) / (2 * s.T * s.T), (BG_HP * longW(s)) / (2 * Math.PI)] : [0, 0];

/* ---------- 音色の補正 ---------- */
/**
 * 低音の駒の力に掛けるフィルタ（型・周波数 [Hz]・Q・増減 [dB]）。
 * - 低い棚: 80〜125 Hz の部分音が録音より 6〜20 dB 弱い。1 つめは響板の RAD_LO_DB の弱まりを打ち消す分
 * - 185 Hz の谷: 響板の低いモードを乱数で置いた並びで、160〜200 Hz が録音より 8〜10 dB 強い
 * - 2.6 kHz の山と 4 kHz の低域通過（2 段）: 低音の重く長い駒は高い周波数を伝えにくい
 */
const SHELVES: readonly [number, number][] = [
  [110, 10],
  [130, 17],
];
const DIP = { f: 185, q: 1.6, db: -10 },
  PRES = { f: 2600, q: 0.6, db: 2 },
  LP_F = 4000;

/** 双 2 次フィルタの係数 [b0, b1, b2, a1, a2]（a0 で割った値） */
export type Sos = [number, number, number, number, number];
const sos = (type: FilterType, fs: number, f: number, q: number, db = 0): Sos => {
  const [b0, b1, b2, a0, a1, a2] = coef(type, fs, f, q, db);
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
};

/** 鍵 key の駒の力に掛けるフィルタの列（低音でなければ空） */
export function bassFilters(key: number, fs: number): Sos[] {
  const w = bassW(key);
  if (w <= 0) return [];
  const r = Math.SQRT1_2,
    fc = LP_F / w,
    out = SHELVES.map(([f, db]) => sos('lowshelf', fs, f, r, w * db));
  out.push(sos('peaking', fs, DIP.f, DIP.q, w * DIP.db), sos('peaking', fs, PRES.f, PRES.q, w * PRES.db));
  if (fc < 0.4 * fs) out.push(sos('lowpass', fs, fc, r), sos('lowpass', fs, fc, r));
  return out;
}

/* ---------- 部屋ごとの低音の釣り合い ---------- */
/** これより平均自由行程の短い部屋（練習室）では補正しない [s] */
const SMALL_MFP = 4 / 343;
/** 棚の境目 [Hz] と、直接音・残響音のそれより下の増減 [dB] */
const ROOM_LOW = { f: 110, dir: -4, wet: -9 };
/**
 * 残響に付ける低音の補正。bassFilters の量は練習室の残響で聴き比べて決めた。練習室の短い遅延線は 63 Hz を約 6 dB
 * 弱めるが、ホールや教会の残響は低音まで平らなので、そのままでは低音が 5 dB ほど余分に響く。低音と全体の比が
 * 練習室にそろう量にする（曲の低音の多い区間 6 つで測った）
 */
export const roomLow = (r: ReverbSpec): ReverbSpec['low'] => (r.off || r.mfpT < SMALL_MFP ? undefined : ROOM_LOW);
