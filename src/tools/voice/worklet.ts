/** 声を作る AudioWorklet。audio.ts が ?worker&url で読み込み、'voice-model' として使う */
import { Voice } from './synth';

export type Msg = { h?: Float32Array; on?: boolean; whisper?: boolean; f0?: number; rd?: number };
registerProcessor(
  'voice-model',
  class extends AudioWorkletProcessor {
    private readonly v = new Voice(sampleRate);
    constructor() {
      super();
      this.port.onmessage = (e: MessageEvent<Msg>) => {
        const { h, ...m } = e.data;
        if (h) this.v.set(h);
        Object.assign(this.v, m);
      };
    }
    process(_in: Float32Array[][], out: Float32Array[][]): boolean {
      const o = out[0];
      for (let i = 0; i < o[0].length; i++) {
        const y = 0.11 * this.v.step();
        for (const c of o) c[i] = y;
      }
      return true;
    }
  },
);
