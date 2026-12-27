/**
 * AM（中波）放送の送信・伝搬路・受信を、複素ベースバンドで計算する。AudioWorklet・Worker・テストのどこでも動く。
 * 音（fs）→ ×2 の複素ベースバンドで、AM 変調・伝搬路・雑音・混信を作る
 * → 受信機は同調・fs へ間引き・IF フィルタ・AGC・検波 → fs の音。1 回に BLOCK（128）点の音を受け取り、同じ数の音を返す。
 * 振幅の基準: 聴きたい局の電波が、建物の外で、無指向のアンテナに e0 [dBµV/m] で届くときの搬送波を 1 とする。
 * 雑音・混信・空電・家電の雑音は、すべてこの基準との比で与える
 */
import { xorshift32, xorshift32Step } from '@lib/num/rng';
import { GAUSS, GAUSS_MASK, lowpass, TAU } from '@lib/radio/dsp';
import { diffuse, pattern, type RxAnt } from './antenna';
import { Fade } from './fade';
import { IF_TAPS, ifFir, ifMag } from './filters';
import { mix, SEED } from './random';
import { BLOCK, RF_BLOCK, Transmitter, type TxDrive, UP } from './tx';

/** 聴きたい局の経路 1 本 */
export interface PathSpec {
  /** 平均の振幅（基準の搬送波との比） */
  a: number;
  /** 遅れ [µs]（0〜20000） */
  us: number;
  /** 揺らがない成分の位相 [rad] */
  ph: number;
  /** 揺らぐ成分の電力の割合（0: 揺らがない、1: レイリー） */
  fade: number;
  /** 揺らぎの最高の速さ [Hz] */
  rate: number;
}

/** 混信する局 */
export interface IntfSpec {
  /** 振幅（基準の搬送波との比）。0 でその局は消える */
  a: number;
  /** 聴きたい局との周波数の差 [Hz] */
  off: number;
  ph: number;
  fade: number;
  rate: number;
  /** 来る向き [度] */
  deg: number;
  /** 変調度 */
  m: number;
  /** 音の上限 [Hz] */
  bw: number;
  /** 番組の音の倍率 */
  gain: number;
  /** 放送局の自動音量（省くと掛ける） */
  comp?: boolean;
  /** 番組の音源の id（再生の側が使う） */
  src?: string;
}

/** 雷の空電 */
export interface Sferics {
  /** 1 分の閃光の数 */
  rate: number;
  /** 主な放電 1 つの尖頭値の、基準の搬送波との比 [dB]（9 kHz の帯域で） */
  db: number;
}

/** 家電の雑音 */
export interface Buzz {
  /** 9 kHz の帯域での平均の電力の、基準の搬送波との比 [dB] */
  db: number;
  /** 電源の周波数 [Hz]。揺れはその 2 倍 */
  hz: number;
  /** 0（ブーン）〜1（ジー） */
  sharp: number;
  /** 来る向き [度] */
  deg: number;
}

/** 検波の方式。env は包絡線検波、sync は同期検波、usb・lsb は側波帯を選ぶ同期検波 */
export type Detector = 'env' | 'sync' | 'usb' | 'lsb';

/** 送信・伝搬路・雑音・受信機の条件 */
export interface LinkParams {
  /* 送信 */
  gain: number;
  m: number;
  bw: number;
  limit: boolean;
  comp: boolean;
  compTarget: number;
  drive: number;
  /** 基準の搬送波の電界強度 [dBµV/m] */
  e0: number;
  /* 伝搬路 */
  /** 聴きたい局の経路（MAX_PATHS 本まで） */
  paths: PathSpec[];
  /** 聴きたい局の来る向き [度] */
  deg: number;
  /** 混信の局（MAX_INTF 局まで） */
  intf: (IntfSpec | null)[];
  /* 雑音 */
  /** 基準の搬送波と、外から来る雑音（大気雑音・人工雑音）の比 [dB]。9 kHz の帯域、建物の外、無指向のアンテナでの値 */
  cnr: number;
  /** 基準の搬送波と、受信機の中の雑音の比 [dB]（9 kHz） */
  rxcnr: number;
  sferics: Sferics;
  buzz: Buzz | null;
  /* 受信の場所 */
  /** 建物の中での弱まり [dB] */
  wall: number;
  ant: RxAnt;
  /* 受信機 */
  /** 同調のずれ [Hz] */
  tune: number;
  /** IF フィルタの −6 dB の幅 [Hz] */
  ifbw: number;
  /** AGC の下りの時定数 [s]。0 は追うのを止める */
  agc: number;
  /** AGC が上げられる利得の幅 [dB]（基準の 60 dBµV/m に対して） */
  agcRange: number;
  det: Detector;
  /** PLL の雑音帯域幅 [Hz] */
  pll: number;
}

/** set に渡す条件。どの鍵も省ける。t0 を渡すと、揺らぎと乱数をその時刻 [s] から始め直す */
export type LinkInput = Partial<Omit<LinkParams, 'paths' | 'intf' | 'sferics' | 'buzz' | 'ant'>> & {
  paths?: readonly (Partial<PathSpec> | null | undefined)[];
  intf?: readonly (Partial<IntfSpec> | null | undefined)[];
  sferics?: Partial<Sferics> | null;
  buzz?: Partial<Buzz> | null;
  ant?: Partial<RxAnt> | null;
  t0?: number;
};

/** 混信の局の番組 [左, 右]。右を省くと左を使う */
export type Program = readonly [Float32Array, (Float32Array | null)?];

/** 混信の局の数の上限 */
export const MAX_INTF = 4;
/** 混信の局のうち、番組を音源から流す局の数（B 局と C 局。ワークレットの入力 1・2） */
export const SIDES = 2;
/** 聴きたい局の経路の数の上限 */
export const MAX_PATHS = 6;
/** 雑音の比を言う基準の帯域 [Hz]。日本の中波の局の間隔 */
export const REF_BW = 9000;
/** 送信機の 1 kHz の試験音などで、変調度 0.8 の音を、受信した音の大きさ 1 にそろえる倍率 */
export const OUT_K = 1 / 0.8;
/**
 * 出口のなだらかな制限の膝。0.9 に置くのは、変調度 0.8 の試験音や番組の山（受信した音で ±1 前後）をほとんど変えないため
 */
export const OUT_KNEE = 0.9;

/** 出口のなだらかな制限。±OUT_KNEE までは素通し、その先は tanh で ±1 に近づける（1 を超えない） */
export const limitOut = (x: number): number =>
  x > OUT_KNEE
    ? OUT_KNEE + (1 - OUT_KNEE) * Math.tanh((x - OUT_KNEE) / (1 - OUT_KNEE))
    : x < -OUT_KNEE
      ? -OUT_KNEE - (1 - OUT_KNEE) * Math.tanh((-x - OUT_KNEE) / (1 - OUT_KNEE))
      : x;

export const LINK_DEFAULTS: Readonly<LinkParams> = {
  gain: 1,
  m: 0.8,
  bw: 7500,
  limit: true,
  comp: true,
  compTarget: 0.3,
  drive: 0,
  e0: 60,
  paths: [{ a: 1, us: 0, ph: 0, fade: 0, rate: 0 }],
  deg: 0,
  intf: [],
  cnr: 60,
  rxcnr: 80,
  sferics: { rate: 0, db: 20 },
  buzz: null,
  wall: 0,
  ant: { kind: 'rod', deg: 0 },
  tune: 0,
  ifbw: 6000,
  agc: 0.3,
  agcRange: 50,
  det: 'env',
  pll: 20,
};

