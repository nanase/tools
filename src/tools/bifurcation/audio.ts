/**
 * 値の列を Web Audio API で鳴らす: AudioWorklet（worklet.ts）→ 音量 → 出力。
 * 鳴らしている間に送った条件（r・写像・音の種類）は、次の処理の区切り（128 標本）から効く
 */
import { WorkletHost } from '@lib/audio/context';
import type { SoundParams } from './sound';
import workletUrl from './worklet.ts?worker&url';

export class MapAudio {
  on = false;
  private readonly wk = new WorkletHost({
    url: workletUrl,
    build: (ac) => this.build(ac),
  });
  private node: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  private msg: SoundParams | null = null;
  /** 音量（dB、0 dB = フルスケール） */
  private db = -18;
  private timer: ReturnType<typeof setTimeout> | undefined;

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'bifurcation', { numberOfInputs: 0, outputChannelCount: [1] }),
      master = ac.createGain();
    master.gain.value = 0;
    node.connect(master).connect(ac.destination);
    this.node = node;
    this.master = master;
    if (this.msg) node.port.postMessage(this.msg);
    return true;
  }

  /** 鳴らす条件を送る */
  send(p: SoundParams): void {
    this.msg = { ...p };
    this.node?.port.postMessage(this.msg);
  }

  /** 音量を変える */
  vol(db: number): void {
    this.db = db;
    this.gain();
  }

  private gain(): void {
    const { ac, master } = this;
    if (ac && master) master.gain.setTargetAtTime(this.on ? 10 ** (this.db / 20) : 0, ac.currentTime, 0.008);
  }

  /** 鳴らす・止める。鳴らせなかったら false */
  async set(on: boolean): Promise<boolean> {
    this.on = on;
    clearTimeout(this.timer);
    if (!on) {
      this.gain();
      const { ac } = this;
      this.timer = setTimeout(() => {
        if (!this.on) void ac?.suspend();
      }, 300);
      return true;
    }
    /* AudioContext は押した操作の中で作る（自動再生の制限）。iPhone の Safari は、押した操作の中で最初の await より前に
     * resume しないと鳴らない */
    const ready = this.wk.load();
    void this.ac?.resume().catch(() => {});
    if (!(await ready) || !this.ac) return false;
    try {
      await this.ac.resume();
    } catch {
      /* 再生できない環境 */
    }
    if (this.ac.state !== 'running') return false;
    this.gain();
    return true;
  }
}
