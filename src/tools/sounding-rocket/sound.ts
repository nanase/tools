/** 音。すべて計算で作る。地上では、音が届くまでの時間の分だけ昔の音を鳴らす */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { Cam } from './cams';
import type { Mark } from './flight';
import { TRIPOD } from './shapes';
import type { Flight, State } from './track';
import { clamp, len, sub } from './vec';

/** 音の速さ [m/s]。地上から機体までの平均の気温に合わせた一定の値 */
const C = 330;
/** 地上で聞こえる大きさ。距離で弱まり、空気が薄い所で出た音ほど伝わらない（距離 700 m・地上の気圧で 1） */
const reach = (d: number, air: number): number => {
  const a = air ** 1.1 * (700 / Math.max(700, d)) ** 0.9 * Math.exp(-(d - 700) / 25e3);
  return a < 0.01 ? 0 : a;
};
/** 時刻 t にその場所で出た音が、地上のカメラへ届く時刻 [s] */
export const arrive = (f: Flight, t: number): number => t + len(sub(f.at(t).pos, TRIPOD)) / C;
/** 噴射の音。低い音を強く、ところどころ鋭く立ち上がる */
function roar(sr: number, sec: number): Float32Array {
  const n = Math.round(sr * sec),
    o = new Float32Array(n + 4800);
  let a = 0,
    b = 0,
    c = 0,
    s = 7;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 1073741823.5 - 1;
  };
  for (let i = 0; i < o.length; i++) {
    const w = r();
    a += (w - a) * 0.012;
    b += (w - b) * 0.06;
    c += (w - c) * 0.35;
    const g = 0.75 + 0.35 * Math.sin(i * 0.00071) * Math.sin(i * 0.00193);
    o[i] = (a * 7 + b * 1.7 + c * 0.22) * g;
  }
  /* つなぎ目を重ねて、繰り返しても切れないようにする */
  for (let i = 0; i < 4800; i++) {
    const k = i / 4800;
    o[i] = o[i] * Math.sqrt(k) + o[n + i] * Math.sqrt(1 - k);
  }
  return level(o.subarray(0, n), 0.16);
}
/** ばりばりという音。急に立ち上がってゆっくり戻る波をまばらに並べる */
function crackle(sr: number, sec: number): Float32Array {
  const n = Math.round(sr * sec),
    o = new Float32Array(n);
  let s = 99;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let k = 0; k < sec * 420; k++) {
    const at = Math.floor(r() * n),
      L = Math.floor(sr * (0.0008 + 0.0035 * r())),
      A = r() ** 3;
    for (let i = 0; i < L; i++) o[(at + i) % n] += A * (1 - (2 * i) / L);
  }
  return level(o, 0.12);
}
/** 風の音 */
function wind(sr: number, sec: number): Float32Array {
  const n = Math.round(sr * sec),
    o = new Float32Array(n);
  let s = 31,
    a = 0;
  for (let i = 0; i < n; i++) {
    s = (s * 16807) % 2147483647;
    a += (s / 1073741823.5 - 1 - a) * 0.3;
    o[i] = a;
  }
  return level(o, 0.16);
}
/** 平均の大きさを rms にそろえる */
function level(o: Float32Array, rms: number): Float32Array {
  let e = 0;
  for (const v of o) e += v * v;
  const k = rms / Math.sqrt(e / o.length);
  return o.map((v) => clamp(v * k, -0.95, 0.95));
}
interface Ch {
  src: AudioBufferSourceNode;
  f: BiquadFilterNode;
  g: GainNode;
}
export interface Levels {
  roar: number;
  roarF: number;
  crack: number;
  wind: number;
  windF: number;
  pitch: number;
}
/** その時刻に聞こえる大きさ（0〜1）と、高い音の限り [Hz] */
export function levels(f: Flight, s: State, cam: Cam): Levels {
  const p0 = f.at(0).p,
    air = clamp(s.p / p0, 0, 1),
    th = (x: State) => clamp(x.thrust / 5500, 0, 1.4);
  if (cam === 'ground') {
    /* 燃えている間に出た音のうち、いま届くものを探す。機体は遠ざかるので、届く順は出た順と同じ */
    const mute = { roar: 0, roarF: 200, crack: 0, wind: 0.025, windF: 380, pitch: 1 },
      burn = f.marks.find((m) => m.k === 'burn')?.t ?? 0;
    if (s.rest > 0 || arrive(f, 0) > s.t || arrive(f, burn) < s.t) return mute;
    let a = 0,
      b = Math.min(burn, s.t);
    for (let i = 0; i < 22; i++) {
      const m = (a + b) / 2;
      if (arrive(f, m) < s.t) a = m;
      else b = m;
    }
    const e = f.at(a),
      d = len(sub(e.pos, TRIPOD)),
      v = (arrive(f, a + 0.05) - arrive(f, a)) / 0.05 - 1,
      k = th(e) * reach(d, clamp(e.p / p0, 0, 1));
    return {
      roar: k * 0.95,
      roarF: clamp(9000 / (1 + d / 900), 260, 7000),
      crack: k * clamp(1.1 - d / 6000, 0, 1) * 0.75,
      wind: 0.025,
      windF: 380,
      /* 音源が遠ざかる分だけ低くなる */
      pitch: clamp(1 / (1 + v), 0.45, 1.6),
    };
  }
  const w = clamp((s.q / 90e3) ** 0.42, 0, 1) * (cam === 'chase' ? 0.55 : 0.8) + 0.06 * air,
    wf = clamp(250 + s.air * 2.6, 250, 3800);
  if (cam === 'chase')
    return {
      roar: th(s) * 0.95 * air ** 0.4,
      roarF: 5200,
      crack: th(s) * 0.55 * air ** 0.4,
      wind: w,
      windF: wf,
      pitch: 1,
    };
  /* 機体の中を伝わる音は、空気がなくても残る */
  return {
    roar: th(s) * (0.45 + 0.35 * air),
    roarF: 420 + 500 * air,
    crack: th(s) * 0.12 * air,
    wind: w,
    windF: wf,
    pitch: 0.8,
  };
}
type Bus = Record<'roar' | 'crack' | 'wind', Ch>;
interface Rig {
  ac: AudioContext;
  out: MasterOut;
  /** 音を集める所 */
  bus: GainNode;
  ch: Bus;
}
/** 切り離し・パラシュート・着地の短い音の強さ */
const HIT: Partial<Record<Mark['k'], number>> = { sep: 0.5, dro: 0.5, main: 0.7, land: 1 };
/** 時刻 a から b までに鳴らす短い音の強さ。地上では、届く距離のときだけ遅れて鳴る */
export function thumps(f: Flight, cam: Cam, a: number, b: number): number[] {
  if (f.stuck) return [];
  const p0 = f.at(0).p;
  return f.marks.flatMap((m) => {
    const hit = HIT[m.k];
    if (!hit) return [];
    if (cam !== 'ground') return a < m.t && b >= m.t ? [hit] : [];
    const t = arrive(f, m.t);
    if (a >= t || b < t) return [];
    const s = f.at(m.t),
      k = hit * reach(len(sub(s.pos, TRIPOD)), clamp(s.p / p0, 0, 1)) * 0.5;
    return k > 0.02 ? [k] : [];
  });
}
export class Sound {
  on = true;
  private rig: Rig | null = null;
  /** 映像が進んでいて、音を出し続けている間 */
  private live = false;
  /** 外から止められている間に tick を呼ばれた回数 */
  private wait = 0;
  private readonly rest = new IdleSuspend({ ac: () => this.rig?.ac ?? null, busy: () => this.live });