/** 既定の条件のコピー（入れ子も複製する） */
const freshDefaults = (): LinkParams => ({
  ...LINK_DEFAULTS,
  paths: LINK_DEFAULTS.paths.map((c) => ({ ...c })),
  intf: [],
  sferics: { ...LINK_DEFAULTS.sferics },
  ant: { ...LINK_DEFAULTS.ant },
});

type NumKey = {
  [K in keyof LinkParams]: LinkParams[K] extends number ? K : never;
}[keyof LinkParams];

/** 数の条件の範囲 [鍵, 下限, 上限] */
const LIMITS: readonly (readonly [NumKey, number, number])[] = [
  ['gain', 0, 10],
  ['m', 0, 2],
  ['compTarget', 0.05, 1],
  ['drive', -20, 20],
  ['bw', 3000, 10000],
  ['e0', -50, 160],
  ['deg', -1e6, 1e6],
  ['cnr', -60, 200],
  ['rxcnr', -60, 200],
  ['wall', 0, 80],
  ['tune', -20000, 20000],
  ['ifbw', 1000, 20000],
  ['agc', 0, 10],
  ['agcRange', 0, 120],
  ['pll', 2, 200],
];

/** 数なら lo〜hi に止め、数でなければ d を返す */
const num = (v: unknown, d: number, lo: number, hi: number): number => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};

/*
 * 混信の局・家電の雑音・雷の空電の、基準の搬送波との比の上限（振幅の比・dB）。数でない値や極端な値を止めるためのもので、
 * ページで選べる範囲では適用されない位置に置く（estimate は止めないので、適用されると見積もりと音で条件が変わる）。
 * ページで最も強くなるのは、A 局 0.1 kW・1500 km・昼で e0 が約 −19 dBµV/m のときで、C 局 500 kW を人の所に置くと約 155 dB、
 * 家電 70 dBµV/m で約 89 dB、雷雲の 20 km で約 148 dB。電波の並びは Float32 で、桁は足りる（音は強い局と雑音に埋もれる）
 */
const INTF_A_MAX = 1e9;
const BUZZ_DB_MAX = 150;
const SFERICS_DB_MAX = 200;
/** 遅れの輪の長さ（2 の累乗）。96 kHz で約 43 ms */
const RING = 4096;
/** 96 → 48 kHz の間引きの係数の数 */
const DECIM_TAPS = 31;
/** 側波帯を選ぶ同期検波の、ヒルベルト変換の係数の数 */
const HILBERT_TAPS = 63;
/** 側波帯を選ぶ同期検波の、ヒルベルト変換の係数（HILBERT_TAPS 個、ブラックマン窓）を返す。estimate も同じ係数で見積もる */
export function hilbertTaps(): Float32Array {
  const h = new Float32Array(HILBERT_TAPS),
    half = (HILBERT_TAPS - 1) / 2;
  for (let i = 0; i < HILBERT_TAPS; i++) {
    const t = i - half;
    h[i] =
      t % 2
        ? (2 / (Math.PI * t)) *
          (0.42 - 0.5 * Math.cos((TAU * i) / (2 * half)) + 0.08 * Math.cos((2 * TAU * i) / (2 * half)))
        : 0;
  }
  return h;
}
/** 表示用の輪の長さ。電波（2 倍の標本化周波数）・IF の後・送信の包絡線・音 */
export const RF_SNAP = 4096,
  IF_SNAP = 2048,
  TX_SNAP = 4096,
  AUDIO_SNAP = 2048;
/** 原音を遅らせる輪の長さ */
const SRC_RING = 1024;
/** 雷の放電の予定の数の上限（閃光 1 回で最大 117 個を足してから、この数に切り詰める） */
const EVENTS_MAX = 2000;
const EVENT_CAP = 2200;
/** 直近 1 秒の放電の時刻を持つ輪の長さ */
const STROKE_CAP = 1024;
/** 覚えておく閃光の数 */
const FLASHES_MAX = 200;
/** PLL の減衰係数 ζ */
// biome-ignore lint/suspicious/noApproximativeNumericConstant: 試作と同じ丸めた値（1/√2 にすると係数がわずかに変わる）
const PLL_ZETA = 0.707;
/** PLL が追える搬送波のずれ [Hz]（周波数の積分を ±この値で止める）。これより外ではロックしない */
const PLL_HOLD_HZ = 500;
/**
 * 同調の回転から PLL までの遅れ [音のサンプル]。IF の FIR の (IF_TAPS − 1)/2 と、間引きの FIR の (DECIM_TAPS − 1)/2 [電波のサンプル] を音のサンプルに直した分から、
 * 回転を先に進めてから掛ける 1 サンプルを引いた値
 */
const PLL_LAG = (IF_TAPS - 1) / 2 + (DECIM_TAPS - 1) / 2 / UP - 1;
/** 位相を −π〜π に戻す */
const wrap = (x: number): number => x - TAU * Math.round(x / TAU);

/** snap の並びごとの、最後のサンプルの遅れ [音のサンプル（Link の fs）] */
export interface SnapDelays {
  tx: number;
  rf: number;
  if: number;
  out: number;
  src: number;
  heard: number;
}

/**
 * 表示用の断片。並びは古い順。
 * 並び A の i 番目のサンプルは、番組の「最後の時刻 − (並びの長さ − 1 − i) / 並びのサンプリング周波数 − delay[A] / fs」にあたる（fs は Link のサンプリング周波数）
 */
export interface Snap {
  /** 同調の前の電波（RF_SNAP 点、音の 2 倍の標本化周波数） */
  rfI: Float32Array<ArrayBuffer>;
  rfQ: Float32Array<ArrayBuffer>;
  /** IF フィルタと AGC の後の電波（IF_SNAP 点） */
  ifI: Float32Array<ArrayBuffer>;
  ifQ: Float32Array<ArrayBuffer>;
  /** その包絡線 */
  ifE: Float32Array<ArrayBuffer>;
  /** 聴きたい局の送信の包絡線（TX_SNAP 点、音の標本化周波数） */
  tx: Float32Array<ArrayBuffer>;
  /** 受信した音（原音に切り替える前。出口の制限の後） */
  out: Float32Array<ArrayBuffer>;
  /** 同じ時刻の番組（放送局の処理の後・帯域を制限する前） */
  src: Float32Array<ArrayBuffer>;
  /** 耳に届く音（原音との切り替えを混ぜた後） */
  heard: Float32Array<ArrayBuffer>;
  /** AGC の前の、IF の後の平均の包絡線 [dB]（基準比） */
  carrier: number;
  /** carrier + e0 [dBµV/m 相当] */
  cabs: number;
  /** AGC の利得 [dB]（60 dBµV/m 比） */
  agc: number;
  /** 同期検波のロックの具合（0〜1） */
  lock: number;
  /** PLL が追っている周波数のずれ [Hz] */
  freq: number;
  /** 直近 1 秒の雷の放電の数 */
  strokes: number;
  /** 前の断片からの、送信で搬送波が途切れた時間の割合 */
  clip: number;
  /** その 1 s のならし */
  clipAvg: number;
  /** 前の断片からの、負の側・正の側の変調の山（m·x） */
  modNeg: number;
  modPos: number;
  /** 前の断片からの耳に届く音の尖頭値 */
  level: number;
  /** 前の断片で、出口の制限にかかったサンプルの割合 */
  over: number;
  /** いまの経路の和の搬送波 [dB]（雑音を除く。建物とアンテナを含む） */
  rx: number;
  /** 経路ごとのいまの振幅（建物とアンテナを含む） */
  sky: number[];
  /** 揺らぎの時刻 [s] */
  t: number;
  tune: number;
  ifbw: number;
  /** 処理の遅れ [音のサンプル（Link の fs）] */
  latency: number;
  delay: SnapDelays;
  /** 原音に切り替えているか */
  cmp: boolean;
  /** 原音を混ぜている割合（0〜1） */
  mix: number;
}

