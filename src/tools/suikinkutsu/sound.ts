/** 音の出口: AudioWorklet → 音量 → リミッタ → 出力。鳴らす操作の中で作る */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { MasterOut } from '@lib/audio/master-out';
import type { Tuning } from './synth';
import type { Msg } from './worklet';
import url from './worklet.ts?worker&url';

/** 送ってから鳴るまでに、少なくとも空ける時間 [s] */
const LEAD = 0.01;

export class Sound {
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private tuning: Tuning | null = null;
  private db = 0;
  /** 鳴らすことを頼まれているか。準備を待つ間に止められたら、鳴らさない */
  private want = false;
  on = false;
  private readonly wk = new WorkletHost({
    url,
    make: () => makeContext({ latencyHint: 'interactive' }),
    wake: true,
    build: (ac) => {
      this.node = new AudioWorkletNode(ac, 'suikinkutsu', { numberOfInputs: 0, outputChannelCount: [1] });
      this.out = new MasterOut(ac, this.node, this.db);
      if (this.tuning) this.post({ type: 'tune', m: this.tuning });
      return true;
    },
  });

  private post(m: Msg): void {
    this.node?.port.postMessage(m);
  }

  /** 押した操作の中で呼ぶ。鳴らせなければ false */
  async start(): Promise<boolean> {
    this.want = true;
    const ok = await this.wk.ready();
    if (!this.want) {
      this.sleep();
      return true;
    }
    this.on = ok;
    return ok;
  }

  stop(): void {
    this.want = this.on = false;
    this.post({ type: 'quiet' });
    this.sleep();
  }

  private sleep(): void {
    void this.wk.ac?.suspend().catch(() => undefined);
  }

  /** かめの響きを替える */
  tune(m: Tuning): void {
    this.tuning = m;
    this.post({ type: 'tune', m });
  }

  /** 今から wait 秒後に、周波数 f・弱まる速さ k・強さ a の泡を鳴らす */
  hit(wait: number, f: number, k: number, a: number): void {
    if (this.on && this.wk.ac) this.post({ type: 'hit', at: this.wk.ac.currentTime + Math.max(LEAD, wait), f, k, a });
  }

  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
}
