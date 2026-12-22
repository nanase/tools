/**
 * 放送から受信までを音の流れの中で計算する AudioWorklet。player.ts が ?worker&url で読み込み、'am-link' として使う。
 * 入力 0 は番組、入力 1 は B 局、入力 2 は C 局の番組。表示用の断片を 1 秒に約 30 回返す。
 * 断片の入れ物は、読み終えたものを受け取って使い回す
 */
import { Link, type LinkInput, MAX_INTF, SIDES, type Snap, snapBuffers } from './link';
import { BLOCK } from './tx';

/** 主スレッドから送るもの。raw は原音を出す、back は読み終えた断片 */
export type LinkMsg = { set: LinkInput } | { raw: boolean } | { back: Snap };

/** 断片を返す間隔 [まとまり] */
export const SNAP_EVERY = 12;
/** 断片の入れ物の数。送る途中・主スレッドで表示中・書き込み中の 1 つずつ */
const SNAPS = 3;

registerProcessor(
  'am-link',
  class extends AudioWorkletProcessor {
    private readonly link = new Link(sampleRate);
    private readonly silence = new Float32Array(BLOCK);
    /** 混信の局の番組（左右）。使わない局は無音 */
    private readonly sides: [Float32Array, Float32Array][] = Array.from({ length: MAX_INTF }, () => [
      this.silence,
      this.silence,
    ]);
    private blocks = 0;
    /** ワークレットへ返ってきた入れ物。足りなければ新しく作る（初めの SNAPS 回だけ） */
    private readonly spare: Snap[] = [];
    private made = 0;

    constructor() {
      super();
      this.port.onmessage = ({ data }: MessageEvent<LinkMsg>) => {
        if ('set' in data) this.link.set(data.set);
        else if ('back' in data) this.spare.push(data.back);
        else this.link.compare(data.raw);
      };
    }

    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
      const main = inputs[0] ?? [],
        [outL, outR] = outputs[0];
      if (!outL || !outR) return true;
      const l = main[0] ?? this.silence,
        r = main[1] ?? l;
      for (let k = 0; k < MAX_INTF; k++) {
        const x = (k < SIDES && inputs[k + 1]) || [],
          side = this.sides[k];
        side[0] = x[0] ?? this.silence;
        side[1] = x[1] ?? side[0];
      }
      this.link.process(l, r, outL, outR, this.sides);
      if (++this.blocks % SNAP_EVERY === 0) this.report();
      return true;
    }

    private report(): void {
      let s = this.spare.pop();
      if (!s && this.made < SNAPS) {
        this.made++;
        s = this.link.snap();
      } else if (s) this.link.snap(s);
      /* 主スレッドが遅れて入れ物が戻っていなければ、今回は送らない */
      if (s) this.port.postMessage(s, snapBuffers(s));
    }
  },
);
