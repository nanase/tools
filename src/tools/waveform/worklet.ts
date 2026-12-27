/**
 * 波形の表を読んで鳴らす AudioWorklet。audio.ts が ?worker&url で読み込み、'waveform' として使う。
 * 曲の音符か、鳴らし続ける 1 つの音（パート 0）を鳴らす。波形を替えるときは前の表から短くつなぐ
 */
import type { Table } from './wave';

export interface NoteEvent {
  /** 開始と長さ [拍] */
  t: number;
  d: number;
  /** 高さ [Hz] */
  f: number;
  /** パート */
  c: number;
}
export type Msg =
  /** パート c の波形を替える。ms はつなぎの長さ */
  | { type: 'table'; c: number; t: Table; ms: number }
  /** 1 つの音を鳴らし続ける */
  | { type: 'drone'; on: boolean }
  /** 1 つの音の高さ */
  | { type: 'freq'; f: number }
  | { type: 'gain'; c: number; g: number }
  /** 曲を替えて先頭へ戻す。len は長さ [拍] */
  | { type: 'song'; notes: NoteEvent[]; len: number }
  | { type: 'tempo'; bps: number }
  /** at を渡すと、その拍へ移る */
  | { type: 'play'; on: boolean; at?: number }
  /** every 拍ごとに波形を順に替える。null なら 'table' の波形に戻す */
  | { type: 'plan'; c: number; every: number; tables: Table[] | null };

interface Voice {
  c: number;
  ph: number;
  f: number;
  /** 立ち上がりと余韻の大きさ */
  e: number;
  /** 鳴り終わりの拍 */
  end: number;
  on: boolean;
  a: Table;
  /** 消えていく前の表と、つなぎの進み */
  b: Table | null;
  x: number;
  dx: number;
}
const N = 4096,
  PARTS = 3;

registerProcessor(
  'waveform',
  class extends AudioWorkletProcessor {
    private table: (Table | null)[] = Array(PARTS).fill(null);
    private plan: ({ every: number; tables: Table[] } | null)[] = Array(PARTS).fill(null);
    private gain: number[] = Array(PARTS).fill(1);
    /** 0 から始める。1 からだと、鳴らさないパートが最初に一瞬鳴る */
    private gainNow: number[] = Array(PARTS).fill(0);
    private voices: Voice[] = [];
    private drone: Voice | null = null;
    private droneOn = false;
    private freq = 220;
    private notes: NoteEvent[] = [];
    private len = 1;
    private beat = 0;
    private next = 0;
    private bps = 2;
    private playing = false;
    private since = 0;

    constructor() {
      super();
      this.port.onmessage = (e: MessageEvent<Msg>) => this.receive(e.data);
    }

    private receive(m: Msg): void {
      switch (m.type) {
        case 'table':
          this.table[m.c] = m.t;
          if (this.drone?.c === m.c) this.swap(this.drone, m.t, m.ms);
          if (!this.plan[m.c]) for (const v of this.voices) if (v.c === m.c) this.swap(v, m.t, m.ms);
          break;
        case 'drone':
          this.droneOn = m.on;
          if (m.on && !this.drone && this.table[0]) this.drone = this.voice(0, this.freq, this.table[0], Infinity);
          break;
        case 'freq':
          this.freq = m.f;
          break;
        case 'gain':
          this.gain[m.c] = m.g;
          break;
        case 'song':
          this.notes = m.notes;
          this.len = m.len;
          this.seek(0);
          break;
        case 'tempo':
          this.bps = m.bps;
          break;
        case 'play':
          this.playing = m.on;
          if (m.at !== undefined) this.seek(m.at);
          if (!m.on) this.release();
          break;
        case 'plan': {
          this.plan[m.c] = m.tables && { every: m.every, tables: m.tables };
          const t = this.current(m.c);
          if (t) for (const v of this.voices) if (v.c === m.c) this.swap(v, t, 12);
          break;
        }
      }
    }
    private release(): void {
      for (const v of this.voices) v.on = false;
    }
    private seek(beat: number): void {
      this.beat = beat;
      const i = this.notes.findIndex((n) => n.t >= beat - 1e-6);
      this.next = i < 0 ? this.notes.length : i;
      this.release();
    }
    /** パート c の、今の拍での波形 */
    private current(c: number): Table | null {
      const p = this.plan[c];
      return p ? p.tables[Math.floor(this.beat / p.every + 1e-6) % p.tables.length] : this.table[c];
    }
    private voice(c: number, f: number, a: Table, end: number): Voice {
      return { c, ph: 0, f, e: 0, end, on: true, a, b: null, x: 1, dx: 0 };
    }
    private swap(v: Voice, t: Table, ms: number): void {
      if (v.a === t) return;
      if (v.x >= 0.5 || !v.b) v.b = v.a;
      v.a = t;
      v.x = 0;
      v.dx = 1000 / (ms * sampleRate);
    }
    private read(t: Table, f: number, ph: number): number {
      const top = Math.floor((sampleRate * 0.46) / f);
      let k = 0;
      while (k < t.mips.length - 1 && 512 >> k > top) k++;
      const w = t.mips[k],
        x = ph * N,
        j = x | 0,
        r = x - j;
      return (w[j & (N - 1)] * (1 - r) + w[(j + 1) & (N - 1)] * r) * t.g;
    }
    /** 1 サンプルを作り、時間を進める */
    private tick(v: Voice, attack: number, decay: number): number {
      v.e += v.on ? (1 - v.e) * attack : -v.e * decay;
      let s = this.read(v.a, v.f, v.ph);
      if (v.b) {
        s = s * v.x + this.read(v.b, v.f, v.ph) * (1 - v.x);
        v.x += v.dx;
        if (v.x >= 1) {
          v.x = 1;
          v.b = null;
        }
      }
      v.ph += v.f / sampleRate;
      if (v.ph >= 1) v.ph -= 1;
      return s * v.e * this.gainNow[v.c];
    }
    /** 曲を 1 サンプルだけ進め、始まる音を足す */
    private advance(): void {
      this.beat += this.bps / sampleRate;
      if (this.beat >= this.len) {
        this.beat -= this.len;
        this.next = 0;
        this.release();
      }
      for (; this.next < this.notes.length && this.notes[this.next].t <= this.beat; this.next++) {
        const n = this.notes[this.next],
          t = this.current(n.c);
        if (t) this.voices.push(this.voice(n.c, n.f, t, n.t + n.d * 0.92));
      }
    }

    process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
      const out = outputs[0][0],
        rate = (sec: number): number => 1 - Math.exp(-1 / (sec * sampleRate)),
        attack = rate(0.004),
        slow = rate(0.01),
        decay = rate(0.02),
        glide = rate(0.02);
      for (let i = 0; i < out.length; i++) {
        let s = 0;
        for (let c = 0; c < PARTS; c++) this.gainNow[c] += (this.gain[c] - this.gainNow[c]) * 0.002;
        if (this.playing) this.advance();
        for (const v of this.voices) {
          if (this.beat >= v.end) v.on = false;
          s += this.tick(v, attack, decay);
        }
        if (this.drone) {
          this.drone.on = this.droneOn;
          this.drone.f += (this.freq - this.drone.f) * glide;
          s += this.tick(this.drone, slow, decay);
        }
        out[i] = s;
      }
      if (this.voices.length) this.voices = this.voices.filter((v) => v.on || v.e > 1e-4);
      if (this.drone && !this.droneOn && this.drone.e < 1e-5) this.drone = null;
      this.since += out.length;
      if (this.since > sampleRate / 70) {
        this.since = 0;
        this.port.postMessage(this.beat);
      }
      return true;
    }
  },
);
