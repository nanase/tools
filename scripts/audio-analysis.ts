/**
 * 取り出した PCM から、前後で比べる特徴（聞こえの大きさとスペクトルの包絡）を求め、2 つの特徴を比べる。
 * scripts/audio-golden.ts が使う。ブラウザにも DOM にも依らない
 */
import { activeRatio, integrated, kWeight } from './loudness-meter';

/** 特徴の形式の版。式を変えたら上げる（版が違う記録は比べない） */
export const FEATURE_VERSION = 1;

/** 1/3 オクターブの帯域の中心 [Hz]（25 Hz から 20 kHz まで 30 本。1000 Hz の 2^(k/3) 倍） */
export const BAND_CENTERS: number[] = Array.from({ length: 30 }, (_, i) => 1000 * 2 ** ((i - 16) / 3));

/** 1 つの場面の音の特徴 */
export interface Feature {
  v: number;
  /** 標本化周波数 [Hz] */
  fs: number;
  /** 取り出した長さ [s] */
  sec: number;
  /** 聞こえの大きさ（ゲート付きの積分）[LUFS]。音が出ていなければ null */
  lufs: number | null;
  /** 音が出ていた区間の割合（0〜1） */
  active: number;
  /** ピーク [dBFS] */
  peak: number;
  /** 400 ms の聞こえの大きさ（ゲートを越えたもの）の 10・50・95 パーセンタイル [LUFS]。音が出ていなければ null。比べるのは 50・95 */
  spread: [number, number, number] | null;
  /** 全帯域の二乗平均（左右の和）[dB re 1]。音が出ていなければ null */
  total: number | null;
  /** BAND_CENTERS の各帯域の二乗平均（左右の和）[dB re 1]。0.01 dB に丸める */
  bands: number[];
}

/** 比べる許容の幅。理由は DEVELOPMENT.md の「音の出力の固定」 */
export interface Tolerance {
  /** 聞こえの大きさの差 [LU] */
  lufs: number;
  /** 帯域ごとの差 [dB]（帯域ごとの許容は bandTol が決める） */
  band: number;
  /** 400 ms の聞こえの大きさの分布（50・95 パーセンタイル）の差 [LU] */
  spread: number;
  /** 音が出ていた区間の割合の差 */
  active: number;
  /** ピークの差 [dB] */
  peak: number;
}

/**
 * 既定の許容の幅。3 回記録して比べたとき（間に main へ入ったのはファイルの移動だけ）、揺れのない 24 場面の差（3 組の最大）は、聞こえの大きさ 0.09 LU・
 * 帯域 1.7 dB・分布 0.24 LU・音のある区間 0.07・ピーク 0.45 dB が最大だった。許容の幅は、その 1.7〜4 倍に決めた。
 * 揺れの残る場面は TOL_LOOSE・TOL_WIDE（LOOSE・WIDE の場面）で比べる。理由は DEVELOPMENT.md の「音の出力の固定」
 */
export const TOL: Tolerance = { lufs: 0.15, band: 3, spread: 1, active: 0.15, peak: 1.5 };
/**
 * 揺れのある 21 場面の許容の幅。3 回の記録の差の最大（聞こえの大きさ 0.86 LU・帯域 11.9 dB・分布 4.6 LU・
 * 音のある区間 0.22・ピーク 4.9 dB）の 1.5〜2 倍
 */
export const TOL_LOOSE: Tolerance = { lufs: 1.5, band: 18, spread: 7, active: 0.35, peak: 8 };
/** 聞こえの大きさが 2 LU を越えて揺れた 2 場面（violin 2.23、chord-progression-midi-band 2.32）の許容の幅 */
export const TOL_WIDE: Tolerance = { lufs: 4, band: 18, spread: 7, active: 0.35, peak: 9 };

/**
 * 3 回記録して、差が既定の許容の幅を越えた場面。許容の幅を広げて比べる（根拠は DEVELOPMENT.md の「音の出力の固定」）。
 * 原因は場面ごとには調べていない。差が出たのは、音の出る時刻が実時間のタイマー（演奏の予約・アニメーションの歩み）で揺れる場面と、
 * 音のない時間が長く、短い音の位置と大きさが記録ごとに変わる場面
 */
export const LOOSE = [
  'b-tree',
  'binary-heap',
  'chord-progression',
  'chord-progression-midi',
  'chord-progression-midi-kv525',
  'counter-tick',
  'dictionary',
  'doppler',
  'expression-parsing',
  'fm-synthesizer',
  'jjy',
  'list-queue-stack',
  'organ',
  'pendulum-clock',
  'piano',
  'piano-action',
  'red-black-tree',
  'reverb',
  'sort',
  'spatial-audio',
  'state-machine',
];
/** 聞こえの大きさが 2 LU を越えて揺れた場面 */
export const WIDE = ['violin', 'chord-progression-midi-band'];
/** 場面の許容の幅 */
export const toleranceOf = (name: string): Tolerance =>
  WIDE.includes(name) ? TOL_WIDE : LOOSE.includes(name) ? TOL_LOOSE : TOL;