/** 空の断片を作る（ワークレットで使い回す入れ物） */
export const emptySnap = (): Snap => ({
  rfI: new Float32Array(RF_SNAP),
  rfQ: new Float32Array(RF_SNAP),
  ifI: new Float32Array(IF_SNAP),
  ifQ: new Float32Array(IF_SNAP),
  ifE: new Float32Array(IF_SNAP),
  tx: new Float32Array(TX_SNAP),
  out: new Float32Array(AUDIO_SNAP),
  src: new Float32Array(AUDIO_SNAP),
  heard: new Float32Array(AUDIO_SNAP),
  carrier: 0,
  cabs: 0,
  agc: 0,
  lock: 0,
  freq: 0,
  strokes: 0,
  clip: 0,
  clipAvg: 0,
  modNeg: 0,
  modPos: 0,
  level: 0,
  over: 0,
  rx: 0,
  sky: [],
  t: 0,
  tune: 0,
  ifbw: 0,
  latency: 0,
  delay: { tx: 0, rf: 0, if: 0, out: 0, src: 0, heard: 0 },
  cmp: false,
  mix: 0,
});

/** 断片の並びの ArrayBuffer を返す（postMessage で transfer する） */
export const snapBuffers = (s: Snap): ArrayBuffer[] => [
  s.rfI.buffer,
  s.rfQ.buffer,
  s.ifI.buffer,
  s.ifQ.buffer,
  s.ifE.buffer,
  s.tx.buffer,
  s.out.buffer,
  s.src.buffer,
  s.heard.buffer,
];

/** 輪 from（次に書く位置 at）を、古い順の並びに直して to に写す */
function unroll(from: Float32Array, at: number, to: Float32Array): void {
  const n = from.length;
  to.set(from.subarray(at));
  to.set(from.subarray(0, at), n - at);
}

/** 伝搬路と受信機 */
export class Link {
  /** 今の条件 */
  readonly p: LinkParams = freshDefaults();
  /** 揺らぎの時刻 [s] */
  t = 0;
  /** 再生の出口の制限の前のラジオの音（BLOCK 点）。measure はこれで測る */
  readonly raw = new Float32Array(BLOCK);
  /** 最近の閃光（FLASHES_MAX 回まで）の、最初の放電の時刻 [s] */
  flashes: number[] = [];

  /** 電波の計算の標本化周波数 [Hz] */
  private readonly rate: number;
  private readonly seed: number;
  private readonly tx: Transmitter;
  private readonly itx: Transmitter[] = [];
  /** 混信の局の送信の条件（毎回作らないよう使い回す） */
  private readonly intfDrive: TxDrive = { gain: 1, m: 0.8, limit: true, comp: true };
  /* 聴きたい局の包絡線の遅れの輪 */
  private readonly ring = new Float32Array(RING);
  private w = 0;
  /* 電波（RF_BLOCK 点） */
  private readonly I = new Float32Array(RF_BLOCK);
  private readonly Q = new Float32Array(RF_BLOCK);
  private readonly zeros = new Float32Array(BLOCK);
  /* 揺らぎ。経路ごと・混信の局ごと */
  private readonly fadePath: Fade[] = [];
  private readonly fadeIntf: Fade[] = [];
  /** 前のまとまりの終わりの、経路ごとの複素の利得 */
  private readonly gainPath = new Float64Array(2 * MAX_PATHS);
  private readonly gainIntf = new Float64Array(2 * MAX_INTF);
  /** 混信の局の、周波数の差の回転（cos・sin） */
  private readonly rotC = new Float64Array(MAX_INTF).fill(1);
  private readonly rotS = new Float64Array(MAX_INTF);
  private readonly g2 = new Float64Array(2);
  /* 96 → 48 kHz の間引き */
  private readonly decim: Float32Array;
  private readonly decI = new Float32Array(2 * DECIM_TAPS);
  private readonly decQ = new Float32Array(2 * DECIM_TAPS);
  private decAt = 0;
  /* IF フィルタ */
  private ifTaps: Float32Array = new Float32Array(IF_TAPS);
  private ifBw = -1;
  private readonly ifHistI = new Float32Array(2 * IF_TAPS);
  private readonly ifHistQ = new Float32Array(2 * IF_TAPS);
  private ifAt = 0;
  /* 側波帯を選ぶ同期検波のヒルベルト変換 */
  private readonly hilbert: Float32Array;
  private readonly hilQ = new Float32Array(2 * HILBERT_TAPS);
  private readonly hilI = new Float32Array(2 * HILBERT_TAPS);
  private hilAt = 0;
  /* 表示用の輪（snap で並べ直して渡す） */
  private readonly rfI = new Float32Array(RF_SNAP);
  private readonly rfQ = new Float32Array(RF_SNAP);
  private rfW = 0;
  private readonly ifI = new Float32Array(IF_SNAP);
  private readonly ifQ = new Float32Array(IF_SNAP);
  private ifW = 0;
  private readonly txE = new Float32Array(TX_SNAP);
  private txW = 0;
  private readonly out = new Float32Array(AUDIO_SNAP);
  private readonly src = new Float32Array(AUDIO_SNAP);
  private readonly heard = new Float32Array(AUDIO_SNAP);
  private oW = 0;
  /** 原音を latency だけ遅らせる輪 */
  private readonly srcDelay = new Float32Array(SRC_RING);
  private srcW = 0;
  /** 原音に切り替えているか・混ぜている割合 */
  private cmp = false;
  private xm = 0;
  /* 家電の雑音の揺れの形（鋭さ）と、その平均の電力 */
  private buzzK = Number.NaN;
  private buzzMean = 1;
  /* PLL の係数 */
  private kp = 0;
  private ki = 0;
  /* フィルタの係数の数。receive では定数でなく、この持ち物から読む（V8 で、定数より内側のループが速くなる） */
  private readonly decimN = DECIM_TAPS;
  private readonly ifN = IF_TAPS;
  private readonly hilN = HILBERT_TAPS;

