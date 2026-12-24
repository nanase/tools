/** サイレンの音を作る AudioWorklet。sound.ts が読み込む */
import { AirFilter } from '@lib/audio/air';
import { HS, LEN, type Setup, SOFT, tables } from './core';

export type Msg =
  | { t: 'set'; s: Setup }
  | { t: 'rps'; v: number }
  /** 時刻 at に、音 i のふたを v（0〜1）まで開ける。i が −1 なら全部 */
  | { t: 'open'; i: number; v: number; at: number }
  /** 手で押している音 */
  | { t: 'hold'; i: number; on: boolean }
  | { t: 'clear' }
  /** 聴く場所までの吸収の係数 */
  | { t: 'air'; p: number };

const TAU = Math.PI * 2;
registerProcessor(
  'music-siren',
  class extends AudioWorkletProcessor {
    private s: Setup | null = null;
    private tb: Float32Array[] = [];
    private ph = new Float64Array(16);
    private shaft = new Float64Array(16);
    private open = new Float64Array(16);
    private mid = new Float64Array(16);
    private want = new Float64Array(16);
    private hold = new Float64Array(16);
    private odd: number[][] = [];
    private rps = 0;
    private goal = 0;
    private lp = 0;
    private n1 = 0;
    private n2 = 0;
    private air = new AirFilter();
    /** 負なら、まだ決まっていない */
    private airTo = -1;
    private q: { i: number; v: number; at: number }[] = [];
    constructor() {
      super();
      /* 穴の仕上がりの差による、1 回転ごとの強弱と間隔のゆらぎ */
      for (let i = 0; i < 16; i++)
        this.odd.push([0, 1, 2, 3, 4, 5].map((k) => Math.sin(i * 12.9 + k * 78.2) * (k < 3 ? 1 : TAU)));
      this.port.onmessage = (e: MessageEvent<Msg>) => {
        const m = e.data;
        if (m.t === 'set') {
          const o = this.s;
          if (!o || o.a !== m.s.a || o.b !== m.s.b) this.tb = tables(m.s.a, m.s.b);
          if (o && o.kind !== m.s.kind) this.want.fill(0);
          this.s = m.s;
        } else if (m.t === 'rps') this.goal = m.v;
        else if (m.t === 'open') {
          this.q.push(m);
          this.q.sort((x, y) => x.at - y.at);
        } else if (m.t === 'hold') this.hold[m.i] = m.on ? 1 : 0;
        else if (m.t === 'clear') {
          this.q = [];
          this.want.fill(0);
        } else {
          if (this.airTo < 0) this.air.p = m.p;
          this.airTo = m.p;
        }
      };
    }
    process(_i: Float32Array[][], outs: Float32Array[][]): boolean {
      const out = outs[0][0],
        { s, tb } = this;
      if (!s || !out) return true;
      const fs = sampleRate,
        kr = 1 - Math.exp(-1 / (0.03 * fs)),
        /* ふたの動き。電磁石が引く速さを想定した */
        ko = 1 - Math.exp(-1 / (0.009 * fs)),
        kl = 1 - Math.exp((-TAU * SOFT) / fs),
        nv = s.voices.length;
      if (this.airTo >= 0) this.air.p += (this.airTo - this.air.p) * 0.05;
      for (let j = 0; j < out.length; j++) {
        const now = currentTime + j / fs;
        while (this.q.length && this.q[0].at <= now) {
          const e = this.q.shift();
          if (e) for (let i = 0; i < 16; i++) if (e.i < 0 || e.i === i) this.want[i] = e.v;
        }
        this.rps += (this.goal - this.rps) * kr;
        const blow = s.pow ? Math.min(3, (Math.max(0, this.rps) / s.ref) ** s.pow) : 1,
          white = Math.random() * 2 - 1;
        this.n1 += 0.22 * (white - this.n1);
        this.n2 += 0.03 * (this.n1 - this.n2);
        const jet = this.n1 - this.n2;
        let y = 0;
        for (let i = 0; i < nv; i++) {
          this.mid[i] += (Math.max(this.want[i], this.hold[i]) - this.mid[i]) * ko;
          this.open[i] += (this.mid[i] - this.open[i]) * ko;
          const v = s.voices[i],
            w = v.r * this.rps;
          this.ph[i] = (this.ph[i] + (v.n * w) / fs) % 1;
          this.shaft[i] = (this.shaft[i] + w / fs) % 1;
          const g = this.open[i];
          if (g < 1e-5) continue;
          const f = Math.max(0.01, v.n * w),
            c = this.odd[i],
            th = TAU * this.shaft[i];
          let h = 0;
          while (h + 1 < HS.length && HS[h + 1] * f < 0.4 * fs) h++;
          if (f * HS[h] > 0.45 * fs) continue;
          let p = this.ph[i] + 0.006 * c[0] * Math.sin(th + c[3]) + 0.003 * c[1] * Math.sin(2 * th + c[4]);
          p = (p - Math.floor(p)) * LEN;
          const k = p | 0,
            t = tb[h],
            x = t[k] + (t[k + 1] - t[k]) * (p - k),
            wob = 1 + 0.035 * c[0] * Math.cos(th + c[5]) + 0.025 * c[2] * Math.cos(3 * th),
            /* 音圧は変化の速さに比例する。低い回転では弱くなる */
            lv = s.pow ? blow : Math.min(1, f / 60);
          y += g * lv * (x * wob + s.hiss * jet * (0.4 + 0.6 * Math.max(0, Math.cos(TAU * this.ph[i]))));
        }
        this.lp += kl * (y - this.lp);
        out[j] = this.air.step(this.lp) * s.gain;
      }
      for (let c = 1; c < outs[0].length; c++) outs[0][c].set(out);
      return true;
    }
  },
);
