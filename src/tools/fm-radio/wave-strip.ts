/**
 * 「送信から受信までの波形」の表示に使う信号。表示用の断片から、6 つの段の波を同じ時刻でそろえて取り出す。
 * 断片は RF の標本化周波数（480 kHz）の 4096 点と、同じ時刻の音 2048 点。描くのは way.ts
 */
import { clamp } from '@lib/num/clamp';
import { lowpass, TAU } from './dsp';
import type { Snap } from './measure';
import { DEV_STD, PILOT_HZ, UP } from './tx';

/** フィルタを作る標本化周波数 [Hz] */
const FS = 480000;
/** 音の成分だけを残すフィルタと、検波した信号から高い雑音を除くフィルタ */
const AUDIO = lowpass(161, 17000 / FS, 60),
  MPX = lowpass(61, 62000 / FS, 45);
/** 検波した信号の、送った信号からの遅れ [サンプル]。実際は 23.5 なので、隣との平均で半サンプルずらす */
const DELAY = 23;
/** 受信した音と、それにそろえた番組の、送った信号からの遅れ [音のサンプル] */
const AUDIO_DELAY = 522;
/** 音のサンプルの数（RF 10 点ごと）と、描く長さ */
const POINTS = 409;
export const AUDIO_SPAN = 200,
  MPX_SPAN = 700;

export interface StripSetup {
  dev: number;
  stereo: boolean;
  pre: number;
  /** いちばん強い経路の遅れ [µs] */
  us: number;
  /** 原音を出している */
  raw: boolean;
  live: boolean;
  /** 断片の標本化周波数 [Hz] */
  fs: number;
}

export interface Strip {
  /** 送った音（原音のときは番組そのもの）・受けた音（左）と、描き始める点 */
  sent: Float32Array;
  heard: Float32Array;
  from: number;
  /** 送った多重信号と、検波した信号 */
  mpx: Float32Array;
  detected: Float32Array;
  /** 送った電波（受けた電波と同じ位相に回す角度が rot）と、受けた電波 */
  I: Float32Array;
  Q: Float32Array;
  rot: number;
  gotI: Float32Array;
  gotQ: Float32Array;
  /** 受けた側の遅れ [サンプル] */
  shift: number;
  /** 規定の周波数偏移に対する、送った偏移の割合。受けた側の波の大きさに掛かる */
  dev: number;
  /** 音と多重信号を描く倍率 */
  audioGain: number;
  mpxGain: number;
  /** 受けた電波の大きさ（実効値） */
  rms: number;
}

const most = (v: Float32Array, step = 1): number => {
  let m = 0;
  for (let i = 0; i < v.length; i += step) m = Math.max(m, Math.abs(v[i]));
  return m;
};

export class StripReader {
  private level = { audio: 0, mpx: 0 };

  /** 波の倍率。送った信号の山に合わせてゆっくり動かし、受けた信号にも同じ倍率を掛ける */
  private gain(k: 'audio' | 'mpx', top: number, live: boolean): number {
    const v = this.level[k];
    this.level[k] = v && live ? v + (top - v) * (top > v ? 0.35 : 0.06) : top;
    return clamp(0.85 / Math.max(this.level[k], 1e-3), 1, 6);
  }

  read(s: Snap, o: StripSetup): Strip {
    const { T } = s,
      dev = o.dev / DEV_STD,
      /* 反射波のほうが強ければ、受けた側の時刻を反射波に合わせる */
      shift = Math.min(400, Math.round((o.us * o.fs) / 1e6)),
      /* 原音は送信の方式によらないので、送った信号から戻さずに番組をそのまま描く */
      sent = o.raw ? source(s) : this.audio(s, o),
      from = startOf(sent),
      heard = s.L.slice(AUDIO_DELAY + Math.round(shift / UP)).subarray(0, POINTS),
      { I, Q, rot, rms } = carrier(s, o.dev / o.fs, shift);
    return {
      sent,
      heard,
      from,
      mpx: T,
      detected: detected(s, from * UP, shift, dev),
      I,
      Q,
      rot,
      gotI: s.I.subarray(shift),
      gotQ: s.Q.subarray(shift),
      shift,
      dev,
      audioGain: this.gain('audio', most(sent), o.live),
      mpxGain: this.gain('mpx', most(T, 2), o.live),
      rms,
    };
  }

