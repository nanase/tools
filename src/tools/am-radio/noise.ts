/**
 * 雑音（ITU-R P.372-16 の値の大気雑音と人工雑音）・受信アンテナ・建物の弱まりと、電界強度から芯の雑音の比を求める式。DOM に依存しない。
 * 最新の P.372-18（2026）でも、人工雑音の表 1 の c・d と、雑音の電界強度の式 (7) は -16 と同じ。大気雑音の地図（図 13a〜36a）は -18 では読み直していない
 */

/** 人工雑音の場所の鍵 */
export type AreaKey = 'city' | 'resid' | 'rural' | 'quiet';

/** 人工雑音 Fa = c − d·log10(f[MHz]) [dB] の係数（P.372 の表 1）。name は画面に出す名前 */
export const AREA: Readonly<Record<AreaKey, { name: string; c: number; d: number }>> = {
  city: { name: '都市', c: 76.8, d: 27.7 },
  resid: { name: '住宅地', c: 72.5, d: 27.7 },
  rural: { name: '田園', c: 67.2, d: 27.7 },
  quiet: { name: '静かな田園', c: 53.6, d: 28.6 },
};

/** 人工雑音の Fa [dB] を返す */
export const manMade = (area: AreaKey, fkHz: number): number => AREA[area].c - AREA[area].d * Math.log10(fkHz / 1000);

/** 季節の鍵 */
export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

/**
 * 大気雑音（空電）の 1 MHz の Fam [dB]。P.372-16 の図 13a〜36a（季節 × 4 時間ごとの世界地図）を、日本の中ほど（35°N 135〜140°E）で
 * 読み取った値。等高線は 5 dB おきで、読み取りの幅は ±3 dB ほど。並びは 0〜4・4〜8・8〜12・12〜16・16〜20・20〜24 時（地方時）
 */
export const ATM: Readonly<Record<Season, readonly number[]>> = {
  winter: [65, 62, 34, 37, 52, 68],
  spring: [72, 62, 38, 42, 57, 72],
  summer: [76, 62, 42, 57, 63, 77],
  autumn: [73, 62, 38, 47, 58, 74],
};

/** 冬・春・夏・秋の順（中ほどの月は 1・4・7・10 月） */
const SEASONS = [ATM.winter, ATM.spring, ATM.summer, ATM.autumn];

/**
 * 大気雑音 Fa [dB] を返す。jst は時刻、month は月。季節の中ほどの月（1・4・7・10 月）と 4 時間の区切りの中ほどの時刻の間を直線でつなぐ。
 * 周波数は 1 MHz からの差を、P.372 の図 b（周波数の変わり方）の読み取りに合わせ、Fa = Fam − s·log2(f/1 MHz)、
 * s = 7 + 0.17·max(0, 70 − Fam) [dB/オクターブ] で直す（中波の範囲でだけ使う）
 */
export function atmNoise(fkHz: number, jst: number, month: number): number {
  const at = (s: number, h: number) => {
    const x = ((((h - 2) % 24) + 24) % 24) / 4,
      i = Math.floor(x),
      u = x - i;
    return SEASONS[s][i % 6] * (1 - u) + SEASONS[s][(i + 1) % 6] * u;
  };
  const m = (((month - 1) % 12) + 12) % 12,
    x = m / 3,
    i = Math.floor(x),
    u = x - i,
    fam = at(i % 4, jst) * (1 - u) + at((i + 1) % 4, jst) * u;
  return fam - (7 + 0.17 * Math.max(0, 70 - fam)) * Math.log2(fkHz / 1000);
}

/** Fa [dB] の雑音の、帯域 b [Hz] の電界強度 [dBµV/m] を返す（P.372 の、短い垂直のアンテナの式。P.372-18 では式 (7)） */
export const noiseField = (fa: number, fkHz: number, b = 9000): number =>
  fa + 20 * Math.log10(fkHz / 1000) + 10 * Math.log10(b) - 95.5;

