/** 空間波の電界強度（ITU-R P.1147-4 の夜の電界強度と、時刻による損失）。DOM に依存しない */
import { TAU } from '@lib/radio/dsp';
import { towerGain, towerPattern } from './ground-wave';

const D2R = Math.PI / 180;
/** 地球の半径 [km] */
const RE = 6371;
/** 光の速さ [km/ms] */
const C_KM_MS = 299.792458;

/** dKm 先へ hops 回の反射（高さ h [km]）で届く電波の、出る仰角 [度] を返す */
export function elevation(dKm: number, h = 100, hops = 1): number {
  const th = dKm / (2 * hops * RE);
  return Math.max(0, Math.atan2(Math.cos(th) - RE / (RE + h), Math.sin(th)) / D2R);
}

/**
 * 空間波が地上波より遅れる時間 [µs] を返す。hops 回の反射（高さ h [km]、夜の E 層は約 100 km）。球面の三角形の辺から求める。
 * 例: 1 ホップで 100 km は 413 µs、500 km は 140 µs、2 ホップで 500 km は 478 µs
 */
export function skyDelay(dKm: number, hops = 1, h = 100): number {
  const th = dKm / (2 * hops * RE),
    sl = Math.sqrt(RE * RE + (RE + h) ** 2 - 2 * RE * (RE + h) * Math.cos(th));
  return ((2 * hops * sl - dKm) / C_KM_MS) * 1000;
}

/** 地磁気の北極 [緯度, 経度]（双極子。IGRF-13 の 2020 年の値） */
const GM_POLE = [80.65, -72.68] as const;

/** 双極子の地磁気緯度 [度] を返す。日本の中ほど（35°N 137°E）で約 26.8° */
export function geomagLat(lat: number, lon: number): number {
  const a = lat * D2R,
    b = GM_POLE[0] * D2R,
    d = (lon - GM_POLE[1]) * D2R;
  return Math.asin(Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(d)) / D2R;
}

/** 0〜m に折り返す */
const wrap = (x: number, m: number): number => ((x % m) + m) % m;

/**
 * 日の出（rise）・日の入りの地方平均時 [時] を返す（P.1147-4 の付録（Appendix）1 の 2。天頂距離 90°50′）。doy は 1 月 1 日を 1 とする通日。
 * 白夜・極夜で日の出・日の入りがなければ NaN
 */
export function sunTime(doy: number, lat: number, lon: number, rise: boolean): number {
  const B = lon / 15,
    Y = doy + ((rise ? 6 : 18) - B) / 24,
    Mn = 0.9856 * Y - 3.289,
    L = wrap(Mn + 1.916 * Math.sin(Mn * D2R) + 0.02 * Math.sin(2 * Mn * D2R) + 282.634, 360);
  let RA = wrap(Math.atan(0.91746 * Math.tan(L * D2R)) / D2R, 360);
  RA += Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90;
  const ss = 0.39782 * Math.sin(L * D2R),
    cs = Math.sqrt(1 - ss * ss),
    x = (Math.cos(90.8333 * D2R) - ss * Math.sin(lat * D2R)) / (cs * Math.cos(lat * D2R));
  if (Math.abs(x) > 1) return Number.NaN;
  let H = Math.acos(x) / D2R;
  if (rise) H = 360 - H;
  return wrap(H / 15 + RA / 15 - 0.06571 * Y - 6.622, 24);
}

/** 月の始めの前日までの日数（平年） */
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
/** 月 month（1〜12）の day 日の通日を返す */
export const doyOf = (month: number, day = 15): number => MONTH_START[month - 1] + day;
/** 日本の標準時 jst [時] を、経度 lon の地方平均時 [時] にして返す */
export const lmtOf = (jst: number, lon: number): number => wrap(jst - 9 + lon / 15, 24);

/** 時刻による損失と、その日の日の出・日の入り（地方平均時 [時]）と、今の地方平均時 [時] */
export interface HourlyLoss {
  L: number;
  sunrise: number;
  sunset: number;
  lmt: number;
}

/** 日付と経路の中点（既定は 1 月 15 日、日本の中ほど） */
export interface DayPlace {
  month?: number;
  day?: number;
  lat?: number;
  lon?: number;
}

/**
 * 時刻による損失 Lt [dB] を返す（P.1147-4 の付録（Appendix）1 の 1 の式）。日の入りの −1〜+4 時間と、日の出の −3〜+1 時間は式のとおり、
 * その間の夜は 0。昼は P.1147 では「30 dB を上限に使う」とあるが、付属書（Annex）2 の 2 に「正午の空間波は日の入りの 6 時間後より約 43 dB 弱い（年の中央値）」
 * とあるので、日の出 +1 時間（28.3 dB）と日の入り −1 時間（24.9 dB）の間を、正午に 43 dB となる半周期の正弦でつなぐ（つなぎ方は自作）
 */
export function hourlyLoss(jst: number, { month = 1, day = 15, lat = 35, lon = 137 }: DayPlace = {}): HourlyLoss {
  const doy = doyOf(month, day),
    sr = sunTime(doy, lat, lon, true),
    ss = sunTime(doy, lat, lon, false),
    t = lmtOf(jst, lon);
  /* 時刻 a からの差 [時]（−12〜+12） */
  const rel = (a: number) => ((((t - a) % 24) + 36) % 24) - 12,
    tss = rel(ss),
    tsr = rel(sr);
  const Lss = (x: number) => 12.4 - 9.248 * x + 2.892 * x * x - 0.3343 * x ** 3,
    Lsr = (x: number) => 9.6 + 12.2 * x + 5.62 * x * x + 0.86 * x ** 3;
  let L: number;
  if (tss > -1 && tss < 4) L = Lss(tss);
  else if (tsr > -3 && tsr < 1) L = Lsr(tsr);
  else if (tss >= 4 && tsr <= -3) L = 0;
  else {
    const a = sr + 1,
      b = ss - 1,
      u = Math.min(1, Math.max(0, wrap(t - a, 24) / wrap(b - a, 24))),
      l0 = Lsr(1),
      l1 = Lss(-1);
    L = l0 + (l1 - l0) * u + (43 - (l0 + l1) / 2) * Math.sin(Math.PI * u);
  }
  return { L: Math.max(0, L), sunrise: sr, sunset: ss, lmt: t };
}