  /** 送った左の音。受信機が左右を混ぜた割合に合わせる */
  private audio(s: Snap, o: StripSetup): Float32Array {
    const { T } = s,
      n = T.length,
      w = (TAU * PILOT_HZ) / o.fs,
      mid = (AUDIO.length - 1) / 2,
      out = new Float32Array(POINTS);
    let c = 0,
      q = 0;
    for (let i = 0; i < n; i++) {
      const v = T[i] * (1 - Math.cos((TAU * i) / n));
      c += v * Math.cos(w * i);
      q += v * Math.sin(w * i);
    }
    const ph = Math.atan2(c, q),
      stereo = o.stereo && Math.hypot(c, q) / n > 0.01,
      blend = clamp(s.blend, 0, 1),
      /* プリエンファシスで上げた分を戻す */
      k = o.pre ? 1 - Math.exp(-1 / (o.pre * (o.fs / UP))) : 1;
    let l = 0,
      r = 0;
    for (let i = 0; i < POINTS; i++) {
      let m = 0,
        d = 0;
      for (let j = 0; j < AUDIO.length; j++) {
        const at = i * UP + j - mid;
        if (at < 0 || at >= n) continue;
        const v = AUDIO[j] * T[at];
        m += v;
        if (stereo) d += 2 * v * Math.sin(2 * (w * at + ph));
      }
      if (!i) {
        l = m + d;
        r = m - d;
      }
      l += (m + d - l) * k;
      r += (m - d - r) * k;
      out[i] = (l + r + (l - r) * blend) / 2;
    }
    return out;
  }
}

/** 番組の左の音の、描く区間 */
const source = (s: Snap): Float32Array => s.srcL.subarray(AUDIO_DELAY, AUDIO_DELAY + POINTS);
/** 吹き出しに描く、番組そのものの波 */
export function sourceWave(s: Snap, out: Float32Array): void {
  const v = source(s),
    st = (v.length - 1) / (out.length - 1);
  for (let i = 0; i < out.length; i++) out[i] = v[Math.round(i * st)];
}

/** 描き始める点。上向きに 0 を通る所のうち、すぐ後の山がいちばん高い所を選び、波が横へ流れて見えないようにする */
function startOf(v: Float32Array): number {
  let at = 12,
    best = -1;
  for (let k = 12; k < 150; k++) {
    if (v[k] > 0 || v[k + 1] <= 0) continue;
    let m = 0;
    for (let j = k; j < k + 60; j++) m = Math.max(m, v[j]);
    if (m > best) {
      best = m;
      at = k;
    }
  }
  return at;
}

/** 送った電波と、受けた電波に位相を合わせる角度。dev は標本化周波数に対する周波数偏移 */
function carrier(s: Snap, dev: number, shift: number) {
  const n = s.I.length,
    k = TAU * dev,
    I = new Float32Array(n),
    Q = new Float32Array(n);
  let ph = 0,
    a = 0,
    b = 0,
    power = 0;
  for (let i = 0; i < n; i++) {
    ph += k * s.T[i];
    I[i] = Math.cos(ph);
    Q[i] = Math.sin(ph);
    power += s.I[i] ** 2 + s.Q[i] ** 2;
    if (i + shift >= n) continue;
    const u = s.I[i + shift],
      v = s.Q[i + shift];
    a += u * I[i] + v * Q[i];
    b += v * I[i] - u * Q[i];
  }
  return { I, Q, rot: Math.atan2(b, a), rms: Math.sqrt(power / n) };
}

/** 検波した信号。送った信号と同じ時刻にそろえ、高い雑音と、同調のずれで付く直流を除く。描く区間だけを求める */
function detected({ M, T }: Snap, from: number, shift: number, dev: number): Float32Array {
  const n = M.length,
    mid = (MPX.length - 1) / 2,
    out = new Float32Array(n);
  let sent = 0,
    got = 0;
  for (let i = 0; i < n; i += 2) {
    sent += T[i];
    got += M[i];
  }
  const dc = ((got - sent * dev) * 2) / n;
  for (let i = Math.max(0, from - 5); i < Math.min(n, from + MPX_SPAN + 5); i++) {
    let v = 0;
    for (let k = 0; k < MPX.length; k++) {
      const j = i + k - mid + DELAY + shift;
      if (j >= 0 && j < n - 1) v += (MPX[k] * (M[j] + M[j + 1])) / 2;
    }
    out[i] = v - dc;
  }
  return out;
}

/** 吹き出しの波。三角の重みの平均で、音の高さの成分だけを残す */
export function envelope(x: Float32Array, out: Float32Array, dc = 0): void {
  const st = (x.length - 60) / out.length;
  for (let i = 0; i < out.length; i++) {
    const c = 30 + Math.floor(i * st);
    let s = 0;
    for (let k = -24; k <= 24; k++) s += x[c + k] * (25 - Math.abs(k));
    out[i] = s / 625 + dc;
  }
}