  /* reset で始めに戻す状態 */
  /** 96 kHz のサンプルの番号 */
  private n0 = 0;
  /** 雑音・家電の雑音の xorshift32 の状態 */
  private noiseState = 0;
  private buzzState = 0;
  /** 雷の乱数 */
  private strike: () => number = () => 0;
  /** 雷の放電の予定（96 kHz のサンプルの番号と振幅）。古い順 */
  private readonly evAt = new Float64Array(EVENT_CAP);
  private readonly evAmp = new Float64Array(EVENT_CAP);
  private evCount = 0;
  /** 放電の時刻 [s] の輪（直近 1 秒の数を数える） */
  private readonly strokeTimes = new Float64Array(STROKE_CAP);
  private strokeHead = 0;
  private strokeCount = 0;
  /** 家電の雑音の揺れの位相 */
  private buzzPh = 0;
  /** 同調のずれの回転（cos・sin） */
  private tuneC = 1;
  private tuneS = 0;
  /* AGC: ならした包絡線 2 段・追う値・利得 */
  private lvl = 1;
  private s1 = 1;
  private s2 = 1;
  private gs = -1;
  /** AGC を止めている間の利得（60 dBµV/m 比の絶対の利得。gs / 10^((e0 − 60)/20)）。−1 はまだ決めていない */
  private hold = -1;
  /* PLL の位相と周波数 */
  private th = 0;
  private om = 0;
  /* ロックの具合を見る、同相・直交・振幅のならし */
  private lr = 0;
  private li = 0;
  private la = 1;
  /** 直流（搬送波の分）のならし */
  private dc = 1;
  private started = false;
  /* 表示の値 */
  private carrier = 0;
  private cabs = 0;
  private agcDb = 0;
  private lock = 0;
  private freq = 0;
  private strokes = 0;
  private rxAmp = 0;
  private readonly sky = new Float64Array(MAX_PATHS);
  private skyCount = 0;
  /* 前の snap からの積算 */
  private accClip = 0;
  private accN = 0;
  private accPk = 0;
  private accOver = 0;
  private accNo = 0;
  private accNeg = 0;
  private accPos = 0;
  private clipAvg = 0;

  constructor(
    private readonly fs: number,
    seed = SEED,
  ) {
    this.rate = fs * UP;
    this.seed = seed >>> 0;
    this.tx = new Transmitter(fs);
    for (let k = 0; k < MAX_INTF; k++) this.itx.push(new Transmitter(fs));
    for (let k = 0; k < MAX_PATHS; k++) this.fadePath.push(new Fade(mix(this.seed, k + 1)));
    for (let k = 0; k < MAX_INTF; k++) this.fadeIntf.push(new Fade(mix(this.seed, k + 101)));
    /* 96 → 48 kHz の間引き。31 タップ、24 kHz で −6 dB。18 kHz までは平ら、30 kHz から先は 60 dB 以上落ちる */
    this.decim = lowpass(DECIM_TAPS, 0.25, 60);
    this.hilbert = hilbertTaps();
    this.reset(0);
    this.set({});
  }

  /** 時刻 [s] と乱数を最初に戻す。揺らぎ・雑音・空電は、同じ種と同じ時刻から同じ値になる */
  reset(t0 = 0): void {
    this.t = t0;
    this.n0 = Math.round(t0 * this.rate);
    this.noiseState = mix(this.seed, 7);
    this.buzzState = mix(this.seed, 8);
    /* 雷の乱数は t0（96 kHz のサンプルの番号）も混ぜる。t0 をずらすと別の雷になり、同じ seed と t0 なら同じ雷になる */
    this.strike = xorshift32(mix(mix(this.seed, 9), this.n0 | 0));
    this.evCount = 0;
    this.strokeHead = this.strokeCount = 0;
    this.buzzPh = 0;
    this.tuneC = 1;
    this.tuneS = 0;
    this.lvl = this.s1 = this.s2 = 1;
    this.gs = -1;
    this.hold = -1;
    this.th = this.om = 0;
    this.lr = this.li = 0;
    this.la = 1;
    this.dc = 1;
    this.started = false;
    this.carrier = this.cabs = this.agcDb = this.lock = this.freq = this.strokes = this.rxAmp = 0;
    this.skyCount = 0;
    this.accClip = this.accN = this.accPk = this.accOver = this.accNo = this.accNeg = this.accPos = 0;
    this.clipAvg = 0;
    this.flashes = [];
  }

  /** 条件を変える。何度呼んでもよい（毎フレームでもよい）。足りない鍵は前の値のまま */
  set(q: LinkInput): void {
    const { t0, ...rest } = q,
      wasAgc = this.p.agc > 0,
      absWas = 10 ** ((this.p.e0 - 60) / 20);
    Object.assign(this.p, rest);
    const p = this.p,
      loose = p as unknown as Record<string, unknown>;
    /* 数でない値・範囲の外の値は、既定の値か端に戻す（NaN が音へ流れないように） */
    for (const [k, lo, hi] of LIMITS) p[k] = num(loose[k], LINK_DEFAULTS[k], lo, hi);
    /* AGC を止めたら、その時点の絶対の利得を覚える（同じ set で e0 が変わっても、変わる前の e0 で直す）。動かしている間は覚えない */
    if (p.agc > 0) this.hold = -1;
    else if (wasAgc && this.gs >= 0) this.hold = this.gs / absWas;
    const paths = (Array.isArray(p.paths) ? p.paths : []) as readonly (Partial<PathSpec> | null | undefined)[];
    p.paths = paths.slice(0, MAX_PATHS).map((c) => ({
      ...c,
      a: num(c?.a, 1, 0, 1e4),
      us: num(c?.us, 0, 0, 20000),
      ph: num(c?.ph, 0, -1e6, 1e6),
      fade: num(c?.fade, 0, 0, 1),
      rate: num(c?.rate, 0, 0, 50),
    }));
    const intf = (Array.isArray(p.intf) ? p.intf : []) as readonly (Partial<IntfSpec> | null | undefined)[];
    p.intf = intf.slice(0, MAX_INTF).map((c) =>
      c
        ? {
            ...c,
            a: num(c.a, 0, 0, INTF_A_MAX),
            off: num(c.off, 0, -40000, 40000),
            ph: num(c.ph, 0, -1e6, 1e6),
            fade: num(c.fade, 0, 0, 1),
            rate: num(c.rate, 0, 0, 50),
            deg: num(c.deg, 0, -1e6, 1e6),
            m: num(c.m, 0.8, 0, 2),
            bw: num(c.bw, 7500, 3000, 10000),
            gain: num(c.gain, 1, 0, 10),
          }
        : null,
    );
    const buzz = p.buzz as Partial<Buzz> | null;
    if (buzz)
      p.buzz = {
        ...buzz,
        db: num(buzz.db, -300, -300, BUZZ_DB_MAX),
        hz: num(buzz.hz, 50, 1, 1000),
        sharp: num(buzz.sharp, 0.5, 0, 1),
        deg: num(buzz.deg, 90, -1e6, 1e6),
      };
    const sf = p.sferics as Partial<Sferics> | null,
      ant = p.ant as Partial<RxAnt> | null;
    p.sferics = { rate: num(sf?.rate, 0, 0, 600), db: num(sf?.db, 20, -100, SFERICS_DB_MAX) };
    p.ant = { kind: ant?.kind as string, deg: num(ant?.deg, 0, -1e6, 1e6) };
    if ('t0' in q) this.reset(t0);
    this.tx.setBw(p.bw);
    if (this.ifBw !== p.ifbw) {
      this.ifBw = p.ifbw;
      this.ifTaps = ifFir(p.ifbw, this.fs);
    }
    const b = p.buzz;
    if (b && b.db > -200) {
      /* 揺れの形 ((1 + cos)/2)^(2k) の平均。雑音の電力を db に合わせるのに使う */
      const k = 1 + 30 * Math.min(1, Math.max(0, b.sharp ?? 0.5));
      if (this.buzzK !== k) {
        this.buzzK = k;
        let s = 0;
        for (let i = 0; i < 1000; i++) s += ((1 + Math.cos((TAU * i) / 1000)) / 2) ** (2 * k);
        this.buzzMean = s / 1000;
      }
    }
    /* PLL: 2 次のループ。雑音帯域幅 pll [Hz]、減衰係数 PLL_ZETA */
    const bn = Math.max(2, p.pll || 20),
      wn = (2 * bn) / (PLL_ZETA + 1 / (4 * PLL_ZETA));
    this.kp = (2 * PLL_ZETA * wn) / this.fs;
    this.ki = (wn / this.fs) ** 2;
  }

