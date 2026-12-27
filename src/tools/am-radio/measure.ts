/** 受信した音の SINAD の測定と、止めている間の図のための断片。重いので Worker で呼ぶ。DOM に依存しない */
import { TAU } from '@lib/radio/dsp';
import { Link, type LinkInput, type Snap } from './link';
import { program } from './program';
import { SEED } from './random';
import { median } from './readout';
import { BLOCK } from './tx';

/** 測るときの標本化周波数 [Hz]。再生の AudioContext とは別に、いつも 48 kHz で測る */
export const MEASURE_FS = 48000;

/** 測定の条件 */
export interface MeasureOpts {
  /** 測る長さ [s]（既定 0.8 s。雷のときは 2·clamp(120 / rate, 0.4, 1) s） */
  sec?: number;
  /** 試験音の振幅（既定 0.8） */
  amp?: number;
  /** 試験音の周波数 [Hz]（既定 1000） */
  f?: number;
  /** 揺らぎの時刻 [s] */
  t0?: number;
  /** 混信の局の番組（局ごとに 48 kHz の 1 本）。なければ program() の雑音 */
  prog?: readonly (Float32Array | null | undefined)[];
  /** 乱数のシード */
  seed?: number;
  /** 測る前に回す長さ [s]（既定 0.2 s） */
  settle?: number;
  /** 放送局の自動音量（既定は止める） */
  comp?: boolean;
}

/**
 * 同期検波でロックしているとみなす、ロックの具合（Link.lockRatio）の平均の下限。SINAD を求める後ろ半分で平均する。
 * ロックしていれば雑音が強くても高く（9 kHz の CNR −5 dB で約 0.6、0 dB で約 0.8）、外れてうなっている間は 0.3 より低い
 */
export const LOCK_MIN = 0.5;

/** 測定の結果 */
export interface Measured {
  /**
   * (S + N + D) / (N + D) [dB]。0 dB より下にならない。
   * 同期検波（sync・usb・lsb）で PLL がロックしていない（後ろ半分のロックの具合の平均が LOCK_MIN より下）ときは null。
   * そのときの音は搬送波とのうなりなので、試験音と区別できない
   */
  sinad: number | null;
  /** 後ろ半分のロックの具合の平均（0〜1。包絡線検波でも PLL は回るので値は出る） */
  lockMean: number;
  /** 受けた試験音の振幅 */
  tone: number;
  carrier: number;
  agc: number;
  lock: number;
  clip: number;
  rx: number;
  /** 測った長さ [s] */
  sec: number;
  /** SINAD を求めた範囲の揺らぎの時刻 [s, s] */
  window: [number, number];
  /** その範囲に入った閃光の数 */
  flashes: number;
  /** 閃光がなかったので 1 回起こして測り直したか */
  forced: boolean;
}

/** 測定の条件のコピー（計算の本体は条件を書き換えないが、呼んだ側の物を守る。JSON に通すので Infinity・NaN は null になる） */
const copy = <T>(p: T): T => JSON.parse(JSON.stringify(p)) as T;

/**
 * 1 kHz の試験音（振幅 amp。既定 0.8 で、変調度 0.8 なら 64 % の変調）で、受信した音の SINAD [dB] を測る。
 * 測るのは再生の出口の制限（limitOut、±1）の前のラジオの音（Link.raw。ラジオの音の段の ±1.5 の飽和は入る）。出口の制限は再生の安全のためなので、値に入れない。
 * SINAD は受信機の試験の定義 (S + N + D) / (N + D)。後ろ半分の、全体の電力と、1 kHz の成分を除いた電力の比で、0 dB より下にならない。
 * 自動音量（comp）は params に関わらず止める（試験音の変調度を保つため。o.comp で変えられる）。
 * 測る前に o.settle [s]（既定 0.2 s）だけ回し、その先頭で AGC と PLL を搬送波に合わせる（Link.settle）。測る範囲の時刻は t0 から t0 + sec のまま。
 * 同期検波の値はロックした後の音を表す。PLL は搬送波のずれが ±500 Hz より小さければロックした状態から始め（再生では引き込みに数秒〜数十秒かかる）、
 * 後ろ半分でロックの具合の平均が LOCK_MIN より下なら（ずれが ±500 Hz を超える、雑音や混信でロックが外れる）、sinad を null にする。
 * 雷（sferics.rate > 0）のときは、既定の長さを 2·clamp(120 / rate, 0.4, 1) s（後ろ半分に閃光が平均 2 回入る長さ。画面から呼べるよう 2 s まで）にし、
 * それでも後ろ半分に閃光がなければ、後ろ半分の 1/4 の所に 1 回起こして測り直す（flashes・forced で返す）。
 * つまり雷のときの値は「測る 0.4〜1 s に閃光が 1 回以上入ったとき」の SINAD で、雷が少ない（毎分数回）ときは聞こえ方より悪く出る。
 * 混信の局には番組（o.prog、なければ program() の雑音）を流すので、番組の漏れ・うなり・ピーという音も「雑音と歪み」に入る
 */
