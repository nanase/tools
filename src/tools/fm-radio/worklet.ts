/**
 * 放送から受信までを音の流れの中で計算する AudioWorklet。player.ts が ?worker&url で読み込み、'fm-link' として使う。
 * 入力 0 は番組、入力 1 は B 局の番組。表示用の断片を 1 秒に約 30 回返す。断片の入れ物は、読み終えたものを受け取って使い回す
 */
import { CAP_MPX, CAP_RF, type Filters, LATENCY, Link, type LinkParams } from './link';
import { SNAP_AUDIO, SNAP_EVERY, type Snap, snapBuffers } from './measure';
import { BLOCK } from './tx';

/** 主スレッドから送るもの。raw は原音を出す、back は読み終えた断片 */
export type LinkMsg = { set: Partial<LinkParams>; filters?: Partial<Filters> } | { raw: boolean } | { back: Snap };

/** 原音を、受信した音と同じだけ（LATENCY）遅らせる輪の長さ。切り替えたときに拍がずれないようにする */
const DELAY_RING = 512;
/** 断片の入れ物の数。送る途中・主スレッドで表示中・書き込み中の 1 つずつ */
const SNAPS = 3;
/** 原音の大きさを、受信した音にそろえる倍率 */
const RAW_GAIN = 0.9;
/** 原音と受信した音が入れ替わる速さ（1 サンプルごとの割合。約 5 ms） */
const FADE = 0.004;

const emptySnap = (): Snap => ({
  I: new Float32Array(CAP_RF),
  Q: new Float32Array(CAP_RF),
  M: new Float32Array(CAP_MPX),
  T: new Float32Array(CAP_MPX),
  L: new Float32Array(SNAP_AUDIO),
  R: new Float32Array(SNAP_AUDIO),
  srcL: new Float32Array(SNAP_AUDIO),
  srcR: new Float32Array(SNAP_AUDIO),
  lock: 0,
  blend: 0,
});

registerProcessor(
  'fm-link',
  class extends AudioWorkletProcessor {
    private readonly link = new Link(sampleRate);
    private readonly silence = new Float32Array(BLOCK);
    private raw = false;
    private mix = 0;
    private blocks = 0;
    private readonly lateL = new Float32Array(DELAY_RING);
    private readonly lateR = new Float32Array(DELAY_RING);
    private lateAt = 0;
    private readonly heardL = new Float32Array(SNAP_AUDIO);
    private readonly heardR = new Float32Array(SNAP_AUDIO);
    private readonly srcL = new Float32Array(SNAP_AUDIO);
    private readonly srcR = new Float32Array(SNAP_AUDIO);
    private heardAt = 0;
    private readonly snaps: Snap[] = Array.from({ length: SNAPS }, emptySnap);

    constructor() {
      super();
      this.port.onmessage = ({ data }: MessageEvent<LinkMsg>) => {
        if ('set' in data) this.link.set(data.set, data.filters);
        else if ('back' in data) this.snaps.push(data.back);
        else this.raw = data.raw;
      };
    }

    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
      const [main = [], other = []] = inputs,
        [outL, outR] = outputs[0];
      if (!outL || !outR) return true;
      const l = main[0] ?? this.silence,
        r = main[1] ?? l,
        l2 = other[0] ?? this.silence;
      this.link.process(l, r, outL, outR, l2, other[1] ?? l2);
      this.blend(l, r, outL, outR);
      if (++this.blocks % SNAP_EVERY === 0) this.report();
      return true;
    }

    /** 原音へクロスフェードし、出力した音と原音を表示用に記録する */
    private blend(l: Float32Array, r: Float32Array, outL: Float32Array, outR: Float32Array): void {
      const to = this.raw ? 1 : 0,
        { gain } = this.link.p;
      for (let i = 0; i < outL.length; i++) {
        this.lateL[this.lateAt] = l[i];
        this.lateR[this.lateAt] = r[i];
        const q = (this.lateAt - LATENCY + DELAY_RING) % DELAY_RING;
        this.lateAt = (this.lateAt + 1) % DELAY_RING;
        this.mix += (to - this.mix) * FADE;
        const srcL = this.lateL[q] * gain,
          srcR = this.lateR[q] * gain;
        outL[i] += (srcL * RAW_GAIN - outL[i]) * this.mix;
        outR[i] += (srcR * RAW_GAIN - outR[i]) * this.mix;
        this.srcL[this.heardAt] = srcL;
        this.srcR[this.heardAt] = srcR;
        this.heardL[this.heardAt] = outL[i];
        this.heardR[this.heardAt] = outR[i];
        this.heardAt = (this.heardAt + 1) % SNAP_AUDIO;
      }
    }

    private report(): void {
      const { cap, lock, blend } = this.link,
        s = this.snaps.pop();
      /* 主スレッドが遅れて入れ物が戻っていなければ、今回は送らない */
      if (s) {
        s.I.set(cap.I);
        s.Q.set(cap.Q);
        s.M.set(cap.M);
        s.T.set(cap.T);
        this.unroll(this.heardL, s.L);
        this.unroll(this.heardR, s.R);
        this.unroll(this.srcL, s.srcL);
        this.unroll(this.srcR, s.srcR);
        s.lock = lock;
        s.blend = blend;
        this.port.postMessage(s, snapBuffers(s));
      }
      cap.nRf = cap.nMpx = 0;
    }

    /** 輪を、古い順の並びに直して写す */
    private unroll(from: Float32Array, to: Float32Array): void {
      for (let i = 0, at = this.heardAt; i < SNAP_AUDIO; i++) {
        to[i] = from[at];
        at = (at + 1) % SNAP_AUDIO;
      }
    }
  },
);
