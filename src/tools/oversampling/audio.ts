/**
 * オーバーサンプリングのページの音: AudioWorklet（worklet.ts）→ 音量 → 出力。
 * 図と同じ 48 kHz で AudioContext を作る。作るのは「再生」を押した操作の中（自動再生の制限）。鳴らし始めと止めは音量で短く寄せる
 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { dbToAmp } from '@lib/num/db';
import { FS } from './dsp';
import type { OsMsg, OsPos, OsSet } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** 鳴らし始めと止めの時定数 [s] */
const FADE = 0.012;

export class OsAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    /* サンプリング周波数を選べない環境では装置の値で */
    make: () => makeContext({ latencyHint: 'interactive', sampleRate: FS }),
    build: (ac) => this.build(ac),
  });
  private node: AudioWorkletNode | null = null;
  private gate: GainNode | null = null;
  private master: GainNode | null = null;
  private db = -31;
  private stopT: ReturnType<typeof setTimeout> | undefined;
  private last: OsSet | null = null;
  onPos: ((m: OsPos) => void) | null = null;

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** 使える状態にする。鳴らせなければ false */
  ready(): Promise<boolean> {
    return this.wk.ready();
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'oversampling', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      }),
      gate = ac.createGain(),
      master = ac.createGain();
    gate.gain.value = 0;
    master.gain.value = dbToAmp(this.db);
    node.connect(gate).connect(master).connect(ac.destination);
    node.port.onmessage = (e: MessageEvent<OsPos>) => this.onPos?.(e.data);
    Object.assign(this, { node, gate, master });
    if (this.last) node.port.postMessage({ type: 'set', set: this.last } satisfies OsMsg);
    return true;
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
    if (ac && master) master.gain.setTargetAtTime(dbToAmp(db), ac.currentTime, 0.01);
  }

  /** 画面が隠れたスマートフォンで AudioContext を止める */
  sleep(): void {
    void this.ac?.suspend();
  }
}
