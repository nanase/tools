/**
 * 極と零点のフィルタを試聴する AudioWorklet。audio.ts が ?worker&url で読み込み、'pole-zero' として使う。
 * 音を作る部分は filter.ts にある
 */
import { PzFilter, type PzMsg } from './filter';

/* AudioWorkletGlobalScope の名前（TypeScript の DOM の型にはない） */
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;

registerProcessor(
  'pole-zero',
  class extends AudioWorkletProcessor {
    private readonly f = new PzFilter(sampleRate);
    constructor() {
      super();
      this.port.onmessage = (e: MessageEvent<PzMsg>) => this.f.recv(e.data);
    }
    process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
      const out = outputs[0];
      if (!out.length) return true;
      this.f.process(out[0]);
      for (let c = 1; c < out.length; c++) out[c].set(out[0]);
      return true;
    }
  },
);
