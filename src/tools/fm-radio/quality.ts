/**
 * 音の SINAD の見積もり。送受信の計算で先に測った表を引く。
 * 聞こえる範囲のバーは 280 地点分をドラッグ中のコマごとに求めるので、1 地点ずつ測る（数十 ms）代わりに使う。
 * 表は、振幅 0.8 の 1 kHz の音と、番組のある 2 局（混信）を measure.ts で測った値
 */
import { clamp } from '@lib/num/clamp';
import type { Point } from './reception';
import type { Setup } from './scenes';

type Row = readonly number[];
/** 放送と受信の組み合わせ。モノラルの放送は mono で引く */
type Mode = 'auto' | 'stereo' | 'mono';

/** 反射波 1 本。行は強さの差 [dB]、列は遅れの差 [µs] */
const ECHO = {
  db: [-30, -20, -15, -10, -7, -4, -2, 0],
  us: [0.5, 1, 2, 4, 7, 12, 20, 40],
  q: [
    [73, 73, 72, 68, 62, 58, 56, 55],
    [72, 72, 70, 61, 52, 48, 46, 45],
    [72, 72, 67, 55, 47, 43, 41, 40],
    [73, 70, 61, 49, 41, 39, 35, 35],
    [73, 69, 59, 45, 38, 36, 32, 32],
    [73, 70, 60, 41, 34, 33, 28, 29],
    [73, 72, 60, 38, 31, 30, 26, 26],
    [60, 50, 38, 24, 18, 19, 19, 19],
  ],
} as const;

/** 混信。行は周波数の差 [kHz]、列は聴く局の強さの差 [dB]（IF の帯域幅 200 kHz） */
const INTF: { khz: Row; du: Row } & Record<Mode, readonly Row[]> = {
  khz: [0, 1, 10, 25, 38, 50, 62, 75, 87, 100, 115, 130, 150, 200],
  du: [-20, -10, -5, 0, 3, 6, 10, 20, 40],
  auto: [
    [-37, -38, -39, -8, 7, 12, 17, 28, 48],
    [-37, -38, -39, -7, 7, 12, 17, 28, 48],
    [-37, -38, -40, -5, 5, 9, 14, 25, 45],
    [-37, -39, -40, 0, -2, 1, 5, 15, 35],
    [-37, -37, -35, 5, -2, -2, 2, 12, 32],
    [-36, -35, -34, 7, 1, 0, 4, 14, 34],
    [-38, -39, -40, 5, 9, 8, 10, 20, 40],
    [-37, -36, -39, -1, 36, 28, 25, 31, 51],
    [-46, -27, -30, -2, 43, 35, 33, 41, 61],
    [-29, -24, -20, 3, 34, 34, 34, 49, 69],
    [-22, -11, 0, 29, 43, 47, 51, 61, 73],
    [-9, 36, 49, 54, 57, 60, 64, 74, 74],
    [57, 65, 69, 76, 78, 80, 82, 83, 83],
    [75, 85, 86, 86, 85, 85, 84, 83, 83],
  ],
  stereo: [
    [-37, -38, -39, -9, 7, 12, 17, 28, 48],
    [-37, -38, -39, -8, 7, 12, 17, 28, 48],
    [-37, -38, -40, -7, 5, 9, 14, 25, 45],
    [-37, -39, -40, -8, -2, 1, 5, 15, 35],
    [-37, -37, -35, -9, -5, -2, 2, 12, 32],
    [-36, -35, -34, -7, -3, 0, 4, 14, 34],
    [-38, -39, -41, -3, 3, 6, 10, 20, 40],
    [-37, -36, -38, -1, 14, 17, 21, 31, 51],
    [-46, -27, -30, -3, 22, 27, 31, 41, 61],
    [-28, -24, -20, 0, 28, 35, 39, 49, 69],
    [-22, -11, 0, 37, 44, 47, 51, 61, 73],
    [-9, 44, 49, 54, 57, 60, 64, 74, 74],
    [57, 65, 69, 76, 78, 80, 82, 83, 83],
    [75, 85, 86, 86, 85, 85, 84, 83, 83],
  ],
  mono: [
    [-45, -45, -46, -4, 14, 17, 21, 31, 51],
    [-45, -45, -45, -4, 14, 17, 21, 31, 51],
    [-44, -44, -44, -3, 14, 18, 22, 32, 52],
    [-44, -44, -45, 4, 19, 22, 26, 36, 56],
    [-44, -44, -44, 8, 27, 30, 34, 44, 64],
    [-44, -44, -44, 9, 36, 39, 43, 53, 73],
    [-44, -44, -44, 6, 47, 51, 55, 65, 85],
    [-44, -44, -47, 0, 48, 62, 68, 78, 98],
    [-50, -33, -32, -1, 48, 64, 77, 88, 107],
    [-31, -23, -20, 4, 52, 67, 81, 91, 110],
    [-22, -10, 2, 63, 77, 87, 92, 102, 111],
    [-8, 77, 89, 94, 97, 100, 104, 111, 111],
    [96, 106, 110, 111, 111, 111, 111, 111, 111],
    [98, 108, 110, 111, 111, 111, 111, 111, 111],
  ],
};

