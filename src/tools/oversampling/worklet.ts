/**
 * オーバーサンプリングの音を作る AudioWorklet。audio.ts が ?worker&url で読み込み、'oversampling' として使う。
 * スイープの間は今の時刻と周波数を 1 秒に 30 回送る
 */
import { Gen, sweepF, type WaveId } from './dsp';

/* AudioWorkletGlobalScope の名前（TypeScript の DOM の型にはない） */
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

export interface OsSet {
  wave: WaveId;
  n: number;
  lpf: boolean;
  /** 周波数 [Hz]（スイープしないとき） */
  f: number;
  sweep: boolean;
  /** スイープの 1 周の時間 [s] */
  swd: number;
}
/** 主スレッドから送るもの */
export type OsMsg =
  | { type: 'set'; set: OsSet }
  /** 鳴らす・止める。t はスイープの時刻 [s] */
  | { type: 'play'; on: boolean; t: number };
/** 主スレッドへ送るもの */
export interface OsPos {
  t: number;
  f: number;
}

registerProcessor(
  'oversampling',
  class extends AudioWorkletProcessor {
    private gen = new Gen(sampleRate);
    private set: OsSet | null = null;
    private on = false;
    private t = 0;
    private since = 0;
    constructor() {
      super();
      this.port.onmessage = (ev: MessageEvent<OsMsg>) => {
        const m = ev.data;
        if (m.type === 'set') this.set = m.set;
        else {
          this.on = m.on;
          this.t = m.t;
        }
      };
    }
    process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
      const ch = outputs[0]?.[0];
      if (!ch) return true;
      const s = this.set;
      if (!this.on || !s) {
        ch.fill(0);
        return true;
      }
      const t0 = this.t,
        dt = 1 / sampleRate;
      this.gen.render(ch, s, s.sweep ? (i) => sweepF(t0 + i * dt, s.swd) : () => s.f);
      this.t = (t0 + ch.length * dt) % s.swd;
      this.since += ch.length;
      if (this.since >= sampleRate / 30) {
        this.since = 0;
        this.port.postMessage({ t: this.t, f: s.sweep ? sweepF(this.t, s.swd) : s.f } satisfies OsPos);
      }
      return true;
    }
  },
);
