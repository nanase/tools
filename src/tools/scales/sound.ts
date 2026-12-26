/** 音: 1 音ずつ波形を作って流す → 薄い残響 → 音量とリミッタ。どの音階も同じ音色で鳴らす */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import { nowS } from '@lib/num/clock';
import type { Voice } from './player';
import { BASE, render, type Timbre } from './wave';

/** 残響の長さと、減る速さ [s]・混ぜる量 */
const TAIL = 1.6,
  DECAY = 0.32,
  WET = 0.16;
/** 音の時計と画面の時計のずれが、これを超えたら合わせ直す [s] */
const SLIP = 0.03;

export class Sound implements Voice {
  private ac: AudioContext | null = null;
  private bus: GainNode | null = null;
  private out: MasterOut | null = null;
  /** 音の時計 − 画面の時計 [s] */
  private gap: number | null = null;
  private live: { s: AudioBufferSourceNode; g: GainNode; t: number }[] = [];
  private low: { o: OscillatorNode[]; g: GainNode } | null = null;
  private readonly made = new Map<string, AudioBuffer>();
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.busy() });
  timbre: Timbre = 'string';
  busy: () => boolean = () => false;
  /** ブラウザや OS が音を止めたとき */
  onLost: (() => void) | null = null;
  constructor(private db: number) {}

  /** 使える状態にする。押した操作の中で呼ぶ。鳴らせなければ false */
  async ready(): Promise<boolean> {
    try {
      this.ac ??= this.build();
      if (!this.ac) return false;
      wakeOnRelease(this.ac);
      await this.ac.resume();
    } catch {
      return false;
    }
    this.gap = null;
    this.idle.keep();
    return this.ac.state === 'running';
  }
  private build(): AudioContext | null {
    const ac = makeContext({ latencyHint: 'interactive' });
    if (!ac) return null;
    const fs = ac.sampleRate,
      n = Math.round(fs * TAIL),
      ir = ac.createBuffer(2, n, fs),
      sum = ac.createGain(),
      send = ac.createGain(),
      wet = ac.createConvolver();
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      let y = 0;
      for (let i = 0; i < n; i++) {
        y += ((Math.random() * 2 - 1) * Math.exp(-i / (fs * DECAY)) - y) * 0.35;
        d[i] = y;
      }
    }
    wet.buffer = ir;
    send.gain.value = WET;
    this.bus = ac.createGain();
    this.bus.connect(sum);
    this.bus.connect(send).connect(wet).connect(sum);
    this.out = new MasterOut(ac, sum, this.db);
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') this.idle.keep();
      else this.onLost?.();
    });
    return ac;
  }
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend().catch(() => undefined);
  }
  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
  /** 鳴らしてから耳に届くまでの遅れ [s] */
  get lag(): number {
    return this.ac?.outputLatency || this.ac?.baseLatency || 0;
  }
  /** 画面の時計 t にあたる、音の時計の時刻。細かい揺れは追わず、大きくずれたときだけ合わせ直す */
  private at(ac: AudioContext, t: number): number {
    const g = ac.currentTime - nowS();
    if (this.gap === null || Math.abs(g - this.gap) > SLIP) this.gap = g;
    return Math.max(ac.currentTime, t + this.gap);
  }
  private wave(ac: AudioContext, cents: number, dur: number): AudioBuffer {
    const key = `${this.timbre}|${cents}|${dur.toFixed(2)}`,
      old = this.made.get(key);
    if (old) return old;
    const x = render(this.timbre, BASE * 2 ** (cents / 1200), dur, ac.sampleRate),
      b = ac.createBuffer(1, x.length, ac.sampleRate);
    b.copyToChannel(x, 0);
    if (this.made.size > 160) this.made.clear();
    this.made.set(key, b);
    return b;
  }
  note(cents: number, t: number, dur: number): void {
    const { ac, bus } = this;
    if (!ac || !bus) return;
    const s = ac.createBufferSource(),
      g = ac.createGain(),
      at = this.at(ac, t);
    s.buffer = this.wave(ac, cents, dur);
    s.connect(g).connect(bus);
    s.start(at);
    /* 弦は、次の音に重ならないうちに響きを抑える */
    if (this.timbre === 'string') g.gain.setTargetAtTime(0, at + dur + 0.12, 0.13);
    const item = { s, g, t: at };
    this.live.push(item);
    s.onended = () => {
      this.live = this.live.filter((v) => v !== item);
    };
    this.idle.keep();
  }
  hush(): void {
    const { ac } = this;
    if (!ac) return;
    const t = ac.currentTime;
    for (const v of this.live) {
      if (v.t > t) v.s.stop();
      else {
        v.g.gain.cancelScheduledValues(t);
        v.g.gain.setTargetAtTime(0, t, 0.04);
        v.s.stop(t + 0.3);
      }
    }
    this.live = [];
  }
  cut(t: number): void {
    const { ac } = this;
    if (!ac) return;
    const at = this.at(ac, t);
    this.live = this.live.filter((v) => {
      if (v.t <= at) return true;
      v.s.stop();
      return false;
    });
  }
  /** 音階のいちばん下の音と、その 1 オクターブ下を鳴らし続ける */
  drone(on: boolean): void {
    const { ac, bus } = this;
    if (!ac || !bus || on === !!this.low) return;
    const t = ac.currentTime;
    if (this.low) {
      this.low.g.gain.setTargetAtTime(0, t, 0.12);
      for (const o of this.low.o) o.stop(t + 0.8);
      this.low = null;
      return;
    }
    const g = ac.createGain(),
      w = ac.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, 0.5, 0.28, 0.14, 0.08]));
    g.gain.value = 0;
    g.gain.setTargetAtTime(0.085, t, 0.25);
    g.connect(bus);
    const o = [0.5, 1].map((k) => {
      const q = ac.createOscillator();
      q.setPeriodicWave(w);
      q.frequency.value = BASE * k;
      q.connect(g);
      q.start();
      return q;
    });
    this.low = { o, g };
  }
}