/** 雑音。列は CNR [dB] */
const NOISE: { cnr: Row; auto: Row; mono: Row } = {
  cnr: [-5, 0, 3, 5, 8, 10, 13, 15, 20, 30, 40, 50, 60],
  auto: [-2, 8, 13, 18, 23, 24, 27, 29, 34, 44, 54, 63, 68],
  mono: [-2, 8, 15, 20, 34, 44, 47, 49, 54, 64, 74, 81, 83],
};
/** 雑音。左右の差をいつも全部混ぜるとき */
const NOISE_STEREO: { cnr: Row; q: Row } = {
  cnr: [-5, 0, 5, 8, 10, 20, 30, 40, 50, 70],
  q: [0, 4, 14, 21, 24, 34, 44, 54, 63, 70],
};
/**
 * 搬送波が IF フィルタの端へ寄った量 [kHz]（帯域幅 200 kHz・最大周波数偏移 75 kHz のときの、同調のずれに当たる）。
 * lost は、フィルタから外れて目減りする CNR [dB]
 */
const DETUNE: { khz: Row; q: Row; lost: Row } = {
  khz: [0, 20, 40, 50, 60, 75, 90, 100, 115],
  q: [80, 60, 53, 28, 22, 15, 8, 3, -12],
  lost: [0, 0, 0, 8, 14, 20, 24, 28, 35],
};
/** 大きすぎる周波数偏移 [kHz] */
const OVERDEV: { khz: Row; mono: Row; stereo: Row } = {
  khz: [90, 100, 125, 150],
  mono: [83, 79, 52, 20],
  stereo: [70, 57, 50, 23],
};

/** 自動車の雑音が 50 回/秒のときの、その雑音だけの SINAD。列は CNR [dB] */
const SPARK: { rate: number; cnr: Row; auto: Row; mono: Row } = {
  rate: 50,
  cnr: [-5, 0, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90],
  auto: [4, 16, 18, 19, 20, 23, 26, 31, 36, 42, 58, 70],
  mono: [4, 16, 18, 19, 21, 24, 29, 34, 39, 47, 77, 89],
};
/** ディエンファシスの時定数 [µs] による、雑音の SINAD の増減 [dB] */
const DE: { us: Row; auto: Row; mono: Row } = { us: [0, 50, 75], auto: [-5, 0, 1.5], mono: [-9, 0, 3] };
/**
 * 振幅制限を切ったときの SINAD の増減 [dB]。雑音（列は CNR [dB]）、反射波（遅れの差 [µs]）、混信（周波数の差 [kHz]）。
 * 弱い混信でも、IF フィルタの端にかかると振幅が変わって聞こえる
 */
const NO_LIMITER = {
  noise: { cnr: [3, 8, 15], auto: [0, -5, -4], mono: [0, -12, -17] },
  echo: { us: [1, 4, 7, 12], q: [-20, -24, -12, -11] },
  intf: {
    khz: [10, 25, 50, 75, 100, 130, 150, 200],
    auto: [0, 0, 0, -9, -18, -20, -6, 0],
    mono: [-3, -8, -19, -25, -26, -36, -14, 0],
  },
} as const;

/** 折れ線で表を引く。範囲の外は端の値 */
function lookup(xs: Row, ys: Row, x: number): number {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++)
    if (x <= xs[i]) return ys[i - 1] + ((ys[i] - ys[i - 1]) * (x - xs[i - 1])) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
}
const lookup2 = (rows: Row, cols: Row, table: readonly Row[], row: number, col: number): number =>
  lookup(
    rows,
    table.map((r) => lookup(cols, r, col)),
    row,
  );

/** 反射波 1 本による音の歪みだけの SINAD [dB]。db は直接波などのいちばん強い経路との差、us は遅れの差 */
export const echoQuality = (db: number, us: number): number =>
  db < -42 || us < 0.3 ? 80 : lookup2(ECHO.db, ECHO.us, ECHO.q, db, us) + Math.max(0, -30 - db);

/** 混信による歪みだけの SINAD [dB]。du は聴く局の強さの差、khz は周波数の差 */
export const intfQuality = (mode: Mode, du: number, khz: number): number =>
  lookup2(INTF.khz, INTF.du, INTF[mode], khz, du);

const powerOf = (q: number) => 10 ** (-q / 10);

/** 見積もりに使う受信機の条件 */
type Receiver = Pick<Setup, 'ifbw' | 'impulse' | 'de' | 'limiter'>;
/** 聴く局 */
interface Heard {
  cnr: number;
  /** 同調している周波数とのずれ [kHz] */
  detune: number;
  mode: Mode;
  /** 最大周波数偏移 [kHz] */
  dev: number;
  /** もう一方の局。du は聴く局の強さの差 [dB]、khz は周波数の差 */
  intf: { du: number; khz: number } | null;
}

