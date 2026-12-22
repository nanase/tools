/** 受信の見積もり（計算の芯を回さない、式だけの目安）。DOM に依存しない */

import { TAU } from '@lib/radio/dsp';
import { diffuse, pattern } from './antenna';
import { ifMag } from './filters';
import { hilbertTaps, LINK_DEFAULTS, type LinkInput, type LinkParams } from './link';
import { MEASURE_FS } from './measure';
import { PROG_FC } from './program';

/** 求めた等価雑音帯域幅（鍵は IF の帯域幅 [Hz]） */
const ENBW = new Map<number, number>();

/** IF フィルタの等価雑音帯域幅 [Hz] を返す */
export function enbw(ifbw: number): number {
  const got = ENBW.get(ifbw);
  if (got !== undefined) return got;
  let s = 0;
  for (let f = -24000; f < 24000; f += 10) s += ifMag(ifbw, f) ** 2 * 10;
  if (ENBW.size < 64) ENBW.set(ifbw, s);
  return s;
}

/** 片側の側波帯の見積もりの周波数の刻み [Hz] と、端 [Hz] */
const SSB_STEP = 10,
  SSB_EDGE = 24000;
/** ヒルベルト変換の振幅の特性 A(f)（0〜SSB_EDGE を SSB_STEP おき、48 kHz）。初めて使うときに作る */
let hilbertMag: Float64Array | null = null;

/** ヒルベルト変換の振幅の特性 A(|f|) を返す（1 に近いほど、反対側の側波帯をよく消す） */
function hilbertAt(f: number): number {
  if (!hilbertMag) {
    const h = hilbertTaps(),
      half = (h.length - 1) / 2,
      n = SSB_EDGE / SSB_STEP + 1;
    hilbertMag = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const w = (TAU * i * SSB_STEP) / MEASURE_FS;
      let a = 0;
      for (let t = 1; t <= half; t += 2) a += 2 * h[half + t] * Math.sin(w * t);
      hilbertMag[i] = a;
    }
  }
  return hilbertMag[Math.min(hilbertMag.length - 1, Math.round(Math.abs(f) / SSB_STEP))];
}

/** 片側の側波帯の見積もり（鍵は 帯域幅・同調のずれ・側） */
const SSB = new Map<string, { bw: number; hs: number }>();

/**
 * 片側の側波帯を選ぶ同期検波の、音の雑音の帯域 bw [Hz] と、試験音の側波帯の利得 hs を返す。両側（sync）なら bw は ENBW、hs は (Hu + Hl)/2。
 * 検波は zr ∓ H{zi} なので、搬送波から +f の成分は 1 ± A(f)、−f の成分は 1 ∓ A(f) 倍になる（A はヒルベルト変換の振幅の特性）。
 * bw は IF を通った雑音にその 2 乗をかけて足した値を、両側の検波（倍率 1）と同じ物差しにしたもの。理想の A = 1 なら 2·ENBW で、両側より 3 dB 悪い。
 * 実際の 63 タップは低い周波数で A が 1 より小さく、反対側を消しきれないので、差は 3 dB より小さい（IF 6 kHz で約 2.3 dB）
 */
function ssbOf(ifbw: number, tune: number, det: 'usb' | 'lsb'): { bw: number; hs: number } {
  const key = `${ifbw} ${tune} ${det}`,
    got = SSB.get(key);
  if (got) return got;
  const sgn = det === 'usb' ? 1 : -1;
  let bw = 0;
  for (let f = -SSB_EDGE; f < SSB_EDGE; f += SSB_STEP) {
    const g = 1 + sgn * Math.sign(f) * hilbertAt(f);
    bw += ifMag(ifbw, f - tune) ** 2 * g * g * SSB_STEP;
  }
  const a1 = hilbertAt(1000),
    hu = ifMag(ifbw, 1000 - tune),
    hl = ifMag(ifbw, 1000 + tune),
    r = { bw, hs: (det === 'usb' ? hu * (1 + a1) + hl * (1 - a1) : hl * (1 + a1) + hu * (1 - a1)) / 2 };
  if (SSB.size < 256) SSB.set(key, r);
  return r;
}

/** S/(N+D) [dB] を SINAD の定義 (S+N+D)/(N+D) [dB] に直して返す */
export const toSinad = (x: number): number => 10 * Math.log10(1 + 10 ** (x / 10));

/**
 * 閃光 1 回のエネルギーの平均（主な放電の尖頭値の 2 乗を 1 として）。強さのばらつき ±6 dB の 2 乗の平均 1.350 と、
 * 先駆け 12 個・帰還雷撃 1〜5 回・パチパチの和 2.183 の積（link.ts の閃光の乱数の式から。2 万回の試しで 2.91）
 */