  /**
   * 処理の遅れ [音のサンプル（Link の fs）]。番組（放送局の音の処理の後）から受信した音まで。原音との聴き比べや、表示の音の時刻をそろえるのに使う。
   * 帯域制限の FIR 63 + ×2 の補間 5.5 + 間引き 7.5 + IF の FIR 127 = 203（usb・lsb はヒルベルト変換の 31 を足す）。相互相関で確かめた値
   */
  get latency(): number {
    return 203 + (this.p.det === 'usb' || this.p.det === 'lsb' ? 31 : 0);
  }

  /**
   * snap の並びごとの、最後のサンプルの遅れ [音のサンプル（Link の fs）]。番組（放送局の音の処理の後）の同じ時刻から測る。
   * tx は送信機の包絡線、rf は同調の前の電波（遅れ 0 の経路の分。空間波などは経路の us だけさらに遅れる）、if は IF の後
   */
  get delays(): SnapDelays {
    const o = this.latency;
    return { tx: 69, rf: 68, if: 203, out: o, src: o, heard: o };
  }

  /** 原音（true）と受信した音（false）の切り替え。約 5 ms で混ぜてつなぐ。原音は放送局の音の処理の後・帯域を制限する前の番組を latency だけ遅らせたもの */
  compare(on: boolean): void {
    this.cmp = !!on;
  }

  /** 同期検波のロックの具合（0〜1。snap().lock と同じ値を、断片を作らずに読む） */
  get lockRatio(): number {
    return this.lock;
  }

  /**
   * AGC と PLL を今の条件の搬送波に合わせて落ち着かせる（測る前などに）。経路の揺らぎ・建物・アンテナの向き・同調のずれによる IF の利得から、
   * IF の後の搬送波の振幅を求め、AGC のならし・利得・直流の止めをその値にする。混信・雑音は入れない。
   * PLL は、搬送波のずれ（−tune）が PLL_HOLD_HZ より小さければ、その周波数と位相に合わせる（引き込みを待たずに、ロックした後の状態から始める）。
   * 引き込みには時間がかかる（雑音帯域幅 20 Hz で、ずれ 100 Hz なら約 7 s、200 Hz なら約 28 s）ので、測るときはこれで飛ばす
   */
  settle(): void {
    const p = this.p,
      g = this.g2,
      gd = 10 ** (-(p.wall || 0) / 20) * pattern(p.ant, p.deg || 0);
    let cr = 0,
      ci = 0;
    (p.paths || []).forEach((c, k) => {
      this.fadePath[k].at(this.t, c, g);
      cr += g[0];
      ci += g[1];
    });
    const c = Math.max(1e-9, Math.hypot(cr, ci) * gd * ifMag(p.ifbw, p.tune || 0)),
      abs = 10 ** (((p.e0 ?? 60) - 60) / 20),
      G = Math.min(10 ** ((p.agcRange ?? 50) / 20), 1 / Math.max(c * abs, 1e-9)) * abs;
    this.lvl = this.s1 = this.s2 = c;
    this.gs = G;
    this.hold = -1;
    this.dc = c * G;
    this.la = c * G;
    this.lr = c * G;
    this.li = 0;
    const tune = p.tune || 0;
    if (p.det !== 'env' && Math.abs(tune) < PLL_HOLD_HZ) {
      /* 搬送波は −tune [Hz] に見える。PLL の位相は、同調の回転の今の位相と、間引き・IF フィルタの遅れ（PLL_LAG）の分だけ戻した所に合わせる */
      const W = (-TAU * tune) / this.fs;
      this.om = W;
      this.th = wrap(Math.atan2(ci, cr) + Math.atan2(this.tuneS, this.tuneC) - W * PLL_LAG);
    }
  }

  /** 雷の閃光を時刻 t [s] に 1 回起こす（測る範囲に必ず放電を入れるときなど）。強さと形は sferics の db と乱数で決まる */
  flash(t: number): void {
    this.addFlash(Math.round(t * this.rate), this.p.sferics?.db ?? 20, 10 ** (-(this.p.wall || 0) / 20), this.p.ant);
  }

