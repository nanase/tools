/** 受信した音の良し悪しの測定と、停止中の図のための計算。重いので Worker で呼ぶ */
import { TAU } from './dsp';
import { LATENCY, Link, type LinkParams } from './link';
import { mpxSpectrum, RF_POINTS, rfSpectrum } from './spectrum';
import { BLOCK, DEV_STD } from './tx';

/** 左右の音（長さは同じ） */
export type Pcm = readonly [Float32Array, Float32Array];

/** 測るときの標本化周波数 [Hz]。再生の AudioContext とは別に、いつも 48 kHz で測る */
export const MEASURE_FS = 48000;

export interface Quality {
  /** 音と、雑音・歪みの比 [dB] */
  sinad: number;
  lock: number;
  blend: number;
}

/** 条件のコピー。process は経路の位相を書き換えるので、測るたびに複製する */
const copyParams = (p: Partial<LinkParams>): Partial<LinkParams> => ({
  ...p,
  paths: (p.paths ?? [{ a: 1, us: 0, ph: 0, rate: 0 }]).map((q) => ({ ...q })),
});

/**
 * 1 kHz の試験音（振幅 0.8）を通して、左の音の SINAD を測る。left なら左だけに音を入れる。
 * 後ろ半分から、1 kHz の成分とそれ以外の電力の比を求める
 */
export function measure(
  params: Partial<LinkParams>,
  { sec = 0.6, left = false } = {},
): Quality & { clicks: number; right: number } {
  const link = new Link(MEASURE_FS),
    blocks = Math.round((sec * MEASURE_FS) / BLOCK),
    silence = new Float32Array(BLOCK),
    tone = new Float32Array(BLOCK),
    l = new Float32Array(BLOCK),
    r = new Float32Array(BLOCK),
    outL = new Float32Array(blocks * BLOCK),
    outR = new Float32Array(blocks * BLOCK);
  link.set(copyParams({ gain: 1, ...params }));
  for (let k = 0, n = 0; k < blocks; k++) {
    for (let i = 0; i < BLOCK; i++, n++) tone[i] = 0.8 * Math.sin((TAU * 1000 * n) / MEASURE_FS);
    link.process(tone, left ? silence : tone, l, r);
    outL.set(l, k * BLOCK);
    outR.set(r, k * BLOCK);
  }
  const a = toneOf(outL),
    b = toneOf(outR);
  return {
    sinad: 10 * Math.log10(a.tone / Math.max(a.total - a.tone, a.tone * 1e-9)),
    lock: link.lock,
    blend: link.blend,
    clicks: link.clicks,
    right: 10 * Math.log10(a.tone / b.tone),
  };
}

/** 後ろ半分（1 kHz の周期の整数倍）から、1 kHz の成分の電力と、直流を除いた全体の電力 */
function toneOf(x: Float32Array): { tone: number; total: number } {
  const period = MEASURE_FS / 1000,
    m = Math.floor(x.length / 2 / period) * period,
    from = x.length - m;
  let dc = 0,
    c = 0,
    s = 0,
    total = 0;
  for (let i = 0; i < m; i++) dc += x[from + i];
  dc /= m;
  for (let i = 0; i < m; i++) {
    const v = x[from + i] - dc,
      w = (TAU * i) / period;
    c += v * Math.cos(w);
    s += v * Math.sin(w);
    total += v * v;
  }
  return { tone: (2 * (c * c + s * s)) / m, total };
}

/** 混信を測るときの、まとまりの数。後ろ半分を比べる */
const DUEL_BLOCKS = 282,
  DUEL_TAIL = 141;

/**
 * 番組のある 2 局で、聴きたい局の音と余計な音の比 [dB] を測る。聴きたい局だけを通した音に、左右の混ざり方と大きさを
 * 最小二乗で合わせ、残りを余計な音とする。own は B 局を聴いているとき true
 */
export function duel(p: LinkParams, a: Pcm, b: Pcm, own: boolean): { db: number; lock: number; blend: number } {
  const m = DUEL_TAIL * BLOCK,
    len = a[0].length - (a[0].length % BLOCK);
  const run = (q: LinkParams) => {
    const link = new Link(MEASURE_FS),
      l = new Float32Array(BLOCK),
      r = new Float32Array(BLOCK),
      outL = new Float32Array(m),
      outR = new Float32Array(m);
    link.set(copyParams({ ...q, gain: 1 }));
    for (let k = 0; k < DUEL_BLOCKS; k++) {
      const from = (k * BLOCK) % len,
        cut = (x: Float32Array) => x.subarray(from, from + BLOCK),
        to = k * BLOCK - m;
      link.process(cut(a[0]), cut(a[1]), l, r, cut(b[0]), cut(b[1]));
      if (to >= 0) {
        outL.set(l, to);
        outR.set(r, to);
      }
    }
    return { outL, outR, lock: link.lock, blend: link.blend };
  };
  const alone = run(own ? { ...p, paths: [{ a: 1e-9, us: 0, ph: 0, rate: 0 }] } : { ...p, intf: null }),
    both = run(p);
  let ll = 0,
    lr = 0,
    rr = 0,
    xl = 0,
    xr = 0,
    xx = 0;
  for (let i = 0; i < m; i++) {
    const l = alone.outL[i],
      r = alone.outR[i],
      x = both.outL[i];
    ll += l * l;
    lr += l * r;
    rr += r * r;
    xl += x * l;
    xr += x * r;
    xx += x * x;
  }
  rr += ll * 1e-4;
  const det = ll * rr - lr * lr + 1e-12,
    u = (xl * rr - xr * lr) / det,
    v = (xr * ll - xl * lr) / det,
    fit = Math.max(1e-9, u * xl + v * xr);
  return { db: 10 * Math.log10(fit / Math.max(1e-9, xx - fit)), lock: both.lock, blend: both.blend };
}

