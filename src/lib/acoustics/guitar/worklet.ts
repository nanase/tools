/**
 * ギターの音を作る AudioWorklet。tools/guitar/audio.ts と tools/chord-progression/gtr.ts が ?worker&url で読み込み、'guitar-model' として使う。
 * 受け取った撥弦・指を離す・こすれる音を、指定の時刻（AudioContext の時刻）にサンプルの単位で始める。
 * 出力はステレオ（pan で弦ごとの定位を少しずらす）で、部屋の残響を足す（どちらも再生だけで、表示用の計算には使わない）
 */
import { Reverb, type ReverbSpec } from '@lib/audio/reverb';
import { WorkletQueue } from '@lib/audio/worklet-queue';
import { type BodyDesc, Engine, type PluckMsg } from './engine';

/** 主スレッドから送るもの。at は AudioContext の時刻 [s]（過ぎていればすぐ）、pan は定位（−1 が左、1 が右） */
export type GtMsg =
  | { type: 'body'; d: BodyDesc }
  | { type: 'room'; r: ReverbSpec }
  | { type: 'pluck'; at: number; p: PluckMsg; pan: number; id: number }
  | { type: 'damp'; at: number; si: number; tau: number; id: number }
  /* 左手で弦を動かした音の高さの比（弦ごと） */
  | { type: 'bend'; at: number; si: number; r: number }
  | { type: 'noise'; at: number; si: number; buf: Float32Array; pan: number }
  | { type: 'stop'; tau: number }
  /* 予定だけを消す（一時停止。鳴っている音はそのまま） */
  | { type: 'cancel' };

type Ev = Exclude<GtMsg, { type: 'body' } | { type: 'room' } | { type: 'stop' } | { type: 'cancel' }>;

registerProcessor(
  'guitar-model',
  class extends AudioWorkletProcessor {
    private readonly e = new Engine(sampleRate, true);
    private readonly rv = new Reverb(sampleRate);
    private readonly q = new WorkletQueue<Ev>(sampleRate, (m) => this.fire(m));
    /** 右の出力がないときに捨てる先 */
    private readonly spare = new Float32Array(128);
    constructor() {
      super();
      this.port.onmessage = (ev: MessageEvent<GtMsg>) => {
        const m = ev.data;
        if (m.type === 'body') this.e.setBody(m.d);
        else if (m.type === 'room') this.rv.set(m.r);
        else if (m.type === 'stop') {
          this.q.clear();
          this.e.dampAll(m.tau);
        } else if (m.type === 'cancel') this.q.clear();
        else this.q.push(m);
      };
    }
    private fire(m: Ev): void {
      if (m.type === 'pluck') this.e.pluck(m.p, m.pan, m.id);
      else if (m.type === 'damp') this.e.damp(m.si, m.tau, m.id);
      else if (m.type === 'bend') this.e.bend(m.si, m.r);
      else this.e.noise(m.si, m.buf, m.pan);
    }
    process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
      const out = outputs[0];
      if (!out.length) return true;
      const ch = out[0],
        chR = out[1] ?? this.spare,
        n = ch.length;
      /* 次のイベントのサンプルまで進める */
      for (let i = 0, j = 0; i < n; i = j) {
        j = this.q.next(i, n, currentFrame);
        this.e.render(ch, i, j - i, chR);
      }
      /* 残響（なしなら何もしない） */
      this.rv.process(ch, chR, 0, n);
      return true;
    }
  },
);
