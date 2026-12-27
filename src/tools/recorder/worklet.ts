/**
 * リコーダーの音を作る AudioWorklet。audio.ts が ?worker&url で読み込み、'recorder-model' として使う。
 * メインスレッドから共鳴と息を受け取り、噴流と管のモデル（flute.ts）で音を作る。出力は 2 つで、1 つ目は残響を足した音、2 つ目は波形の表示に使う残響のない音
 */
import { Reverb, type ReverbSpec } from '@lib/audio/reverb';
import type { Mode } from './bore';
import { Blower } from './flute';

/** 曲の 1 つのイベント（吹き始めか休み） */
export interface Ev {
  /** 曲を始めてからの時間 [s] */
  t: number;
  /** 共鳴（null は休み） */
  modes: Mode[] | null;
  /** ちょうどの息 [Pa] */
  p: number;
  /** 狙う高さ [Hz] */
  f: number;
}
export type Msg =
  /* 手で吹く。k は、ちょうどの息に対する p の比 */
  | { type: 'blow'; modes: Mode[]; f: number; p: number; k: number; tongue: boolean }
  /* 曲の息に掛ける倍率 */
  | { type: 'strength'; k: number }
  | { type: 'song'; id: number; ev: Ev[] }
  | { type: 'room'; r: ReverbSpec }
  | { type: 'stop' };
/** 曲の進み */
export interface Out {
  id: number;
  /** 鳴らしているイベントの番号（始まる前は −1） */
  i: number;
  /** 曲を始めてからの時間 [s] */
  t: number;
  end: boolean;
}

/** 最後のイベントの後、曲を終えたことにするまでの時間 [s] */
const TAIL = 0.3;

registerProcessor(
  'recorder-model',
  class extends AudioWorkletProcessor {
    private readonly bl = new Blower(sampleRate);
    private readonly rv = new Reverb(sampleRate);
    private song: { id: number; ev: Ev[]; i: number; t: number } | null = null;
    private k = 1;
    private n = 0;
    /** 直流を除くフィルタの前の値 */
    private hy = 0;
    private hx = 0;
    constructor() {
      super();
      this.port.onmessage = (e: MessageEvent<Msg>) => this.msg(e.data);
    }
    private msg(m: Msg): void {
      if (m.type === 'blow') {
        this.song = null;
        this.bl.note(m.modes, m.f, m.p, m.k, m.tongue);
      } else if (m.type === 'strength') {
        if (this.song) this.bl.to *= m.k / this.k;
        this.k = m.k;
      } else if (m.type === 'room') this.rv.set(m.r);
      else {
        this.bl.to = 0;
        this.song = m.type === 'song' ? { id: m.id, ev: m.ev, i: -1, t: 0 } : null;
      }
    }
    private tell(end: boolean): void {
      if (this.song) this.port.postMessage({ id: this.song.id, i: this.song.i, t: this.song.t, end } satisfies Out);
    }
    /** 曲を 1 サンプル進める */
    private advance(): void {
      const s = this.song;
      if (!s) return;
      s.t += 1 / sampleRate;
      const nx = s.ev[s.i + 1];
      if (nx) {
        if (s.t < nx.t) return;
        s.i++;
        this.bl.note(nx.modes, nx.f, nx.p * this.k, this.k, true);
      } else if (s.t > s.ev[s.i].t + TAIL) {
        this.tell(true);
        this.song = null;
      }
    }
    process(_in: Float32Array[][], out: Float32Array[][]): boolean {
      const L = out[0][0],
        R = out[0][1] ?? L,
        dry = out[1]?.[0];
      for (let i = 0; i < L.length; i++) {
        this.advance();
        const x = this.bl.step();
        this.hy = x - this.hx + 0.998 * this.hy;
        this.hx = x;
        L[i] = this.hy;
        if (R !== L) R[i] = this.hy;
        if (dry) dry[i] = this.hy;
      }
      this.rv.process(L, R, 0, L.length);
      this.n += L.length;
      if (this.n > sampleRate / 30) {
        this.n = 0;
        this.tell(false);
      }
      return true;
    }
  },
);
