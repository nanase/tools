/**
 * 標本化定理のページの音: AudioWorklet（worklet.ts）→ 音量 → 出力。
 * AudioContext は「再生」を押した操作の中で作る（自動再生の制限）。鳴らし始めと止めは音量で短く寄せる
 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { dbToAmp } from '@lib/num/db';
import type { PosMsg, SmpMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** 鳴らし始めと止めの時定数 [s] */
const FADE = 0.012;

export class SmpAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ latencyHint: 'interactive' }),
    build: (ac) => this.build(ac),
  });
  private node: AudioWorkletNode | null = null;
  private gate: GainNode | null = null;
  private master: GainNode | null = null;
  private db = -20;
  private stopT: ReturnType<typeof setTimeout> | undefined;
  /** 最後に送った設定と音源（読み込んだときに送る） */
  private last: SmpMsg | null = null;
  private readonly musics: SmpMsg[] = [];
  onPos: ((m: PosMsg) => void) | null = null;

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** 使える状態にする。鳴らせなければ false */
  ready(): Promise<boolean> {
    return this.wk.ready();
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'sampling-theorem', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      }),
      gate = ac.createGain(),
      master = ac.createGain();
    gate.gain.value = 0;
    master.gain.value = dbToAmp(this.db);
    node.connect(gate).connect(master).connect(ac.destination);
    node.port.onmessage = (e: MessageEvent<PosMsg>) => this.onPos?.(e.data);
    Object.assign(this, { node, gate, master });
    for (const m of this.musics) node.port.postMessage(m);
    if (this.last) node.port.postMessage(this.last);
    return true;
  }

  /** 設定を送る */
  set(m: Extract<SmpMsg, { type: 'set' }>): void {
    this.last = m;
    this.node?.port.postMessage(m);
  }

  /** サンプル音源を渡す（ワークレットにも同じ音源を置く） */
  music(m: Extract<SmpMsg, { type: 'music' }>): void {
    this.musics.push(m);
    this.node?.port.postMessage(m);
  }

  /** 鳴らす（時刻 t から）・止める */
  play(on: boolean, t: number): void {
    const { ac, node, gate } = this;
    if (!ac || !node || !gate) return;
    clearTimeout(this.stopT);
    const T = ac.currentTime;
    gate.gain.cancelScheduledValues(T);
    if (on) {
      gate.gain.setValueAtTime(0, T);
      node.port.postMessage({ type: 'play', on: true, t } satisfies SmpMsg);
      gate.gain.setTargetAtTime(1, T, FADE);
    } else {
      gate.gain.setTargetAtTime(0, T, FADE);
      this.stopT = setTimeout(() => node.port.postMessage({ type: 'play', on: false, t } satisfies SmpMsg), 120);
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