const FLASH_E = 1.35 * 2.183;

/** 見積もりの値 [dB] */
export interface Estimate {
  /** IF の後の搬送波の電力 */
  carrier: number;
  /** 搬送波と、ガウス雑音（外の雑音と受信機の雑音）の比 */
  cn: number;
  /** ガウス雑音だけの音の SINAD */
  snr: number;
  /** 試験音の側波帯と混信の電力の比 */
  sir: number;
  /** 雑音と混信を足した SINAD */
  total: number;
  /** 家電の雑音と雷の空電の平均の電力も雑音に足した値 */
  cnAll: number;
  snrAll: number;
  totalAll: number;
  /** 家電の雑音だけ・雷の空電だけとの比 */
  cnBuzz: number;
  cnSferics: number;
  /**
   * 信号の側から見た雑音 [dB]（基準の搬送波との比）。IF の等価雑音帯域の雑音（外の雑音・受信機の雑音・家電・雷の平均）の電力を、
   * 聴きたい局の搬送波が受ける利得（建物・アンテナの向き・同調のずれによる IF の利得）で割った値。e0 を足すと、建物の外・無指向のアンテナの
   * 電界強度 [dBµV/m] の物差しになり、聴きたい局の電界強度との差がその場の CNR になる（揺らぎのない 1 経路なら cnAll と同じ）
   */
  sideNoise: number;
}

/** 雑音の電力（9 kHz の帯域、受信機の所、基準の搬送波との比）の内訳 */
interface Noise9 {
  /** 外の雑音（建物とアンテナの受け方を含む）と受信機の雑音 */
  n9: number;
  /** 家電の雑音 */
  nb9: number;
  /** 雷の空電の平均 */
  ns9: number;
}

/** 雑音と搬送波の利得を求めるのに要る条件（既定の値を補った後） */
type NoiseInput = Pick<LinkInput, 'wall' | 'ant' | 'deg' | 'tune' | 'buzz' | 'sferics'> &
  Pick<LinkParams, 'cnr' | 'rxcnr' | 'ifbw'>;

/** 雑音の電力の内訳を返す。cnr は外の雑音との比 [dB]（省くと q.cnr。時刻を変えて求めるときに渡す） */
function noise9(q: NoiseInput, cnr = q.cnr): Noise9 {
  const ant = q.ant,
    wall = 10 ** (-(q.wall || 0) / 20),
    n9 = 10 ** (-cnr / 10) * wall * wall * diffuse(ant) + 10 ** (-q.rxcnr / 10),
    b = q.buzz,
    sp9 = q.sferics || {};
  const bdb = b?.db ?? Number.NEGATIVE_INFINITY,
    nb9 = b && bdb > -200 ? 10 ** (bdb / 10) * pattern(ant, b.deg ?? 90) ** 2 : 0;
  const rate = sp9.rate ?? 0,
    ns9 = rate > 0 ? ((rate / 60) * 10 ** ((sp9.db ?? 20) / 10) * wall * wall * diffuse(ant) * FLASH_E) / 9000 : 0;
  return { n9, nb9, ns9 };
}

/** 聴きたい局の搬送波が受ける振幅の利得（建物・アンテナの向き・同調のずれによる IF の利得） */
const carrierGain = (q: NoiseInput): number =>
  10 ** (-(q.wall || 0) / 20) * pattern(q.ant, q.deg || 0) * ifMag(q.ifbw, q.tune || 0);

/**
 * 信号の側から見た雑音 [dB]（Estimate の sideNoise と同じ）を返す。cnr を渡すと、外の雑音だけをその比 [dB] に替えて求める
 * （時刻のグラフで、時刻ごとの大気雑音に替えるときに使う）
 */
export function sideNoise(p: LinkInput, cnr?: number): number {
  const q = { ...LINK_DEFAULTS, ...p },
    { n9, nb9, ns9 } = noise9(q, cnr ?? q.cnr);
  return 10 * Math.log10(((n9 + nb9 + ns9) * enbw(q.ifbw)) / 9000) - 20 * Math.log10(Math.max(carrierGain(q), 1e-12));
}

