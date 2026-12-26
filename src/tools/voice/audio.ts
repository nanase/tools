/** 声を Web Audio API で鳴らす: AudioWorklet（worklet.ts）→ 音量 → リミッタ → 出力 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { Msg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

export class VoiceAudio {
  private node: AudioWorkletNode | null = null;
  /** 音量の手前。作り置きの音（say.ts）もここへ入れる */
  bus: GainNode | null = null;
  /** 作り置きの音を鳴らしている間 */
  saying = false;
  private out: MasterOut | null = null;
  private db = 0;
  private last: Msg = {};
  private on = false;
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ latencyHint: 'interactive' }),
    wake: true,
    build: (ac) => {
      const node = new AudioWorkletNode(ac, 'voice-model', { numberOfInputs: 0, outputChannelCount: [2] });
      this.bus = ac.createGain();
      node.connect(this.bus);
      this.out = new MasterOut(ac, this.bus, this.db);
      this.node = node;
      this.onReady?.();
      node.port.postMessage(this.last);
      return true;
    },
    resumed: () => this.idle.keep(),
  });
  private readonly idle = new IdleSuspend({ ac: () => this.wk.ac, busy: () => this.on || this.saying });
  /** 鳴らせるようになったとき（標本化周波数が決まる） */
  onReady: (() => void) | null = null;
  get fs(): number {
    return this.wk.ac?.sampleRate ?? 48000;
  }
  get live(): boolean {
    return !!this.node;
  }
  send(m: Msg): void {
    Object.assign(this.last, m);
    this.node?.port.postMessage(m);
  }
  async start(): Promise<boolean> {
    this.on = true;
    const ok = await this.wk.ready();
    if (ok) this.send({ on: this.on });
    return ok;
  }
  /** 音を出せる状態にする（操作の中で呼ぶ） */
  async open(): Promise<AudioContext | null> {
    this.saying = true;
    return (await this.wk.ready()) ? (this.wk.ac as AudioContext) : null;
  }
  done(): void {
    this.saying = false;
    this.idle.keep();
  }
  stop(): void {
    this.on = false;
    this.idle.keep();
    this.send({ on: false });
  }
  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
}