/** 測る条件。own は B 局が聞こえているとき true */
export interface HearJob {
  p: LinkParams;
  own: boolean;
}

/**
 * 聞こえている局の音の SINAD。雑音と反射は 1 kHz の試験音で測り、混信があれば duel で測った余計な音を足す。
 * ref は混信を測るための 2 局の番組
 */
export function hear({ p, own }: HearJob, ref: readonly [Pcm, Pcm] | null, sec = 0.5): Quality {
  const it = p.intf;
  const one: LinkParams =
    own && it
      ? {
          ...p,
          stereo: true,
          dev: it.dev ?? DEV_STD,
          cnr: p.cnr + 20 * Math.log10(it.a),
          paths: [{ a: 1, us: 0, ph: 0, rate: 0 }],
          intf: null,
          tune: p.tune - it.off,
        }
      : { ...p, intf: null };
  const m = measure({ ...one, gain: 1 }, { sec });
  if (!it || !ref) return { sinad: m.sinad, lock: m.lock, blend: m.blend };
  const d = duel(p, ref[0], ref[1], own);
  return {
    sinad: Math.max(-20, -10 * Math.log10(10 ** (-m.sinad / 10) + 10 ** (-d.db / 10))),
    lock: d.lock,
    blend: d.blend,
  };
}

/** 表示に使う信号の断片。再生中はワークレットから、停止中は still から届く */
export interface Snap {
  I: Float32Array;
  Q: Float32Array;
  M: Float32Array;
  T: Float32Array;
  /** 受信した音（2048 点） */
  L: Float32Array;
  R: Float32Array;
  /** 送信機へ入れる前の番組。受信した音と同じ時刻にそろえてある（2048 点） */
  srcL: Float32Array;
  srcR: Float32Array;
  lock: number;
  blend: number;
}
/** 断片の中身を、写さずにスレッドの間で渡すための並び */
export const snapBuffers = (s: Snap): ArrayBuffer[] =>
  [s.I, s.Q, s.M, s.T, s.L, s.R, s.srcL, s.srcR].map((x) => x.buffer as ArrayBuffer);

/** 停止中の図。平均したスペクトル [dB] が付く */
export interface Still extends Snap {
  rf: Float32Array;
  mpx: Float32Array;
  sent: Float32Array;
}

/** 音のサンプルの数。表示用の断片と同じ時刻の音 */
export const SNAP_AUDIO = 2048;
/** 表示用の断片を取る間隔と、落ち着くまで捨てる長さ（どちらもまとまりの数） */
export const SNAP_EVERY = 12;
const STILL_BLOCKS = 88,
  STILL_SKIP = 16;

/** 停止中の図のために、番組の断片を送受信の計算に通す */
export function still(p: LinkParams, a: Pcm, b: Pcm | null): Still {
  const link = new Link(MEASURE_FS),
    silence = new Float32Array(BLOCK),
    n = Math.min(STILL_BLOCKS, Math.floor(a[0].length / BLOCK)),
    outL = new Float32Array(n * BLOCK),
    outR = new Float32Array(n * BLOCK),
    sum = [0, 1, 2].map(() => new Float32Array(RF_POINTS)),
    { cap } = link;
  link.set(copyParams(p));
  cap.nRf = cap.nMpx = Number.POSITIVE_INFINITY;
  let shots = 0;
  for (let i = 0; i < n; i++) {
    const at = i * BLOCK,
      cut = (x: Float32Array) => x.subarray(at, at + BLOCK),
      phase = (n - i) % SNAP_EVERY,
      ready = i >= STILL_SKIP;
    if (phase === 0 && ready) cap.nRf = cap.nMpx = 0;
    link.process(cut(a[0]), cut(a[1]), cut(outL), cut(outR), b ? cut(b[0]) : silence, b ? cut(b[1]) : silence);
    if (phase === 1 && ready) {
      const sp = [rfSpectrum(cap.I, cap.Q), mpxSpectrum(cap.M), mpxSpectrum(cap.T)];
      for (let k = 0; k < sp.length; k++) for (let j = 0; j < RF_POINTS; j++) sum[k][j] += sp[k][j];
      shots++;
    }
  }
  for (const s of sum) for (let j = 0; j < RF_POINTS; j++) s[j] /= shots;
  const late = n * BLOCK - SNAP_AUDIO - LATENCY,
    source = (x: Float32Array) => x.slice(late, late + SNAP_AUDIO).map((v) => v * link.p.gain);
  return {
    I: cap.I,
    Q: cap.Q,
    M: cap.M,
    T: cap.T,
    L: outL.slice(-SNAP_AUDIO),
    R: outR.slice(-SNAP_AUDIO),
    srcL: source(a[0]),
    srcR: source(a[1]),
    lock: link.lock,
    blend: link.blend,
    rf: sum[0],
    mpx: sum[1],
    sent: sum[2],
  };
}