const log10 = Math.log10;
const round2 = (v: number) => Math.round(v * 100) / 100;
const db = (ms: number) => (ms > 0 ? 10 * log10(ms) : Number.NEGATIVE_INFINITY);

/** base64 の Float32 から、左右の標本を取り出す。並びは audio-tap の PcmDump と同じ（左 n 個、右 n 個） */
export function decodePcm(b64: string, n: number): [Float32Array, Float32Array] {
  const bytes = Buffer.from(b64, 'base64'),
    all = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  if (all.length !== n * 2) throw new Error(`標本の数が合いません: ${all.length} ≠ ${n * 2}`);
  return [all.subarray(0, n), all.subarray(n)];
}

/** 反復の radix-2 FFT（その場で変換。長さは 2 のべき） */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len,
      wr = Math.cos(ang),
      wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k,
          b = a + len / 2,
          tr = (re[b] as number) * cr - (im[b] as number) * ci,
          ti = (re[b] as number) * ci + (im[b] as number) * cr;
        re[b] = (re[a] as number) - tr;
        im[b] = (im[a] as number) - ti;
        re[a] = (re[a] as number) + tr;
        im[a] = (im[a] as number) + ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/** 1 回の変換の長さ。標本化周波数 48 kHz で 5.9 Hz 刻み */
const NFFT = 8192;

/**
 * 帯域ごとの二乗平均 [dB re 1]。ハン窓・半分ずつ重ねた区間の平均（Welch 法）で、左右のパワーの和を帯域ごとに足す。
 * 全帯域を足すと、25 Hz から 20 kHz の間の信号の二乗平均（左右の和）になる
 */
export function bandLevels(ch: Float32Array[], fs: number): number[] {
  const w = new Float64Array(NFFT);
  let sw2 = 0;
  for (let i = 0; i < NFFT; i++) {
    w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NFFT);
    sw2 += (w[i] as number) ** 2;
  }
  const half = NFFT / 2,
    psd = new Float64Array(half + 1),
    re = new Float64Array(NFFT),
    im = new Float64Array(NFFT);
  let frames = 0;
  for (const x of ch)
    for (let at = 0; at + NFFT <= x.length; at += half) {
      for (let i = 0; i < NFFT; i++) {
        re[i] = (x[at + i] as number) * (w[i] as number);
        im[i] = 0;
      }
      fft(re, im);
      /* 片側のパワー。Parseval の式で、二乗平均 = Σ|X|² / (N Σw²) */
      for (let k = 1; k < half; k++)
        psd[k] = (psd[k] as number) + (2 * ((re[k] as number) ** 2 + (im[k] as number) ** 2)) / (NFFT * sw2);
      frames++;
    }
  /* 区間の数で割る（左右は足したまま）。frames は左右の区間の合計なので、チャンネルの数を掛ける */
  const scale = frames ? ch.length / frames : 0,
    hz = fs / NFFT;
  return BAND_CENTERS.map((fc) => {
    const lo = fc * 2 ** (-1 / 6),
      hi = fc * 2 ** (1 / 6);
    let p = 0;
    for (let k = Math.ceil(lo / hz); k * hz < hi && k < half; k++) p += psd[k] as number;
    return p * scale;
  }).map(db);
}

/** 100 ms ごとの K 特性の二乗平均（左右の和）。loudness-meter の integrated・activeRatio へ渡す */
export function kBlocks(ch: Float32Array[], fs: number): number[] {
  const sub = Math.round(fs * 0.1),
    nb = Math.floor((ch[0] as Float32Array).length / sub),
    out = new Array<number>(nb).fill(0);
  const [f0, f1] = kWeight(fs);
  for (const x of ch) {
    let a0 = 0,
      a1 = 0,
      c0 = 0,
      c1 = 0;
    for (let i = 0; i < nb * sub; i++) {
      const v = x[i] as number,
        y = f0.b0 * v + a0,
        z = f1.b0 * y + c0;
      a0 = f0.b1 * v - f0.a1 * y + a1;
      a1 = f0.b2 * v - f0.a2 * y;
      c0 = f1.b1 * y - f1.a1 * z + c1;
      c1 = f1.b2 * y - f1.a2 * z;
      const k = Math.floor(i / sub);
      out[k] = (out[k] as number) + (z * z) / sub;
    }
  }
  return out;
}

/** 400 ms の区間（100 ms ずつずらす）の聞こえの大きさのうち、−70 LUFS のゲートを越えたものの 10・50・95 パーセンタイル */
function spreadOf(ms: number[]): [number, number, number] | null {
  const v: number[] = [];
  for (let i = 0; i + 4 <= ms.length; i++) {
    const l =
      -0.691 + db(((ms[i] as number) + (ms[i + 1] as number) + (ms[i + 2] as number) + (ms[i + 3] as number)) / 4);
    if (l > -70) v.push(l);
  }
  if (!v.length) return null;
  v.sort((a, b) => a - b);
  const at = (q: number) => v[Math.min(v.length - 1, Math.floor(q * v.length))] as number;
  return [round2(at(0.1)), round2(at(0.5)), round2(at(0.95))];
}

