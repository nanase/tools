/**
 * ノイズを Web Audio API で鳴らす: AudioWorklet（worklet.ts）→ 音量 → 出力。
 * 標本化周波数は、生成の条件を作った 48 kHz に合わせる（できない環境では既定の値）。
 * AudioWorklet が送り返す音を onData に渡す
 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { dbToAmp } from '@lib/num/db';
import { random } from '@lib/num/rng';
import type { Spec } from './gen';
import type { NoiseMsg, NoiseOut } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** 鳴らす標本化周波数 */
export const AFS = 48000;

export class NoiseAudio {
  /** 鳴らしているか */
  playing = false;
  /** 送り返された音（v は条件のバージョン） */
  onData: (b: Float32Array, v: number) => void = () => {};
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ sampleRate: AFS }),
    build: (ac) => this.build(ac),
  });
  private node: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  private msg: NoiseMsg | null = null;
  private db = -30;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** AudioContext の標本化周波数（まだ作っていなければ null） */
  get fs(): number | null {
    return this.ac?.sampleRate ?? null;
  }

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'noise-gen', { numberOfInputs: 0, outputChannelCount: [2] }),
      master = ac.createGain();
    master.gain.value = 0;
    node.connect(master).connect(ac.destination);
    node.port.onmessage = (e: MessageEvent<NoiseOut>) => {
      if (this.playing) this.onData(e.data.b, e.data.v);
    };
    this.node = node;
    this.master = master;
    if (this.msg) node.port.postMessage(this.msg);
    return true;
  }

  /** 生成の条件を送る（バージョン v を付ける） */
  send(sp: Spec, v: number): void {
    this.msg = { sp, v, seed: Math.floor(random() * 2 ** 32) };
    this.node?.port.postMessage(this.msg);
  }

  vol(db: number): void {
    this.db = db;
    this.gain();
  }

  private gain(): void {
    const { ac, master } = this;
    if (ac && master) master.gain.setTargetAtTime(this.playing ? dbToAmp(this.db) : 0, ac.currentTime, 0.008);
  }

  /** 鳴らす・止める。鳴らせなかったら false */
  async setPlay(on: boolean): Promise<boolean> {
    clearTimeout(this.timer);
    if (!on) {
      this.playing = false;
      this.gain();
      const { ac } = this;
      this.timer = setTimeout(() => {
        if (!this.playing) void ac?.suspend();
      }, 300);
      return true;
    }
    /* AudioContext は押した操作の中で作る（自動再生の制限）。ready() は、最初の await より前に作って resume し、そのあとに
     * 読み込む（iPhone の Safari は、押した操作の中で最初の await より前に resume しないと鳴らない） */
    if (!(await this.wk.ready())) return false;
    this.playing = true;
    this.gain();
    return true;
  }
}
