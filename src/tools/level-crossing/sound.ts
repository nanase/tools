/** 音の合成。警報音は 700 Hz と 750 Hz ほどの 2 音を重ね、1 分に 130 回鳴らす。減り方と音色、警笛の長さと高さは見積もり */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { MasterOut } from '@lib/audio/master-out';
import { dbToAmp } from '@lib/num/db';
import { rng } from './math';

/** 警報音の間隔 [s] */
export const BEAT = 60 / 130;
/** 全体の音量 [dB] */
const LEVEL = -11.5;
/** 警笛の長さ [s] */
const HORN = 2.2;
/** 音を絞ってから AudioContext を休ませるまでの時間 [ms] */
const REST = 400;
/** 運転台で聞く、d [m] 後ろの車軸の打音の大きさ */
export const railLevel = (d: number): number => dbToAmp(-3 * d) + dbToAmp(-9 - 0.3 * d);
/** 継ぎ目の打音の帯域。[周波数, Q, 大きさ dB, 減衰 s, 余韻の割合] */
const BANDS = [
  [72, 1.1, 0, 0.09, 0],
  [185, 1.25, 4, 0.08, 0.2],
  [380, 0.9, 0, 0.055, 0.18],
  [700, 1.5, -6, 0.045, 0.18],
  [2700, 1.1, -20, 0.042, 0.18],
] as const;
/** 車輪がレールの継ぎ目を渡る 1 打。雑音を帯域に分け、速い減衰と弱い余韻で鳴らす */
export function thump(sr: number, seed: number): Float32Array {
  const n = Math.floor(sr * 0.8),
    o = new Float32Array(n),
    r = rng(seed * 7919);
  for (const [f, q, g, fast, tail] of BANDS) {
    const w = (2 * Math.PI * f) / sr,
      al = Math.sin(w) / (2 * q),
      a0 = 1 + al,
      b0 = al / a0,
      a1 = (-2 * Math.cos(w)) / a0,
      a2 = (1 - al) / a0,
      amp = dbToAmp(g);
    let x1 = 0,
      x2 = 0,
      y1 = 0,
      y2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr,
        x = (r() * 2 - 1) * (Math.exp(-t / fast) + tail * Math.exp(-t / 0.24)),
        y = b0 * (x - x2) - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      o[i] += y * amp;
    }
  }
  for (let i = 0; i < n; i++) o[i] *= Math.min(1, i / (sr * 0.0015), (n - i) / (sr * 0.05));
  /* 雑音の出方で 1 打ごとの大きさが変わらないよう、初めの 0.06 秒の強さをそろえる */
  const m = Math.floor(sr * 0.06);
  let e = 0;
  for (let i = 0; i < m; i++) e += o[i] * o[i];
  const g = 0.3 / Math.sqrt(e / m);
  for (let i = 0; i < n; i++) o[i] *= g;
  return o;
}
/** 警報音の 1 打。倍音は高いほど速く消える */
export function bell(sr: number): Float32Array {
  const len = 0.62,
    x = new Float32Array(Math.floor(sr * len));
  for (let i = 0; i < x.length; i++) {
    const t = i / sr,
      e = (1 - Math.exp(-t / 0.0025)) * Math.exp(-t / 0.17) * Math.min(1, (len - t) / 0.06);
    let v = 0;
    for (const f of [700, 750])
      for (const [k, a] of [
        [1, 1],
        [2, 0.16],
        [3, 0.3],
        [5, 0.1],
        [7, 0.04],
      ])
        v += a * Math.sin(2 * Math.PI * f * k * t) * (k > 1 ? Math.exp(-t * 3 * k) : 1);
    x[i] = v * e * 0.3;
  }
  return x;
}
/** 転がりの音の元になる、つなぎ目のない雑音 */
function rumble(sr: number): Float32Array {
  const n = sr * 3,
    lap = 2000,
    x = new Float32Array(n),
    r = rng(9);
  let lo = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    lo += (w - lo) * 0.16;
    x[i] = lo * 1.6 + w * 0.12;
  }
  for (let i = 0; i < lap; i++) x[i] = x[i] * (i / lap) + x[n - lap + i] * (1 - i / lap);
  return x.subarray(0, n - lap);
}

/** 作った AudioContext と、鳴らし続ける音の音量 */
interface Rig {
  ac: AudioContext;
  out: GainNode;
  bell: AudioBuffer;
  bellTo: AudioNode;
  hits: readonly AudioBuffer[];
  run: GainNode;
  runCut: BiquadFilterNode;
  motor: GainNode;
}
const filter = (ac: AudioContext, type: BiquadFilterType, f: number, q = 0.7, gain = 0): BiquadFilterNode => {
  const b = ac.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  b.gain.value = gain;
  return b;
};
const level = (ac: AudioContext, v = 0): GainNode => {
  const g = ac.createGain();
  g.gain.value = v;
  return g;
};

export class Sound {
  /** 音の切り替え */
  on = false;
  private rig: Rig | null = null;
  private live = false;
  private rest: ReturnType<typeof setTimeout> | undefined;
  private turn = 0;

