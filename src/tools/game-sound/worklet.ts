import { FPS } from './chip';
import { Synth } from './synth';
export type Msg =
  | { type: 'tab'; tab: Float32Array[][] }
  /** 1 コマごとの値の表と、その長さ・終わりから戻る先。at があれば位置も移す */
  | { type: 'take'; f: Float32Array; n: number; back: number; at?: number }
  | { type: 'play'; on: boolean; at?: number }
  | { type: 'speed'; s: number }
  | { type: 'mute'; m: boolean[] };
registerProcessor(
  'game-sound',
  class extends AudioWorkletProcessor {
    private s: Synth | null = null;
    private since = 0;
    constructor() {
      super();
      this.port.onmessage = (e: MessageEvent<Msg>) => {
        const m = e.data;
        if (m.type === 'tab') {
          this.s = new Synth(sampleRate, m.tab, FPS);
          return;
        }
        const s = this.s;
        if (!s) return;
        if (m.type === 'take') {
          s.frames = m.f;
          s.n = m.n;
          s.back = m.back;
          if (m.at !== undefined) s.pos = m.at;
          if (s.pos >= s.n) s.pos = 0;
        } else if (m.type === 'play') {
          s.on = m.on;
          if (m.at !== undefined) s.pos = m.at;
        } else if (m.type === 'speed') s.speed = m.s;
        else s.mute = m.m;
      };
    }
    process(_i: Float32Array[][], o: Float32Array[][]): boolean {
      const s = this.s;
      if (!s) return true;
      const was = s.on,
        e = o.slice(1).map((x) => x[0]);
      s.process(o[0][0], e.length === 4 && e[0] ? e : undefined);
      this.since += o[0][0].length;
      if (this.since > sampleRate / 90 || was !== s.on) {
        this.since = 0;
        this.port.postMessage([s.pos, s.on ? 1 : 0]);
      }
      return true;
    }
  },
);
