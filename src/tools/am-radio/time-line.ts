/** 時刻のグラフ（24 時間の空間波・B 局・雑音と、昼の濃さ）と、空のようす（太陽の高さ・電離層の濃さ）の数。DOM に依存しない */
import { sideNoise } from './estimate';
import { budget } from './noise';
import type { Setup, Solved } from './setup';
import { hourlyLoss, skyWave } from './sky-wave';

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** グラフの点の数（0〜24 時、15 分おき） */
export const TIME_POINTS = 97;
/** 昼の濃さの区切りの数（30 分おき。端の 24 時を含めて 49 点） */
export const DAY_STEPS = 48;
/** 正午の時刻の損失 [dB]。昼の濃さを 1 にする値 */
const NOON_LOSS = 43;

/** 時刻のグラフの数 [dBµV/m] */
export interface TimeLine {
  /** A 局の空間波（TIME_POINTS 点） */
  a: number[];
  /** B 局の空間波。B 局を切っていれば null の並び */
  b: (number | null)[];
  /** 信号の側から見た雑音（Solved の nEff と同じ物差しで、外の雑音だけをその時刻の値に替えたもの） */
  nz: number[];
  /** A 局の地上波（時刻で変わらない） */
  gA: number;
  /** 30 分ごとの昼の濃さ（0〜1。D 層の吸収 Lt / 43 dB）。DAY_STEPS + 1 点 */
  day: number[];
}

/** 時刻のグラフの数を返す */
export function timeLine(st: Setup, r: Solved): TimeLine {
  const base = { month: st.month },
    n = TIME_POINTS,
    a: number[] = [],
    b: (number | null)[] = [],
    nz: number[] = [];
  for (let i = 0; i < n; i++) {
    const h = (i * 24) / (n - 1);
    a.push(skyWave(st.f, st.d, { ...base, jst: h, pkW: st.pkW }).E);
    b.push(st.b.on ? skyWave(st.f, st.b.d, { ...base, jst: h, pkW: st.b.pkW }).E : null);
    const bu = budget(0, { fkHz: st.f, jst: h, month: st.month, area: st.area, ant: st.ant });
    nz.push(r.params.e0 + sideNoise(r.params, r.params.e0 - bu.en));
  }
  const day: number[] = [];
  for (let i = 0; i <= DAY_STEPS; i++) day.push(clamp(hourlyLoss(i / 2, base).L / NOON_LOSS, 0, 1));
  return { a, b, nz, gA: r.info.Eg, day };
}

/** 空のようす */
export interface SkyState {
  /** 太陽の高さの目安（−1〜1。日の出・日の入りで 0） */
  el: number;
  /** 昼の明るさ（0〜1） */
  dayF: number;
  /** 朝焼け・夕焼けの濃さ（0〜1） */
  tw: number;
  /** D 層の濃さ（昼の吸収。Lt / 43 dB） */
  D: number;
  /** E 層の濃さ（昼に濃い） */
  E: number;
}

/** 昼と夜: 太陽の高さの目安と、層の濃さを返す */
export function skyState(r: Solved): SkyState {
  const sr = r.sunrise,
    ss = r.sunset,
    t = r.lmt,
    day = (((ss - sr) % 24) + 24) % 24,
    u = (((t - sr) % 24) + 24) % 24;
  const el = u < day ? Math.sin((Math.PI * u) / day) : -Math.sin((Math.PI * (u - day)) / (24 - day));
  const dayF = clamp((el + 0.08) / 0.3, 0, 1),
    tw = Math.exp(-(((el - 0.02) / 0.1) ** 2));
  return { el, dayF, tw, D: clamp(r.Lt / NOON_LOSS, 0, 1), E: 0.4 + 0.6 * dayF };
}
