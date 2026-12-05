/**
 * オーバーサンプリングのページの音: AudioWorklet（worklet.ts）→ 音量 → 出力。
 * 図と同じ 48 kHz で AudioContext を作る。作るのは「再生」を押した操作の中（自動再生の制限）。鳴らし始めと止めは音量で短く寄せる
 */
import { FS } from './dsp';
import type { OsMsg, OsPos, OsSet } from './worklet';
import workletUrl from './worklet.ts?worker&url';

type Ctor = typeof AudioContext;
const AC: Ctor | undefined =
  globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;

/** 鳴らし始めと止めの時定数 [s] */
const FADE = 0.012;

export class OsAudio {
  private ac: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private gate: GainNode | null = null;
  private master: GainNode | null = null;
  private loading: Promise<boolean> | null = null;
  private db = -31;
  private stopT: ReturnType<typeof setTimeout> | undefined;
  private last: OsSet | null = null;
  onPos: ((m: OsPos) => void) | null = null;

  private make(): AudioContext | null {
    if (!AC) return null;
    try {
      return new AC({ latencyHint: 'interactive', sampleRate: FS });
    } catch {
      /* サンプリング周波数を選べない環境 */
      return new AC({ latencyHint: 'interactive' });
    }
  }

  /** 使える状態にする。鳴らせなければ false */
  async ready(): Promise<boolean> {
    const ac = this.ac ?? this.make();
    if (!ac) return false;
    this.ac = ac;
    /* iPhone の Safari は、押した操作の中で最初の await より前に resume しないと鳴らない */
    void ac.resume().catch(() => {});
    this.loading ??= ac.audioWorklet
      .addModule(workletUrl)
      .then(() => {
        const node = new AudioWorkletNode(ac, 'oversampling', {
            numberOfInputs: 0,
            numberOfOutputs: 1,
            outputChannelCount: [1],
          }),
          gate = ac.createGain(),
          master = ac.createGain();
        gate.gain.value = 0;
        master.gain.value = 10 ** (this.db / 20);
        node.connect(gate).connect(master).connect(ac.destination);
        node.port.onmessage = (e: MessageEvent<OsPos>) => this.onPos?.(e.data);
        Object.assign(this, { node, gate, master });
        if (this.last) node.port.postMessage({ type: 'set', set: this.last } satisfies OsMsg);
        return true;
      })
      .catch(() => false);
    if (!(await this.loading)) return false;
    try {
      await ac.resume();
    } catch {
      /* 再生できない環境 */
    }
    return ac.state === 'running';
  }

  set(s: OsSet): void {
    this.last = s;
    this.node?.port.postMessage({ type: 'set', set: s } satisfies OsMsg);
  }

  /** 鳴らす（スイープの時刻 t から）・止める */
  play(on: boolean, t: number): void {
    const { ac, node, gate } = this;
    if (!ac || !node || !gate) return;
    clearTimeout(this.stopT);
    const T = ac.currentTime;
    gate.gain.cancelScheduledValues(T);
    if (on) {
      gate.gain.setValueAtTime(0, T);
      node.port.postMessage({ type: 'play', on: true, t } satisfies OsMsg);
      gate.gain.setTargetAtTime(1, T, FADE);
    } else {
      gate.gain.setTargetAtTime(0, T, FADE);
      this.stopT = setTimeout(() => node.port.postMessage({ type: 'play', on: false, t } satisfies OsMsg), 120);
    }
  }

  vol(db: number): void {
    this.db = db;
    const { ac, master } = this;
    if (ac && master) master.gain.setTargetAtTime(10 ** (db / 20), ac.currentTime, 0.01);
  }

  /** 画面が隠れたスマートフォンで AudioContext を止める */
  sleep(): void {
    void this.ac?.suspend();
  }
}