export function measure(params: LinkInput, o: MeasureOpts = {}): Measured {
  const P = copy(params),
    sf = P.sferics && (P.sferics.rate ?? 0) > 0 ? P.sferics : null,
    amp = o.amp ?? 0.8,
    fq = o.f ?? 1000,
    t0 = o.t0 ?? 0,
    pre = Math.max(0, o.settle ?? 0.2);
  const sec = o.sec ?? (sf ? 2 * Math.min(1, Math.max(0.4, 120 / (sf.rate as number))) : 0.8),
    Np = Math.round((pre * MEASURE_FS) / BLOCK),
    N = Math.round((sec * MEASURE_FS) / BLOCK),
    it = P.intf || [];
  const progs = it.map((_, k) => o.prog?.[k] || program((Np + N) * BLOCK, k + 1)),
    win: [number, number] = [t0 + (N * BLOCK) / 2 / MEASURE_FS, t0 + (N * BLOCK) / MEASURE_FS];
  const run = (force?: number) => {
    const l = new Link(MEASURE_FS, o.seed ?? SEED);
    l.set({ gain: 1, ...P, comp: o.comp ?? false, t0: t0 - (Np * BLOCK) / MEASURE_FS });
    l.settle();
    if (force !== undefined) l.flash(force);
    const L = new Float32Array(BLOCK),
      out = new Float32Array(N * BLOCK),
      y = new Float32Array(BLOCK),
      X: [Float32Array, Float32Array][] = progs.map((x) => [x, x]);
    let n = 0,
      lk = 0,
      nk = 0;
    for (let b = 0; b < Np + N; b++) {
      for (let i = 0; i < BLOCK; i++, n++) L[i] = amp * Math.sin((TAU * fq * n) / MEASURE_FS);
      for (let k = 0; k < progs.length; k++) {
        const at = (b * BLOCK) % (progs[k].length - (BLOCK - 1)),
          z = progs[k].subarray(at, at + BLOCK);
        X[k][0] = z;
        X[k][1] = z;
      }
      l.process(L, L, y, null, X);
      if (b >= Np) out.set(l.raw, (b - Np) * BLOCK);
      if (b >= Np + N / 2) {
        lk += l.lockRatio;
        nk++;
      }
    }
    return { l, out, lock: nk ? lk / nk : 0, flashes: l.flashes.filter((t) => t >= win[0] && t < win[1]).length };
  };
  let r = run(),
    forced = false;
  if (sf && !r.flashes) {
    r = run(win[0] + (win[1] - win[0]) / 4);
    forced = true;
  }
  /* 後ろ半分の、試験音の周期の整数倍の長さで、1 kHz の成分を除く */
  const out = r.out,
    per = MEASURE_FS / fq,
    m = Math.floor(out.length / 2 / per) * per,
    from = out.length - m;
  let dc = 0,
    c = 0,
    s = 0,
    e = 0;
  for (let i = 0; i < m; i++) dc += out[from + i];
  dc /= m;
  for (let i = 0; i < m; i++) {
    const v = out[from + i] - dc,
      w = (TAU * i) / per;
    c += v * Math.cos(w);
    s += v * Math.sin(w);
    e += v * v;
  }
  const pw = Math.min(e, (2 * (c * c + s * s)) / m),
    sn = r.l.snap(),
    locked = (P.det ?? 'env') === 'env' || r.lock >= LOCK_MIN;
  return {
    sinad: locked ? 10 * Math.log10(Math.max(e, 1e-30) / Math.max(e - pw, e * 1e-12, 1e-30)) : null,
    lockMean: r.lock,
    tone: Math.sqrt((2 * pw) / m),
    carrier: sn.carrier,
    agc: sn.agc,
    lock: sn.lock,
    clip: sn.clip,
    rx: sn.rx,
    sec,
    window: win,
    flashes: r.flashes,
    forced,
  };
}