  /** @param db 音量 [dB] */
  constructor(private db: number) {}

  /** 鳴らせるようにする。利用者の操作の中で呼ぶ */
  start(): void {
    if (!this.on) return;
    this.rig ??= this.build();
    if (!this.rig) return;
    const { ac } = this.rig;
    void ac.resume().catch(() => undefined);
    wakeOnRelease(ac);
    this.rest.keep();
  }
  private build(): Rig | null {
    const ac = makeContext();
    if (!ac) return null;
    const bus = ac.createGain();
    return { ac, out: new MasterOut(ac, bus, this.db), bus, ch: build(ac, bus) };
  }
  set(on: boolean): void {
    if (!on) this.quiet();
    this.on = on;
  }
  vol(db: number): void {
    this.db = db;
    this.rig?.out.vol(db);
  }
  /** 続いている音を消す */
  quiet(): void {
    this.live = false;
    const { rig } = this;
    if (rig)
      for (const c of Object.values(rig.ch)) {
        c.g.gain.cancelScheduledValues(rig.ac.currentTime);
        c.g.gain.setTargetAtTime(0, rig.ac.currentTime, 0.08);
      }
  }
  /** 1 コマごとに呼び、続いている音の大きさを合わせる */
  tick(l: Levels): void {
    const { rig } = this;
    if (!this.on || !rig) return;
    if (!this.live) this.rest.keep();
    this.live = true;
    /* 着信などで外から止められたら、ときどき再開を試みる */
    if (rig.ac.state !== 'running' && ++this.wait % 60 === 0) void rig.ac.resume().catch(() => undefined);
    apply(rig.ch, l, rig.ac.currentTime);
  }
  /** 秒読みの短い音 */
  beep(hz: number, ms = 90): void {
    if (!this.on || !this.rig) return;
    const { ac, bus } = this.rig,
      o = ac.createOscillator(),
      g = ac.createGain(),
      t = ac.currentTime;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.006);
    g.gain.setTargetAtTime(0, t + ms / 1000, 0.012);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + ms / 1000 + 0.12);
  }
  /** 切り離しや着地の、こもった短い音 */
  thump(a = 1): void {
    if (!this.on || !this.rig) return;
    const { ac, bus, ch } = this.rig,
      s = ac.createBufferSource(),
      g = ac.createGain(),
      f = ac.createBiquadFilter(),
      t = ac.currentTime;
    s.buffer = ch.roar.src.buffer;
    f.frequency.value = 240;
    g.gain.setValueAtTime(1.6 * a, t);
    g.gain.setTargetAtTime(0, t + 0.02, 0.07);
    s.connect(f).connect(g).connect(bus);
    s.start(t, 1);
    s.stop(t + 0.6);
  }
}
export function build(c: BaseAudioContext, out: AudioNode): Bus {
  const mk = (d: Float32Array): Ch => {
    const b = c.createBuffer(1, d.length, c.sampleRate);
    b.copyToChannel(d as Float32Array<ArrayBuffer>, 0);
    const src = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    src.buffer = b;
    src.loop = true;
    g.gain.value = 0;
    src.connect(f).connect(g).connect(out);
    src.start();
    return { src, f, g };
  };
  return {
    roar: mk(roar(c.sampleRate, 5.3)),
    crack: mk(crackle(c.sampleRate, 3.7)),
    wind: mk(wind(c.sampleRate, 4.1)),
  };
}
export function apply(ch: Bus, l: Levels, t: number): void {
  const k = 0.03;
  ch.roar.g.gain.setTargetAtTime(l.roar, t, k);
  ch.roar.f.frequency.setTargetAtTime(l.roarF, t, k);
  ch.roar.src.playbackRate.setTargetAtTime(l.pitch, t, 0.1);
  ch.crack.g.gain.setTargetAtTime(l.crack, t, k);
  ch.crack.f.frequency.setTargetAtTime(l.roarF * 1.3, t, k);
  ch.crack.src.playbackRate.setTargetAtTime(l.pitch, t, 0.1);
  ch.wind.g.gain.setTargetAtTime(l.wind, t, k);
  ch.wind.f.frequency.setTargetAtTime(l.windF, t, k);
}
