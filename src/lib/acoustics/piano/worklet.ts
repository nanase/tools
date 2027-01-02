/**
 * ピアノの音を作る AudioWorklet。audio.ts が ?worker&url で読み込み、'piano-model' として使う。
 * 打鍵・鍵を離す・ペダルを、指定の時刻（AudioContext の時刻）に始める。ピアノと打鍵の値は
 * 計算用の Worker（synth.ts）が求めて、MessagePort で直接送ってくる。
 * 出力はステレオで、部屋の残響を足す（再生だけ。表示用の計算には使わない）
 */
import { Reverb, type ReverbSpec } from '@lib/audio/reverb';
import { WorkletQueue } from '@lib/audio/worklet-queue';
import type { Hit } from './attack';
import { Engine, type EngineSpec } from './engine';
import { SendFilter, type SendSpec } from './send';
import { KEY_LO, KEYS } from './strings';

/** 主スレッドと計算用の Worker から送るもの。at は AudioContext の時刻 [s]（過ぎていればすぐ） */
export type PnMsg =
  | { type: 'spec'; q: EngineSpec; send: SendSpec }
  | { type: 'room'; r: ReverbSpec }
  | { type: 'port'; port: MessagePort }
  /** id は計算したピアノ（EngineSpec の id）、n は頼んだ順の番号 */
  | { type: 'strike'; at: number; h: Hit; id: number; gen: number; n: number }
  /** n は、離すまでに頼んだ最後の打鍵の番号。contact なら、ダンパーが弦に触れた時刻（待たずに下ろす） */
  | { type: 'release'; at: number; key: number; n: number; contact: boolean }
  | { type: 'releaseAll'; at: number; n: number }
  | { type: 'pedal'; at: number; on: boolean }
  | { type: 'stop'; tau: number; gen: number }
  /* 予定だけを消す（一時停止。鳴っている音はそのまま） */
  | { type: 'cancel'; gen: number }
  /** ここまでに届いたものを処理し終えたら、主スレッドへ id を返す */
  | { type: 'sync'; id: number };

type Ev = Extract<PnMsg, { at: number }>;

registerProcessor(
  'piano-model',
  class extends AudioWorkletProcessor {
    private readonly e = new Engine();
    private readonly rv = new Reverb(sampleRate);
    private send: SendFilter | null = null;
    private readonly q = new WorkletQueue<Ev>(sampleRate, (m) => this.fire(m));
    private readonly spare = new Float32Array(128);
    private readonly mono = new Float64Array(128);
    /** 止めた回数（これより古い打鍵は捨てる） */
    private gen = 0;
    /** 鍵ごとの、最後に離した時刻・それまでに頼んだ最後の打鍵の番号・ダンパーが触れた時刻として届いたか */
    private readonly offN = new Float64Array(KEYS);
    private readonly offAt = new Float64Array(KEYS);
    private readonly offC = new Uint8Array(KEYS);
    constructor() {
      super();
      this.port.onmessage = (ev: MessageEvent<PnMsg>) => this.recv(ev.data);
    }
    private recv(m: PnMsg): void {
      if (m.type === 'spec') {
        this.e.setSpec(m.q);
        this.send = new SendFilter(m.send);
      } else if (m.type === 'room') {
        /* 残響へ送る音のフィルタの遅れを、初めの遅れから引く */
        this.rv.set({ ...m.r, pre: Math.max(0, m.r.pre - SendFilter.lag / sampleRate) });
        /* 残響を切っている間は送らないので、切る前の音が残っている */
        this.send?.reset();
      } else if (m.type === 'port') m.port.onmessage = (ev: MessageEvent<PnMsg>) => this.recv(ev.data);
      else if (m.type === 'sync') this.port.postMessage(m.id);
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
      if (m.type === 'strike') {
        const k = m.h.key - KEY_LO;
        this.e.strike(m.h, m.id);
        /* 打鍵は計算を待つので、先に頼んでも、離す合図より後に届くことがある。離し終えた鍵なら、打った直後に離したことにする */
        if (m.n <= this.offN[k] && m.at <= this.offAt[k]) this.e.release(m.h.key, this.offC[k] === 1);
      } else if (m.type === 'release') {
        this.off(m, m.key - KEY_LO, m.key - KEY_LO + 1);
        this.e.release(m.key, m.contact);
      } else if (m.type === 'releaseAll') {
        this.off(m, 0, KEYS);
        this.e.releaseAll();
      } else this.e.setPedal(m.on);
    }
    /** 鍵の番号 a から b の手前までを、離したものとして覚える */
    private off(m: { at: number; n: number; contact?: boolean }, a: number, b: number): void {
      this.offN.fill(m.n, a, b);
      this.offAt.fill(Math.max(m.at, currentTime), a, b);
      this.offC.fill(+!!m.contact, a, b);
    }
    process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
      const out = outputs[0];
      if (!out.length) return true;
      const ch = out[0],
        chR = out[1] ?? this.spare,
        n = ch.length,
        { mono } = this;
      for (let i = 0, j = 0; i < n; i = j) {
        j = this.q.next(i, n, currentFrame);
        this.e.render(ch, i, j - i, chR);
      }
      if (!this.rv.active) return true;
      for (let i = 0; i < n; i++) mono[i] = 0.5 * (ch[i] + chR[i]);
      this.send?.run(mono);
      this.rv.process(ch, chR, 0, n, mono);
      return true;
    }
  },
);