/** 受信アンテナの鍵 */
export type AntennaKey = 'bar' | 'barL' | 'rod' | 'wire' | 'loop';

/** 受信アンテナ。kind は芯の ant.kind、fr は受信機の中の雑音を外の雑音と同じ物差しに直した値 [dB] */
export interface Antenna {
  name: string;
  kind: string;
  fr: number;
}

/**
 * 受信アンテナ。kind は芯の ant.kind（bar・loop は 8 の字、それ以外は無指向）。fr は受信機の中の雑音を、外の雑音と同じ物差し
 * （dB above kT0b、電界に換算）に直した値。小さなアンテナは効率が低いので、受信機の雑音が電界に換算すると大きくなる。
 * bar は、ポケットラジオの感度の目安「1 mV/m で S/N 26 dB（変調度 30 %）」が fr ≈ 80 dB にあたることからの推定。
 * rod は伸縮式の短いロッド（1 m ほど）。実効高は約 0.5 m あるが、数 pF の容量で同調回路（数百 pF）につなぐので、電圧が 1/20〜1/30 に分かれ、
 * バーより 5 dB ほど悪いとみた（多くのポケットラジオは AM でロッドを使わない）。wire は外に張った 10 m ほどの線で、受信機の雑音は外の雑音より十分低い。
 * どれも確かでない目安
 */
export const ANTENNAS: Readonly<Record<AntennaKey, Antenna>> = {
  bar: { name: 'バーアンテナ（小さなラジオ）', kind: 'bar', fr: 80 },
  barL: { name: 'バーアンテナ（据え置き）', kind: 'bar', fr: 70 },
  rod: { name: 'ロッドアンテナ（短い）', kind: 'rod', fr: 85 },
  wire: { name: '外に張ったワイヤ', kind: 'wire', fr: 60 },
  loop: { name: 'ループアンテナ', kind: 'loop', fr: 55 },
};

/** 建物の鍵 */
export type WallKey = 'out' | 'wood' | 'rc' | 'rcDeep';

/** 建物の中での弱まり db [dB]。中波の目安（木造は数 dB、鉄筋コンクリートは 10〜30 dB）。確かでない */
export const WALLS: Readonly<Record<WallKey, { name: string; db: number }>> = {
  out: { name: '屋外', db: 0 },
  wood: { name: '木造', db: 5 },
  rc: { name: '鉄筋コンクリート（窓ぎわ）', db: 15 },
  rcDeep: { name: '鉄筋コンクリート（奥）', db: 28 },
};

/** 雑音の見積もりの条件 */
export interface BudgetOpts {
  fkHz?: number;
  jst?: number;
  month?: number;
  area?: AreaKey;
  ant?: AntennaKey;
}

/** 雑音の見積もり。Fa [dB]（大気・人工・合計）、雑音の電界強度 [dBµV/m]（外・受信機）、芯に渡す比 [dB] */
export interface Budget {
  faAtm: number;
  faMan: number;
  fa: number;
  en: number;
  enRx: number;
  cnr: number;
  rxcnr: number;
}

/**
 * 電界強度 E [dBµV/m] から、芯に渡す cnr・rxcnr（9 kHz の帯域で、基準の搬送波との比）を返す。大気雑音と人工雑音は電力で足す
 */
export function budget(E: number, o: BudgetOpts = {}): Budget {
  const f = o.fkHz ?? 1000,
    faAtm = atmNoise(f, o.jst ?? 12, o.month ?? 1),
    faMan = manMade(o.area ?? 'resid', f),
    fa = 10 * Math.log10(10 ** (faAtm / 10) + 10 ** (faMan / 10)),
    a = ANTENNAS[o.ant ?? 'bar'];
  const en = noiseField(fa, f),
    enRx = noiseField(a.fr, f);
  return { faAtm, faMan, fa, en, enRx, cnr: E - en, rxcnr: E - enRx };
}