/**
 * 受信の見積もりを返す。p は芯の条件（linkOf の params でよい）。
 * 搬送波: 揺らがない成分（a·√(1 − fade)、位相 ph）は複素振幅で、揺らぐ成分（a²·fade）は電力で足し、同調のずれ tune の分の IF の利得 |H(tune)| をかける。
 * snr は、試験音 0.8 × 変調度 m の 1 kHz の正弦波（側波帯は IF の |H(1 kHz ∓ tune)| の平均で弱まる）と検波の後の雑音の比 m_t²/(N0·ENBW) から、
 * 包絡線検波のしきい値の分 10·log(1 + 10^((−2 − cn)/6))（measure に合わせた式）を引き、(S+N+D)/(N+D) に直す。
 * 混信は、IF を通った混信の局の電力（搬送波 × |H(off)|² と、program() と同じ形のスペクトルの番組の側波帯の分）の半分が音に出るとみる。
 * 空電は放電の尖頭値が大きく、平均の電力で足すと、聞こえ方（パチッという途切れ）より軽く出る。家電の雑音も揺れの形を見ない。
 * 選択性フェージング・過変調は入れない（それらは measure で測る）。同期検波で |tune| が 500 Hz を超えると PLL がロックしないが、見積もりはそれを見ない
 */
export function estimate(p: LinkInput): Estimate {
  const q = { ...LINK_DEFAULTS, ...p },
    ant = q.ant,
    wall = 10 ** (-(q.wall || 0) / 20),
    g = wall * pattern(ant, q.deg || 0),
    tune = q.tune || 0;
  let fr = 0,
    fi = 0,
    fp = 0;
  for (const c of q.paths || [{ a: 1 }]) {
    const a = c?.a ?? 1,
      f = Math.min(1, Math.max(0, c?.fade || 0)),
      k = a * Math.sqrt(1 - f),
      ph = c?.ph || 0;
    fr += k * Math.cos(ph);
    fi += k * Math.sin(ph);
    fp += a * a * f;
  }
  const c2 = Math.max(1e-18, g * g * (fr * fr + fi * fi + fp)),
    H0 = ifMag(q.ifbw, tune),
    car2 = c2 * H0 * H0,
    bw = enbw(q.ifbw);
  const ssb = q.det === 'usb' || q.det === 'lsb' ? ssbOf(q.ifbw, tune, q.det) : null,
    Hs = ssb ? ssb.hs : (ifMag(q.ifbw, 1000 - tune) + ifMag(q.ifbw, 1000 + tune)) / 2,
    /* 音に出る雑音の帯域。片側の側波帯は、ヒルベルト変換を通った雑音の分（ssbOf） */
    bwOut = ssb ? ssb.bw : bw,
    mt = 0.8 * q.m * Hs,
    sync = q.det !== 'env';
  const { n9, nb9, ns9 } = noise9(q);
  const cnOf = (n: number) => 10 * Math.log10(car2 / (n * (bw / 9000)));
  /* 包絡線検波のしきい値。cn が下がると、雑音が搬送波を食って音が落ちる（measure の値に合わせた目安） */
  const snOf = (n: number) => {
    const lin = 10 * Math.log10((mt * mt * c2 * 9000) / (n * bwOut));
    return sync ? lin : lin - 10 * Math.log10(1 + 10 ** ((-2 - cnOf(n)) / 6));
  };
  let pi = 0;
  for (const it of q.intf || []) {
    if (!it || !((it.a ?? 0) > 0)) continue;
    const a = (it.a ?? 0) * wall * pattern(ant, it.deg || 0),
      m = it.m ?? 0.8,
      off = (it.off ?? 0) - tune,
      H0i = ifMag(q.ifbw, off);
    let side = 0,
      sw = 0;
    for (let f = 100; f <= (it.bw ?? 7500); f += 100) {
      const S = 1 / (1 + (f / PROG_FC) ** 2) ** 2;
      sw += S;
      side += (S * (ifMag(q.ifbw, off + f) ** 2 + ifMag(q.ifbw, off - f) ** 2)) / 2;
    }
    side /= sw;
    pi += (a * a * (H0i * H0i + 0.09 * m * m * side)) / 2;
  }
  const sp = (mt * mt * c2) / 2,
    sir = pi > 0 ? 10 * Math.log10(sp / pi) : Number.POSITIVE_INFINITY,
    tot = (sn: number) => toSinad(-10 * Math.log10(10 ** (-sn / 10) + (pi > 0 ? 10 ** (-sir / 10) : 0)));
  const s0 = snOf(n9),
    s1 = snOf(n9 + nb9 + ns9);
  return {
    carrier: 10 * Math.log10(car2),
    cn: cnOf(n9),
    snr: toSinad(s0),
    sir,
    total: tot(s0),
    cnAll: cnOf(n9 + nb9 + ns9),
    snrAll: toSinad(s1),
    totalAll: tot(s1),
    cnBuzz: nb9 > 0 ? cnOf(nb9) : Number.POSITIVE_INFINITY,
    cnSferics: ns9 > 0 ? cnOf(ns9) : Number.POSITIVE_INFINITY,
    sideNoise: 10 * Math.log10(((n9 + nb9 + ns9) * bw) / 9000) - 20 * Math.log10(Math.max(g * H0, 1e-12)),
  };
}