/** measureMany の条件。n は回数（既定 24）、span は t0 をずらす幅 [s]（既定 120） */
export interface MeasureManyOpts extends MeasureOpts {
  n?: number;
  span?: number;
}

/**
 * 何回も測った SINAD [dB]。median は中央値（偶数個なら真ん中の 2 つの平均）、p10 は下位 10 %、mean は dB の平均。
 * 同期検波がロックしていなかった回（measure の sinad が null）は 0 dB として数え、unlocked にその回数を、all にはそのまま null を入れる
 */
export interface MeasuredMany {
  median: number;
  p10: number;
  mean: number;
  unlocked: number;
  all: (number | null)[];
}

/** 揺らぎのある条件で、t0 をずらして何回も測る。雷のときの sec は measure の既定に任せる（雷がなければ既定 0.6 s） */
export function measureMany(params: LinkInput, { n = 24, span = 120, sec, ...o }: MeasureManyOpts = {}): MeasuredMany {
  const sf = !!params.sferics && (params.sferics.rate ?? 0) > 0,
    all: (number | null)[] = [];
  for (let i = 0; i < n; i++)
    all.push(measure(params, { ...o, sec: sec ?? (sf ? undefined : 0.6), t0: (span * i) / n }).sinad);
  const v = all.map((x) => x ?? 0),
    s = v.slice().sort((a, b) => a - b);
  return {
    median: median(v),
    p10: s[Math.floor(n * 0.1)],
    mean: v.reduce((a, b) => a + b, 0) / n,
    unlocked: all.filter((x) => x === null).length,
    all,
  };
}

/** 止めている間の断片の条件（Worker へそのまま送れる形） */
export interface StillInput {
  /** 芯の条件 */
  params: LinkInput;
  /** 番組（48 kHz の 1 本）。null なら program() の雑音 */
  pcm: Float32Array | null;
  /** 番組の音の倍率（音源ごとの値。省くと 1） */
  gain?: number;
  /** 原音に切り替えているか（省くと false） */
  raw?: boolean;
  /** 今の揺らぎの時刻 [s]（省くと 0）。断片はその STILL_LEAD 秒前から回し、終わりがこの時刻になる */
  t0?: number;
}

/** 止めている間の断片で回すまとまりの数（48 kHz で約 0.45 s） */
export const STILL_BLOCKS = 168;
/** 止めている間の断片を回し始める、今の揺らぎの時刻からの前 [s] */
export const STILL_LEAD = 0.45;

/**
 * 止めている間の表示用の断片を返す。番組の短い区間を、再生と同じ計算（Link）に通す。
 * AGC を始めから今の搬送波に合わせ、原音の切り替えも再生と同じ芯の口で行う。
 * 混信の局には program() の雑音を流す
 */
export function still({ params, pcm, gain = 1, raw = false, t0 = 0 }: StillInput): Snap {
  const l = new Link(MEASURE_FS, SEED),
    prm = copy(params);
  l.set({ ...prm, gain, t0: t0 - STILL_LEAD });
  l.settle();
  l.compare(raw);
  const N = STILL_BLOCKS,
    x = pcm || program(N * BLOCK + BLOCK, 5),
    y = new Float32Array(BLOCK),
    progs = (prm.intf || []).map((_, k) => program(N * BLOCK, k + 11)),
    X: [Float32Array, Float32Array][] = progs.map((p) => [p, p]);
  for (let b = 0; b < N; b++) {
    const at = (b * BLOCK) % (x.length - BLOCK),
      z = x.subarray(at, at + BLOCK);
    for (let k = 0; k < progs.length; k++) {
      const u = progs[k].subarray(b * BLOCK, b * BLOCK + BLOCK);
      X[k][0] = u;
      X[k][1] = u;
    }
    l.process(z, z, y, null, X);
  }
  return l.snap();
}
