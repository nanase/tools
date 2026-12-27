/**
 * ピアノの音を作る AudioWorklet。audio.ts が ?worker&url で読み込み、'piano-model' として使う。
 * 打鍵・鍵を離す・ペダルを、指定の時刻（AudioContext の時刻）にサンプルの単位で始める。打鍵のモデルは
 * 計算用の Worker（synth.ts）が求めて、MessagePort で直接送ってくる。
 * 出力はステレオで、部屋の残響を足す（再生だけ。表示用の計算には使わない）
 */
import { Reverb, type ReverbSpec } from '@lib/audio/reverb';
import { WorkletQueue } from '@lib/audio/worklet-queue';
import { type BoardDesc, Engine } from './engine';
import type { StrikeMsg } from './model';

/** 主スレッドと計算用の Worker から送るもの。at は AudioContext の時刻 [s]（過ぎていればすぐ） */
export type PnMsg =
  | { type: 'board'; d: BoardDesc }
  | { type: 'room'; r: ReverbSpec }
  | { type: 'port'; port: MessagePort }
  | { type: 'strike'; at: number; p: StrikeMsg; gen: number }
  | { type: 'release'; at: number; key: number }
  | { type: 'releaseAll'; at: number }
  | { type: 'pedal'; at: number; on: boolean }
  | { type: 'stop'; tau: number; gen: number }
  /* 予定だけを消す（一時停止。鳴っている音はそのまま） */
  | { type: 'cancel'; gen: number };

type Ev = Extract<PnMsg, { at: number }>;

registerProcessor(
  'piano-model',
  class extends AudioWorkletProcessor {
    private readonly e = new Engine(sampleRate, true);
    private readonly rv = new Reverb(sampleRate);
    private readonly q = new WorkletQueue<Ev>(sampleRate, (m) => this.fire(m));
    private readonly spare = new Float32Array(128);
    /** 止めた回数（これより古い打鍵は捨てる） */
    private gen = 0;
    constructor() {
      super();
      this.port.onmessage = (ev: MessageEvent<PnMsg>) => this.recv(ev.data);
    }
    private recv(m: PnMsg): void {
      if (m.type === 'board') this.e.setBoard(m.d);
      else if (m.type === 'room') this.rv.set(m.r);
      else if (m.type === 'port') m.port.onmessage = (ev: MessageEvent<PnMsg>) => this.recv(ev.data);
      else if (m.type === 'stop') {
        this.q.clear();
        this.gen = m.gen;
        this.e.stopAll(m.tau);
      } else if (m.type === 'cancel') {
        this.q.clear();
        this.gen = m.gen;
      } else if (m.type !== 'strike' || m.gen >= this.gen) {
        /* 同じ時刻なら、届いた順（鍵を離す・ペダル → 打鍵の順を崩さない） */
        this.q.push(m);
      }
    }
    private fire(m: Ev): void {
      if (m.type === 'strike') this.e.strike(m.p);
      else if (m.type === 'release') this.e.release(m.key);
      else if (m.type === 'releaseAll') this.e.releaseAll();
      else this.e.setPedal(m.on);
    }
    process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
      const out = outputs[0];
      if (!out.length) return true;
      const ch = out[0],
        chR = out[1] ?? this.spare,
        n = ch.length;
      for (let i = 0, j = 0; i < n; i = j) {
        j = this.q.next(i, n, currentFrame);
        this.e.render(ch, i, j - i, chR);
      }
      this.rv.process(ch, chR, 0, n);
      return true;
    }
  },
);