/** PCM（左右）から特徴を求める */
export function analyze(l: Float32Array, r: Float32Array, fs: number): Feature {
  const ch = [l, r],
    ms = kBlocks(ch, fs),
    lufs = integrated(ms),
    bands = bandLevels(ch, fs);
  let pk = 0,
    sq = 0;
  for (const x of ch)
    for (let i = 0; i < x.length; i++) {
      const a = Math.abs(x[i] as number);
      if (a > pk) pk = a;
      sq += a * a;
    }
  const total = l.length ? db(sq / l.length) : Number.NEGATIVE_INFINITY;
  return {
    v: FEATURE_VERSION,
    fs,
    sec: round2(l.length / fs),
    lufs: Number.isFinite(lufs) ? round2(lufs) : null,
    active: round2(activeRatio(ms)),
    peak: pk > 0 ? round2(20 * log10(pk)) : -200,
    spread: spreadOf(ms),
    total: Number.isFinite(total) ? round2(total) : null,
    bands: bands.map((b) => (Number.isFinite(b) ? round2(b) : -200)),
  };
}

/**
 * 帯域の床。基準の全体の二乗平均より 60 dB 以上小さい帯域か、−80 dB（16 ビットの量子化の雑音に近い）より小さい帯域は、
 * 聞こえないので床に丸めて比べる。音のない時間の長い場面は、全体の二乗平均が小さく出るので、後者が効く
 */
const BAND_FLOOR = 60;
const ABS_FLOOR = -80;

/** 2 つの特徴の差 */
export interface Diff {
  /** 聞こえの大きさの差 [LU]（後 − 前）。どちらかが無音なら null */
  lufs: number | null;
  /** 帯域ごとの差の最大 [dB] と、その帯域の中心 [Hz] */
  band: { db: number; hz: number };
  spread: number;
  active: number;
  peak: number;
  /** 許容の幅を越えた項目の説明。空なら一致 */
  issues: string[];
}

/** 前（基準）と後を比べる。許容の幅 tol を越えた項目を issues に並べる */
export function compare(before: Feature, after: Feature, tol: Tolerance = TOL): Diff {
  const issues: string[] = [];
  if (before.v !== after.v) throw new Error(`特徴の版が違います: ${before.v} と ${after.v}`);
  if (before.fs !== after.fs || before.bands.length !== after.bands.length)
    throw new Error(
      `標本化周波数か帯域の数が違います: ${before.fs} Hz・${before.bands.length} 本と ${after.fs} Hz・${after.bands.length} 本`,
    );
  const f1 = (v: number) => v.toFixed(2);
  const silent = (f: Feature) => f.lufs === null;
  let lufs: number | null = null;
  if (silent(before) !== silent(after))
    issues.push(`${silent(before) ? '無音だったのに音が出ます' : '音が出なくなりました'}`);
  else if (before.lufs !== null && after.lufs !== null) {
    lufs = after.lufs - before.lufs;
    if (Math.abs(lufs) > tol.lufs)
      issues.push(`聞こえの大きさ ${f1(before.lufs)} → ${f1(after.lufs)} LUFS（差 ${f1(lufs)}）`);
  }
  /* 帯域: 基準の全体の大きさから BAND_FLOOR 下を床にして、床より下の差は数えない */
  const floor = Math.max((before.total ?? -100) - BAND_FLOOR, ABS_FLOOR);
  let band = { db: 0, hz: 0 };
  for (const [i, hz] of BAND_CENTERS.entries()) {
    const a = Math.max(before.bands[i] as number, floor),
      b = Math.max(after.bands[i] as number, floor),
      d = b - a;
    if (Math.abs(d) > Math.abs(band.db)) band = { db: d, hz };
    if (Math.abs(d) > tol.band) issues.push(`${Math.round(hz)} Hz の帯域 ${f1(a)} → ${f1(b)} dB（差 ${f1(d)}）`);
  }
  let spread = 0;
  /* 10 パーセンタイル（静かな区間）は、音の間の長さで大きく揺れるので比べない */
  if (before.spread && after.spread)
    for (const i of [1, 2]) {
      const d = (after.spread[i] as number) - (before.spread[i] as number);
      if (Math.abs(d) > Math.abs(spread)) spread = d;
    }
  if (Math.abs(spread) > tol.spread)
    issues.push(`大きさの分布（50・95 %）${before.spread?.slice(1)} → ${after.spread?.slice(1)}`);
  const active = after.active - before.active;
  if (Math.abs(active) > tol.active) issues.push(`音のある区間 ${before.active} → ${after.active}`);
  const peak = after.peak - before.peak;
  if (Math.abs(peak) > tol.peak) issues.push(`ピーク ${f1(before.peak)} → ${f1(after.peak)} dBFS（差 ${f1(peak)}）`);
  return { lufs, band, spread, active, peak, issues };
}
