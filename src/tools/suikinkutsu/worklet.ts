/** 水琴窟の音を作るワークレット。主スレッドが時刻つきで送った泡を鳴らす */
import { WorkletQueue } from '@lib/audio/worklet-queue';
import { Synth, type Tuning } from './synth';

export type Msg =
  | { type: 'tune'; m: Tuning }
  | { type: 'hit'; at: number; f: number; k: number; a: number }
  | { type: 'quiet' };
interface Hit {
  at: number;
  f: number;
  k: number;
  a: number;
}
registerProcessor(
  'suikinkutsu',
  class extends AudioWorkletProcessor {
    private readonly s = new Synth(sampleRate);
    private readonly q = new WorkletQueue<Hit>(sampleRate, (h) => this.s.strike(h.f, h.k, h.a));
    constructor() {
      super();
      this.port.onmessage = (e: MessageEvent<Msg>) => {
        const m = e.data;
        if (m.type === 'tune') this.s.tune(m.m);
        else if (m.type === 'hit') this.q.push(m);
        else {
          this.q.clear();
          this.s.quiet();
        }
      };
    }
    process(_i: Float32Array[][], out: Float32Array[][]): boolean {
      const L = out[0][0];
      let i = 0;
      while (i < L.length) {
        const e = this.q.next(i, L.length, currentFrame);
        for (; i < e; i++) L[i] = this.s.next();
      }
      return true;
    }
  },
);