  /** L・R は BLOCK 点の番組。X は混信の局の番組（なくてよい）。oL・oR に受信した音を書く */
  process(
    L: Float32Array,
    R: Float32Array,
    oL: Float32Array,
    oR: Float32Array | null,
    X?: readonly (Program | null | undefined)[] | null,
  ): void {
    const p = this.p,
      F = this.rate,
      I = this.I,
      Q = this.Q,
      ring = this.ring,
      M = RING - 1,
      dt = BLOCK / this.fs,
      t1 = this.t + dt,
      wall = 10 ** (-(p.wall || 0) / 20),
      ant = p.ant;

    /* 1. 聴きたい局。包絡線を遅れの輪に入れ、経路ごとに遅らせて、複素の利得をかけて足す */
    this.tx.run(L, R, p);
    const env = this.tx.env,
      w = this.w;
    for (let i = 0; i < RF_BLOCK; i++) ring[(w + i) & M] = env[i];
    I.fill(0);
    Q.fill(0);
    const gd = wall * pattern(ant, p.deg || 0),
      paths = p.paths || [],
      g = this.g2,
      gp = this.gainPath,
      sky = this.sky;
    let cr = 0,
      ci = 0,
      nSky = 0;
    for (let k = 0; k < MAX_PATHS; k++) {
      if (k >= paths.length) {
        gp[2 * k] = gp[2 * k + 1] = 0;
        continue;
      }
      const c = paths[k];
      this.fadePath[k].at(t1, c, g);
      const r1 = g[0] * gd,
        i1 = g[1] * gd;
      let r0 = gp[2 * k],
        i0 = gp[2 * k + 1];
      if (!this.started) {
        r0 = r1;
        i0 = i1;
      }
      const dr = (r1 - r0) / RF_BLOCK,
        di = (i1 - i0) / RF_BLOCK;
      gp[2 * k] = r1;
      gp[2 * k + 1] = i1;
      cr += r1;
      ci += i1;
      sky[nSky++] = Math.hypot(r1, i1);
      const D = Math.min(RING - RF_BLOCK - 2, Math.max(0, (c.us || 0) * 1e-6 * F)),
        d0 = Math.floor(D),
        fr = D - d0;
      for (let i = 0; i < RF_BLOCK; i++) {
        const j = w + i - d0,
          a = ring[j & M],
          b = ring[(j - 1) & M],
          e = a + (b - a) * fr;
        r0 += dr;
        i0 += di;
        I[i] += r0 * e;
        Q[i] += i0 * e;
      }
    }
    this.skyCount = nSky;
    this.w = (w + RF_BLOCK) & M;
    this.rxAmp = Math.hypot(cr, ci);

    /* 2. 混信の局。番組を AM にし、周波数の差だけ回し、揺らぎをかけて足す */
    this.addInterferers(X, wall, ant, t1);

    /* 3. 雑音。cnr は基準の搬送波と、外から来る雑音（大気雑音・人工雑音）の 9 kHz の帯域での比 [dB]。建物の外・無指向のアンテナでの値。
       rxcnr は受信機の中の雑音との比（建物やアンテナの向きでは変わらない） */
    const pn = (10 ** (-p.cnr / 10) * wall * wall * diffuse(ant) + 10 ** (-p.rxcnr / 10)) * (F / REF_BW),
      sg = Math.sqrt(pn / 2);
    let s = this.noiseState;
    for (let i = 0; i < RF_BLOCK; i++) {
      s = xorshift32Step(s);
      I[i] += sg * GAUSS[s & GAUSS_MASK];
      Q[i] += sg * GAUSS[(s >>> 16) & GAUSS_MASK];
    }
    this.noiseState = s;
    this.addBuzz(ant);
    this.addSferics(wall, ant, dt);

    /* 表示用: 同調の前の電波と、送信の包絡線 */
    for (let i = 0; i < RF_BLOCK; i++) {
      this.rfI[this.rfW] = I[i];
      this.rfQ[this.rfW] = Q[i];
      this.rfW = (this.rfW + 1) & (RF_SNAP - 1);
    }
    for (let i = 0; i < BLOCK; i++) {
      this.txE[this.txW] = env[i * UP];
      this.txW = (this.txW + 1) & (TX_SNAP - 1);
    }

    /* 4. 受信機: 同調のずれ → 48 kHz へ間引き → IF フィルタ → AGC → 検波 */
    this.receive();

    /* 原音との切り替えと出口。原音（src）は放送局の処理の後・帯域を制限する前の番組を latency だけ遅らせ、受信した音と時刻をそろえる。
       out は受信した音、heard は切り替えを混ぜた後の耳に届く音（oL・oR に書く）。どちらも出口の制限 limitOut を通す */
    const lat = this.latency,
      pre = this.tx.pre,
      raw = this.raw,
      sd = this.srcDelay,
      cm = this.cmp ? 1 : 0;
    let xm = this.xm,
      over = 0,
      pk = this.accPk;
    for (let i = 0; i < BLOCK; i++) {
      sd[this.srcW] = pre[i];
      const so = sd[(this.srcW - lat + SRC_RING) & (SRC_RING - 1)];
      this.srcW = (this.srcW + 1) & (SRC_RING - 1);
      xm += (cm - xm) * 0.004;
      const r = raw[i],
        h = xm > 1e-6 ? r + (so - r) * xm : r,
        o = limitOut(h);
      if (Math.abs(h) > OUT_KNEE) over++;
      if (Math.abs(o) > pk) pk = Math.abs(o);
      this.out[this.oW] = limitOut(r);
      this.src[this.oW] = so;
      this.heard[this.oW] = o;
      this.oW = (this.oW + 1) & (AUDIO_SNAP - 1);
      oL[i] = o;
      if (oR) oR[i] = o;
    }
    this.xm = xm < 1e-6 && !cm ? 0 : xm;
    const tx = this.tx;
    this.accClip += tx.clip;
    this.accN += RF_BLOCK;
    this.accPk = pk;
    this.accOver += over;
    this.accNo += BLOCK;
    if (tx.modNeg > this.accNeg) this.accNeg = tx.modNeg;
    if (tx.modPos > this.accPos) this.accPos = tx.modPos;
    /* 途切れの割合の 1 s のならし */
    this.clipAvg += (tx.clip / RF_BLOCK - this.clipAvg) * (1 - Math.exp(-dt));
    const abs = 10 ** (((p.e0 ?? 60) - 60) / 20);
    this.carrier = 20 * Math.log10(Math.max(this.lvl, 1e-9));
    this.cabs = this.carrier + (p.e0 ?? 60);
    this.agcDb = 20 * Math.log10(Math.max(this.gs / abs, 1e-9));
    this.lock = Math.max(0, Math.min(1, this.lr / Math.max(this.la, 1e-9)));
    this.freq = (this.om * this.fs) / TAU;
    this.t = t1;
    this.n0 += RF_BLOCK;
    this.started = true;
  }

  /**
   * 表示用の断片を返す。輪を古い順に並べ直して写す。into を渡すと、その入れ物に書いて返す（ワークレットで使い回す）。
   * 再生中は約 30 回 / 秒（12 まとまりごと）に呼ぶ。前の snap からの積算（clip・level など）は、呼ぶと 0 に戻る
   */
  snap(into: Snap = emptySnap()): Snap {
    const s = into;
    unroll(this.rfI, this.rfW, s.rfI);
    unroll(this.rfQ, this.rfW, s.rfQ);
    unroll(this.ifI, this.ifW, s.ifI);
    unroll(this.ifQ, this.ifW, s.ifQ);
    unroll(this.txE, this.txW, s.tx);
    unroll(this.out, this.oW, s.out);
    unroll(this.src, this.oW, s.src);
    unroll(this.heard, this.oW, s.heard);
    s.carrier = this.carrier;
    s.cabs = this.cabs;
    s.agc = this.agcDb;
    s.lock = this.lock;
    s.freq = this.freq;
    s.strokes = this.strokes;
    s.clip = this.accN ? this.accClip / this.accN : 0;
    s.clipAvg = this.clipAvg;
    s.modNeg = this.accNeg;
    s.modPos = this.accPos;
    s.level = this.accPk;
    s.over = this.accNo ? this.accOver / this.accNo : 0;
    s.rx = 20 * Math.log10(Math.max(this.rxAmp, 1e-9));
    s.sky.length = this.skyCount;
    for (let k = 0; k < this.skyCount; k++) s.sky[k] = this.sky[k];
    s.t = this.t;
    s.tune = this.p.tune || 0;
    s.ifbw = this.p.ifbw;
    s.latency = this.latency;
    const o = this.latency,
      d = s.delay;
    d.tx = 69;
    d.rf = 68;
    d.if = 203;
    d.out = d.src = d.heard = o;
    s.cmp = this.cmp;
    s.mix = this.xm;
    for (let i = 0; i < IF_SNAP; i++) s.ifE[i] = Math.hypot(s.ifI[i], s.ifQ[i]);
    this.accClip = this.accN = this.accPk = this.accOver = this.accNo = this.accNeg = this.accPos = 0;
    return s;
  }