/** 空間波の式の付け足し */
export interface SkyWaveOpts extends DayPlace {
  /** 放射電力 [kW]（省くと 1） */
  pkW?: number;
  /** 塔の高さ [波長]（0 は短いアンテナ） */
  tower?: number;
  /** 日本の標準時 [時]。省くと夜（Lt = 0） */
  jst?: number;
  /** 経路の中点の地磁気緯度 [度]（省くと lat・lon から求める） */
  phi?: number;
  /** 偏波の損失 [dB] */
  lp?: number;
}

/** 空間波の電界強度と、式の中の値 */
export interface SkyWave {
  /** 電界強度 [dBµV/m] */
  E: number;
  /** 300 V 基準の夜の電界強度 [dBµV/m] */
  E0: number;
  /** 垂直の指向性 [dB] */
  Gv: number;
  /** 時刻による損失 [dB] */
  Lt: number;
  /** 1 ホップの仰角 [度] */
  el: number;
  /** 斜めの距離 [km] */
  p: number;
  /** 損失の係数 */
  k: number;
  /** 地磁気緯度 [度] */
  phi: number;
  /** 日の出・日の入り（地方平均時 [時]）。jst を省いたときは undefined */
  sunrise: number | undefined;
  sunset: number | undefined;
}

/**
 * 空間波の電界強度 [dBµV/m] を返す（ITU-R P.1147-4 の式 (1)）。E = V + A − 20 log p − La − Lt − Lp（GS・Lr は 0。Lp は o.lp で、既定 0）。
 * V = 10 log P[kW] + GV（垂直の指向性。塔の高さ o.tower [波長] と 1 ホップの仰角から計算。P.1147 の図 1 の曲線と、短いアンテナで 1 dB 以内）、
 * A = 107、p = √(d² + 40000)、La = k·√(p/1000)、k = 2π + 4.95 tan²Φ（Φ は経路の中点の地磁気緯度。日本で約 26.8°で k ≈ 7.5）。
 * Lt は hourlyLoss。o.lat・o.lon は経路の中点（既定は日本の中ほど）。
 * P.1147-4 の式で周波数が入るのは、A の LF（110.2）と MF（107）の別と、海の利得 GS（入れていない）だけで、中波の中では周波数によらない。
 * そのため _fkHz は使わない（呼び方を地上波とそろえるため残す）。
 * P.1147 が保証するのは 50〜12000 km。50 km より近い所も同じ式で返すが、確かめられていない
 */
export function skyWave(_fkHz: number, dKm: number, o: SkyWaveOpts = {}): SkyWave {
  const lat = o.lat ?? 35,
    lon = o.lon ?? 137,
    phi = Math.max(-60, Math.min(60, o.phi ?? geomagLat(lat, lon))),
    p = Math.sqrt(dKm * dKm + 40000),
    k = TAU + 4.95 * Math.tan(phi * D2R) ** 2;
  const el = elevation(dKm),
    Gv = 20 * Math.log10(Math.max(1e-6, towerPattern(o.tower || 0, el))) + towerGain(o.tower || 0),
    E0 = 107 - 20 * Math.log10(p) - k * Math.sqrt(p / 1000);
  const lt =
    o.jst === undefined
      ? { L: 0, sunrise: undefined, sunset: undefined }
      : hourlyLoss(o.jst, { month: o.month, day: o.day, lat, lon });
  return {
    E: 10 * Math.log10(o.pkW ?? 1) + Gv + E0 - lt.L - (o.lp || 0),
    E0,
    Gv,
    Lt: lt.L,
    el,
    p,
    k,
    phi,
    sunrise: lt.sunrise,
    sunset: lt.sunset,
  };
}

/** 空間波の経路 1 本。us は地上波からの遅れ [µs]、db は全体を 0 dB とした強さ */
export interface Hop {
  hops: number;
  us: number;
  db: number;
}

/** 2 ホップを 1 ホップより弱くする量 [dB]（目安） */
const HOP2_DB = 8;
/** これより近くは 1 ホップだけ [km] */
const HOP2_FROM = 250;

/**
 * 空間波を 1 ホップと 2 ホップに分けた経路を返す。P.1147 は合計しか出さないので、
 * 2 ホップを 1 ホップより 8 dB 弱いとして分ける（2 ホップは地面の反射と電離層の吸収が 1 回ずつ多い。8 dB は目安）。250 km より近くは 1 ホップだけ
 */
export function skyHops(dKm: number): Hop[] {
  if (dKm < HOP2_FROM) return [{ hops: 1, us: skyDelay(dKm, 1), db: 0 }];
  const r = 10 ** (-HOP2_DB / 10),
    t = 10 * Math.log10(1 + r);
  return [
    { hops: 1, us: skyDelay(dKm, 1), db: -t },
    { hops: 2, us: skyDelay(dKm, 2), db: -HOP2_DB - t },
  ];
}