/** 混信の表を、IF の帯域幅 bw [kHz] に合わせて引く。帯域幅が変わると、離れた局が届き始める周波数の差が動く */
function intfAt(mode: Mode, du: number, khz: number, bw: number): number {
  const q = intfQuality(mode, du, khz),
    shift = ((200 - bw) / 2) * clamp((khz - 50) / 50, 0, 1);
  if (!shift) return q;
  if (shift > 0) return intfQuality(mode, du, khz + shift * (1 - clamp(du / 20, 0, 0.5)));
  /* 広げたとき、聴く局が強ければ、届いた局の音は聴く局の強さの分だけ抑えられる */
  const near = intfQuality(mode, du, khz + shift),
    held = Math.min(q, du + (mode === 'mono' ? 55 : 31));
  return Math.max(near, near + (held - near) * clamp(du / 6, 0, 1));
}

/** 1 局を聴いたときの、雑音・フィルタの端への寄り・過大な偏移・点火の雑音・混信による余計な音の割合 */
function badness({ ifbw, impulse, de, limiter }: Receiver, { cnr, detune, mode, dev, intf }: Heard): number {
  /* 偏移が小さいとパイロットが弱くて同期せず、モノラルになる */
  const m = dev < 34 ? 'mono' : mode,
    kind = m === 'mono' ? 'mono' : 'auto',
    bw = ifbw / 1000,
    loud = 20 * Math.log10(Math.min(dev, 100) / 75),
    /* 通す幅が狭いほど、偏移が大きいほど、搬送波の振れがフィルタの端に届く */
    edge = Math.max(0, detune + (200 - bw) / 2 + (bw === 200 ? 0 : 0.8 * (dev - 75))),
    lost = cnr - lookup(DETUNE.khz, DETUNE.lost, edge),
    /* しきい値の近くでは、帯域幅で決まる雑音の量が影響する */
    c = lost + 10 * Math.log10(200 / bw) * clamp((13 - lost) / 5, 0, 1),
    base =
      m === 'stereo' && c > 0
        ? lookup(NOISE_STEREO.cnr, NOISE_STEREO.q, c)
        : lookup(NOISE.cnr, NOISE[kind], c) + Math.min(0, c + 5),
    noise =
      base +
      lookup(DE.us, DE[kind], de * 1e6) +
      (limiter ? 0 : lookup(NO_LIMITER.noise.cnr, NO_LIMITER.noise[kind], c));
  let bad = powerOf(noise + (c > 8 ? loud : 0)) + powerOf(lookup(DETUNE.khz, DETUNE.q, edge));
  if (dev > 90) bad += powerOf(lookup(OVERDEV.khz, mode === 'mono' ? OVERDEV.mono : OVERDEV.stereo, dev));
  if (impulse > 0) bad += powerOf(lookup(SPARK.cnr, SPARK[kind], c) + loud) * (impulse / SPARK.rate);
  if (intf)
    bad += powerOf(
      intfAt(m, intf.du, intf.khz, bw) +
        loud +
        (limiter ? 0 : lookup(NO_LIMITER.intf.khz, NO_LIMITER.intf[kind], intf.khz)),
    );
  return bad;
}

/** 地点の聞こえやすさ [dB]。b は B 局のほうがよく聞こえる。それぞれの局を聴こうとしたときの値の、良いほうを採る */
export function quality(s: Setup, o: Pick<Point, 'rays' | 'best' | 'cnr' | 'b'>): { q: number; b: boolean } {
  const khz = s.tx2.off / 1000;
  let bad = badness(s, {
    cnr: o.cnr,
    detune: Math.abs(s.tune) / 1000,
    mode: s.stereo ? s.mode : 'mono',
    dev: s.dev / 1000,
    intf: o.b && { du: -o.b.du, khz },
  });
  for (const p of o.rays)
    if (p !== o.best) {
      const us = Math.abs(p.us - o.best.us),
        q = echoQuality(p.R - o.best.R, us);
      bad += powerOf(q + (s.limiter || us < 0.3 ? 0 : lookup(NO_LIMITER.echo.us, NO_LIMITER.echo.q, us)));
    }
  const qa = -10 * Math.log10(bad);
  if (!o.b) return { q: qa, b: false };
  const qb =
    -10 *
    Math.log10(
      badness(s, {
        cnr: o.cnr + o.b.du,
        detune: Math.abs(s.tune - s.tx2.off) / 1000,
        mode: s.mode,
        dev: 75,
        intf: { du: o.b.du, khz },
      }),
    );
  return { q: Math.max(qa, qb), b: qb > qa };
}

/** 聞こえる範囲のバーの濃さ 0〜1。14 dB で聞こえ始め、40 dB で良好 */
export const audible = (q: number): number => clamp((q - 14) / 26, 0, 1);

/** SINAD の評価 */
export const GRADES = ['良好', '雑音あり', '聴取困難'] as const;
export const gradeOf = (sinad: number): 0 | 1 | 2 => {
  const v = Math.round(sinad);
  return v >= 40 ? 0 : v >= 15 ? 1 : 2;
};