  /** 混信の局を電波に足す */
  private addInterferers(
    X: readonly (Program | null | undefined)[] | null | undefined,
    wall: number,
    ant: RxAnt,
    t1: number,
  ): void {
    const list = this.p.intf || [],
      I = this.I,
      Q = this.Q,
      g = this.g2,
      gi = this.gainIntf,
      drive = this.intfDrive;
    for (let k = 0; k < MAX_INTF; k++) {
      const it = list[k];
      if (!it || !(it.a > 0)) {
        gi[2 * k] = gi[2 * k + 1] = 0;
        continue;
      }
      const x = X?.[k] || null,
        tx = this.itx[k];
      tx.setBw(it.bw ?? 7500);
      drive.gain = it.gain ?? 1;
      drive.m = it.m ?? 0.8;
      drive.comp = it.comp ?? true;
      tx.run(x ? x[0] : this.zeros, x ? x[1] || x[0] : this.zeros, drive);
      this.fadeIntf[k].at(t1, it, g);
      const gg = wall * pattern(ant, it.deg || 0),
        r1 = g[0] * gg,
        i1 = g[1] * gg;
      let r0 = gi[2 * k],
        i0 = gi[2 * k + 1];
      if (!this.started) {
        r0 = r1;
        i0 = i1;
      }
      const dr = (r1 - r0) / RF_BLOCK,
        di = (i1 - i0) / RF_BLOCK;
      gi[2 * k] = r1;
      gi[2 * k + 1] = i1;
      const wo = (TAU * (it.off || 0)) / this.rate,
        cw = Math.cos(wo),
        sw = Math.sin(wo),
        env = tx.env;
      let oc = this.rotC[k],
        os = this.rotS[k];
      for (let i = 0; i < RF_BLOCK; i++) {
        const c2 = oc * cw - os * sw;
        os = oc * sw + os * cw;
        oc = c2;
        r0 += dr;
        i0 += di;
        const e = env[i];
        I[i] += e * (r0 * oc - i0 * os);
        Q[i] += e * (r0 * os + i0 * oc);
      }
      const nn = 1 / Math.hypot(oc, os);
      this.rotC[k] = oc * nn;
      this.rotS[k] = os * nn;
    }
  }

  /** 家電の雑音を電波に足す。広い帯域の雑音を、電源の周波数の 2 倍（全波整流）で揺らす。db は 9 kHz の帯域での平均の電力の、基準の搬送波との比 */
  private addBuzz(ant: RxAnt): void {
    const b = this.p.buzz;
    if (!b || !(b.db > -200)) return;
    const F = this.rate,
      I = this.I,
      Q = this.Q,
      k = this.buzzK,
      amp = Math.sqrt((10 ** (b.db / 10) * (F / REF_BW)) / this.buzzMean / 2) * pattern(ant, b.deg ?? 90),
      wb = (TAU * 2 * (b.hz || 50)) / F;
    let ph = this.buzzPh,
      u = this.buzzState;
    for (let i = 0; i < RF_BLOCK; i++) {
      ph += wb;
      const e = amp * ((1 + Math.cos(ph)) / 2) ** k;
      u = xorshift32Step(u);
      I[i] += e * GAUSS[u & GAUSS_MASK];
      Q[i] += e * GAUSS[(u >>> 16) & GAUSS_MASK];
    }
    this.buzzPh = ph % TAU;
    this.buzzState = u;
  }

  /**
   * 雷の空電を電波に足す。rate は 1 分の閃光の回数、db は主な放電 1 つの尖頭値の、基準の搬送波との比（9 kHz の帯域で）。
   * 1 回の閃光は 1〜5 回の帰還雷撃（30〜120 ms おき）と、それぞれのあとのパチパチ（小さなパルス 5〜20 個、20〜80 ms）でできる。
   * 雷の方向はばらばらに選ぶので、8 の字のアンテナでは閃光ごとに受け方が変わる
   */
  private addSferics(wall: number, ant: RxAnt, dt: number): void {
    const sp = this.p.sferics,
      rate = sp.rate || 0,
      F = this.rate,
      r = this.strike,
      n0 = this.n0,
      now = this.t;
    if (rate > 0 && r() < (rate / 60) * dt)
      this.addFlash(n0 + Math.floor((0.04 + r() * dt) * F), sp.db ?? 20, wall, ant);
    if (this.evCount) {
      /* このまとまりに入る放電を足し、過ぎたものは捨て、先のものは順に詰めて残す */
      const at = this.evAt,
        amp = this.evAmp,
        I = this.I,
        Q = this.Q;
      let keep = 0;
      for (let e = 0; e < this.evCount; e++) {
        const i = at[e] - n0;
        if (i < 0) continue;
        if (i >= RF_BLOCK) {
          at[keep] = at[e];
          amp[keep] = amp[e];
          keep++;
          continue;
        }
        const ph = TAU * r();
        I[i] += amp[e] * Math.cos(ph);
        Q[i] += amp[e] * Math.sin(ph);
      }
      this.evCount = keep;
    }
    while (this.strokeCount && this.strokeTimes[this.strokeHead] < now - 1) {
      this.strokeHead = (this.strokeHead + 1) % STROKE_CAP;
      this.strokeCount--;
    }
    this.strokes = this.strokeCount;
  }

  /** 放電の予定を 1 つ足す */
  private pushEvent(at: number, amp: number): void {
    if (this.evCount === EVENT_CAP) this.dropEvents(1);
    this.evAt[this.evCount] = at;
    this.evAmp[this.evCount] = amp;
    this.evCount++;
  }

  /** 古い放電の予定を n 個捨てる */
  private dropEvents(n: number): void {
    this.evAt.copyWithin(0, n, this.evCount);
    this.evAmp.copyWithin(0, n, this.evCount);
    this.evCount -= n;
  }

  /** 放電の時刻 [s] を残す */
  private pushStroke(t: number): void {
    if (this.strokeCount === STROKE_CAP) {
      this.strokeHead = (this.strokeHead + 1) % STROKE_CAP;
      this.strokeCount--;
    }
    this.strokeTimes[(this.strokeHead + this.strokeCount) % STROKE_CAP] = t;
    this.strokeCount++;
  }

  /** 閃光を 1 回、96 kHz のサンプルの番号 at から起こす。flashes に最初の放電の時刻 [s] を残す */
  private addFlash(at: number, db: number, wall: number, ant: RxAnt): void {
    const r = this.strike,
      F = this.rate,
      A = 10 ** (db / 20) * (F / REF_BW) * wall * 10 ** (((r() - 0.5) * 12) / 20),
      dir = 360 * r(),
      g = pattern(ant, dir),
      ns = 1 + Math.floor(r() * 5);
    this.flashes.push(at / F);
    if (this.flashes.length > FLASHES_MAX) this.flashes.shift();
    /* 先駆けの小さな放電 */
    for (let k = 0; k < 12; k++) {
      const when = at - Math.floor((0.005 + 0.03 * r()) * F);
      this.pushEvent(when, A * g * (0.03 + 0.07 * r()));
    }
    for (let s = 0; s < ns; s++) {
      const a = A * g * (s ? 0.3 + 0.5 * r() : 1);
      this.pushEvent(at, a);
      this.pushStroke(at / F);
      /* パチパチ */
      const nc = 5 + Math.floor(r() * 16),
        len = (0.02 + 0.06 * r()) * F;
      for (let c = 0; c < nc; c++) {
        const u = r();
        this.pushEvent(at + Math.floor(u * len), a * (0.1 + 0.3 * r()) * (1 - u));
      }
      at += Math.floor((0.03 + 0.09 * r()) * F);
    }
    if (this.evCount > EVENTS_MAX) this.dropEvents(this.evCount - EVENTS_MAX);
  }