  /** 音を出す・止める。押した操作の中で呼ぶ */
  set(on: boolean): void {
    this.on = on;
    if (!on) {
      this.play(false);
      return;
    }
    this.rig ??= this.build();
    if (!this.rig) return;
    void this.rig.ac.resume().catch(() => undefined);
    wakeOnRelease(this.rig.ac);
  }
  /** 映像が動いている間だけ鳴らす。止めるときは絞ってから AudioContext を休ませる */
  play(go: boolean): void {
    const { rig } = this,
      live = go && this.on;
    if (!rig || live === this.live) return;
    this.live = live;
    clearTimeout(this.rest);
    rig.out.gain.setTargetAtTime(live ? 1 : 0, rig.ac.currentTime, 0.03);
    if (live) void rig.ac.resume().catch(() => undefined);
    else this.rest = setTimeout(() => void rig.ac.suspend(), REST);
  }
  private build(): Rig | null {
    const ac = makeContext();
    if (!ac) return null;
    const sr = ac.sampleRate,
      buf = (x: Float32Array): AudioBuffer => {
        const b = ac.createBuffer(1, x.length, sr);
        b.getChannelData(0).set(x);
        return b;
      },
      out = level(ac),
      bellTo = filter(ac, 'peaking', 1500, 0.8, 5),
      run = level(ac),
      runCut = filter(ac, 'lowpass', 500),
      motor = level(ac),
      motorCut = filter(ac, 'lowpass', 900),
      src = ac.createBufferSource();
    new MasterOut(ac, out, LEVEL);
    bellTo.connect(out);
    /* 転がりの音は中ほどの高さを中心にし、低い所は継ぎ目の打音のために空ける */
    src.buffer = buf(rumble(sr));
    src.loop = true;
    src
      .connect(filter(ac, 'highpass', 260, 0.6))
      .connect(runCut)
      .connect(run)
      .connect(out);
    src.start();
    for (const [k, a] of [
      [1, 0.5],
      [2.02, 0.28],
      [3.7, 0.12],
    ]) {
      const o = ac.createOscillator();
      o.type = k > 1 ? 'triangle' : 'sawtooth';
      o.frequency.value = 96 * k;
      o.connect(level(ac, a)).connect(motorCut);
      o.start();
    }
    motorCut.connect(motor).connect(out);
    return {
      ac,
      out,
      bell: buf(bell(sr)),
      bellTo,
      hits: [1, 2, 3, 4].map((k) => buf(thump(sr, k))),
      run,
      runCut,
      motor,
    };
  }
  /** 1 回だけ鳴らす音を出せるときの、音の部品 */
  private get ready(): Rig | null {
    return this.live && this.rig?.ac.state === 'running' ? this.rig : null;
  }
  /** 警報音の 1 打 */
  ding(v: number): void {
    const q = this.ready;
    if (!q) return;
    const s = q.ac.createBufferSource(),
      g = level(q.ac, v);
    s.buffer = q.bell;
    s.connect(g).connect(q.bellTo);
    s.start();
    s.onended = () => g.disconnect();
  }
  /** 車輪がレールの継ぎ目を踏んだ音。far は聞く所からの距離、at は鳴らすまでの時間、k は継ぎ目の番号、cab は運転台 */
  joint(v: number, far: number, pan: number, at: number, k: number, cab: boolean): void {
    const q = this.ready;
    if (!q || v < 0.012) return;
    const { ac } = q,
      s = ac.createBufferSource(),
      p = ac.createStereoPanner();
    this.turn = (this.turn + 1) % q.hits.length;
    s.buffer = q.hits[this.turn];
    p.pan.value = pan;
    /* 傷み具合は継ぎ目ごとに決まり、1 打ごとにも少しばらつく */
    const rough = dbToAmp(3 * Math.sin(k * 12.9898) + 1.5 * Math.sin(this.turn * 5.1));
    s.connect(filter(ac, 'lowpass', cab ? 900 : 5200 / (1 + far / 14), 0.5))
      .connect(level(ac, v * rough * (cab ? 1.9 : 4.6)))
      .connect(p)
      .connect(q.out);
    s.start(ac.currentTime + 0.015 + at);
    s.onended = () => p.disconnect();
  }
  /** 長めの警笛。2 つの高さの音を重ねる */
  horn(v: number): void {
    const q = this.ready;
    if (!q) return;
    const { ac } = q,
      t = ac.currentTime + 0.02,
      off = t + HORN,
      f = filter(ac, 'lowpass', 700),
      g = level(ac);
    /* 吹き始めは息が弱く、こもって低い */
    f.frequency.setValueAtTime(700, t);
    f.frequency.exponentialRampToValueAtTime(3000, t + 0.16);
    f.frequency.setValueAtTime(3000, off);
    f.frequency.exponentialRampToValueAtTime(600, off + 0.3);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * 0.5, t + 0.09);
    g.gain.setValueAtTime(v * 0.5, off);
    g.gain.setTargetAtTime(0, off, 0.08);
    f.connect(filter(ac, 'highpass', 240))
      .connect(g)
      .connect(q.out);
    for (const [hz, a, cents] of [
      [333, 0.5, 0],
      [333.7, 0.25, 4],
      [400, 0.45, -3],
      [401, 0.22, 3],
    ]) {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = cents;
      o.frequency.setValueAtTime(hz * 0.95, t);
      o.frequency.exponentialRampToValueAtTime(hz, t + 0.12);
      o.frequency.setValueAtTime(hz, off);
      o.frequency.exponentialRampToValueAtTime(hz * 0.97, off + 0.25);
      o.connect(level(ac, a)).connect(f);
      o.start(t);
      o.stop(off + 0.7);
      o.onended = () => g.disconnect();
    }
  }
  /** 鳴り続ける音の大きさ。near は列車の近さ（0〜1）、v は速さの割合、motor は遮断機のモータの大きさ */
  level(near: number, v: number, motor: number): void {
    const q = this.ready;
    if (!q) return;
    const t = q.ac.currentTime;
    q.run.gain.setTargetAtTime(near * v * 0.45, t, 0.08);
    q.runCut.frequency.setTargetAtTime(260 + near * 1900, t, 0.1);
    q.motor.gain.setTargetAtTime(motor * 0.05, t, 0.05);
  }
}
