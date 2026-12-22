/** ワークレットを読み込んで鳴らす */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { MasterOut } from '@lib/audio/master-out';
import type { Msg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

export class WaveAudio {
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private db = 0;
  /** 読み込む前に頼まれたこと */
  private waiting: Msg[] = [];
  private readonly host = new WorkletHost({
    url: workletUrl,
    wake: true,
    make: () => makeContext({ latencyHint: 'interactive' }),
    build: (ac) => {
      const node = new AudioWorkletNode(ac, 'waveform', { numberOfInputs: 0, outputChannelCount: [1] });
      node.port.onmessage = (e: MessageEvent<number>) => this.onBeat(e.data);
      this.out = new MasterOut(ac, node, this.db);
      for (const m of this.waiting) node.port.postMessage(m);
      this.waiting = [];
      this.node = node;
      return true;
    },
  });

  /** onBeat は曲の今の拍で呼ぶ */
  constructor(private readonly onBeat: (beat: number) => void) {}

  /** 鳴らせる状態にする（押した操作の中で呼ぶ）。鳴らせなければ false */
  ready(): Promise<boolean> {
    return this.host.ready();
  }
  suspend(): void {
    void this.host.ac?.suspend();
  }
  post(m: Msg): void {
    if (this.node) this.node.port.postMessage(m);
    else this.waiting.push(m);
  }
  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
}