  /** 受信機。同調のずれ → 48 kHz へ間引き → IF フィルタ → AGC → 検波。raw に BLOCK 点の音を書く */
  private receive(): void {
    const p = this.p,
      I = this.I,
      Q = this.Q,
      F = this.rate,
      fs = this.fs,
      wt = (-TAU * (p.tune || 0)) / F,
      tc = Math.cos(wt),
      ts = Math.sin(wt),
      ND = this.decimN,
      hd = this.decim,
      dI = this.decI,
      dQ = this.decQ,
      NI = this.ifN,
      hf = this.ifTaps,
      fI = this.ifHistI,
      fQ = this.ifHistQ,
      half = (NI - 1) >> 1,
      tau = p.agc || 0,
      /* AGC の下り（tau）と上り（tau/4、20 ms 以上）の係数 */
      kr = tau > 0 ? 1 - Math.exp(-1 / (tau * fs)) : 0,
      ka = tau > 0 ? 1 - Math.exp(-1 / (Math.max(0.02, tau / 4) * fs)) : 0,
      abs = 10 ** (((p.e0 ?? 60) - 60) / 20),
      gmax = 10 ** ((p.agcRange ?? 50) / 20),
      det = p.det,
      kdc = 1 - Math.exp((-TAU * 20) / fs),
      kl = 1 - Math.exp(-1 / (0.05 * fs)),
      wl = (TAU * PLL_HOLD_HZ) / fs,
      kg = 1 - Math.exp(-1 / (0.005 * fs)),
      ks = 1 - Math.exp(-1 / (0.025 * fs)),
      kp = this.kp,
      ki = this.ki,
      NH = this.hilN,
      hh = this.hilbert,
      hz = this.hilQ,
      rz = this.hilI,
      sb = det === 'usb' ? -1 : 1,
      ssb = det === 'usb' || det === 'lsb',
      raw = this.raw;
    let ta = this.tuneC,
      tb = this.tuneS,
      dp = this.decAt,
      fp = this.ifAt,
      lvl = this.lvl,
      gs = this.gs,
      hold = this.hold,
      s1 = this.s1,
      s2 = this.s2,
      th = this.th,
      om = this.om,
      lr = this.lr,
      li = this.li,
      la = this.la,
      dc = this.dc,
      hp = this.hilAt;
    for (let j = 0; j < BLOCK; j++) {
      for (let u = 0; u < UP; u++) {
        const i = j * UP + u;
        let xr = I[i],
          xi = Q[i];
        if (wt !== 0) {
          const x = ta * tc - tb * ts;
          tb = ta * ts + tb * tc;
          ta = x;
          const y = xr * ta - xi * tb;
          xi = xr * tb + xi * ta;
          xr = y;
        }
        dI[dp] = dI[dp + ND] = xr;
        dQ[dp] = dQ[dp + ND] = xi;
        dp++;
        if (dp === ND) dp = 0;
      }
      let xr = 0,
        xi = 0;
      for (let k = 0; k < ND; k++) {
        xr += hd[k] * dI[dp + k];
        xi += hd[k] * dQ[dp + k];
      }
      fI[fp] = fI[fp + NI] = xr;
      fQ[fp] = fQ[fp + NI] = xi;
      fp++;
      if (fp === NI) fp = 0;
      /* 直線位相の FIR は係数が左右対称なので、両端の和に掛ける */
      let yr = hf[half] * fI[fp + half],
        yi = hf[half] * fQ[fp + half];
      for (let k = 0, a = fp, c = fp + NI - 1; k < half; k++, a++, c--) {
        const h = hf[k];
        yr += h * (fI[a] + fI[c]);
        yi += h * (fQ[a] + fQ[c]);
      }
      /* AGC。包絡線を 25 ms の 1 次の低域通過 2 段でならして音の揺れを除き（平均はほぼ搬送波）、上りは agc/4（20 ms 以上）、下りは agc の時定数で追う。
         利得は基準の 60 dBµV/m に対して最大 agcRange [dB] まで。agc = 0 は追うのを止め、止めた時点の絶対の利得（60 dBµV/m 比、hold）を保つ
         （始めから 0 なら、基準の搬送波 1 に合わせた利得）。振幅の基準は e0 なので、e0 が変わると基準比の利得を直し、音の大きさが電界に従う。
         止めている間も lvl は包絡線のならし s2 をそのまま写す（表示の carrier のため）。利得は 5 ms でならして移す（条件を変えたときに音が跳ねないように） */
      const am = Math.hypot(yr, yi);
      s1 += (am - s1) * ks;
      s2 += (s1 - s2) * ks;
      let Gt: number;
      if (tau > 0) {
        lvl += (s2 - lvl) * (s2 > lvl ? ka : kr);
        Gt = Math.min(gmax, 1 / Math.max(lvl * abs, 1e-9)) * abs;
      } else {
        if (hold < 0) hold = gs >= 0 ? gs / abs : Math.min(gmax, 1 / Math.max(lvl * abs, 1e-9));
        lvl = s2;
        Gt = hold * abs;
      }
      if (gs < 0) gs = Gt;
      gs += (Gt - gs) * kg;
      yr *= gs;
      yi *= gs;
      this.ifI[this.ifW] = yr;
      this.ifQ[this.ifW] = yi;
      this.ifW = (this.ifW + 1) & (IF_SNAP - 1);
      /* 同期検波の PLL（包絡線検波のときもロックの具合を出すために回す） */
      const co = Math.cos(th),
        si = Math.sin(th),
        zr = yr * co + yi * si,
        zi = yi * co - yr * si,
        pd = zi > 1 ? 1 : zi < -1 ? -1 : zi;
      th += om + kp * pd;
      om += ki * pd;
      if (om > wl) om = wl;
      else if (om < -wl) om = -wl;
      if (th > Math.PI) th -= TAU;
      else if (th < -Math.PI) th += TAU;
      lr += (zr - lr) * kl;
      li += (zi - li) * kl;
      la += (Math.hypot(zr, zi) - la) * kl;
      let v: number;
      if (det === 'env') v = Math.hypot(yr, yi);
      else if (!ssb) v = zr;
      else {
        /* 直交の成分を 90° ずらして足し引きし、片側の側波帯だけを残す */
        hz[hp] = hz[hp + NH] = zi;
        rz[hp] = rz[hp + NH] = zr;
        hp++;
        if (hp === NH) hp = 0;
        let hs = 0;
        for (let k = 0; k < NH; k += 2) hs += hh[k] * hz[hp + k];
        v = rz[hp + (NH - 1) / 2] - sb * hs;
      }
      /* 直流（搬送波の分）を 20 Hz の高域通過で落とす。音の結合コンデンサにあたる。
         ラジオの音の段の飽和（±1 を超えた分を ±1.5 までに丸める） */
      dc += (v - dc) * kdc;
      let o = (v - dc) * OUT_K;
      if (o > 1) o = 1 + 0.5 * Math.tanh((o - 1) * 2);
      else if (o < -1) o = -1 - 0.5 * Math.tanh((-o - 1) * 2);
      raw[j] = o;
    }
    this.decAt = dp;
    this.ifAt = fp;
    this.lvl = lvl;
    this.gs = gs;
    this.hold = hold;
    this.s1 = s1;
    this.s2 = s2;
    this.th = th;
    this.om = om;
    this.lr = lr;
    this.li = li;
    this.la = la;
    this.dc = dc;
    this.hilAt = hp;
    this.tuneC = ta;
    this.tuneS = tb;
    if (wt !== 0) {
      const n = 1 / Math.hypot(ta, tb);
      this.tuneC *= n;
      this.tuneS *= n;
    }
  }
}
