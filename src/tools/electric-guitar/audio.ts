/**
 * エレキギターを Web Audio API で鳴らす: AudioWorklet（worklet.ts）→ 音量 → リミッタ → 出力。
 * ワークレットが送る段ごとの波形と弦の様子（Snap）を onSnap で渡す
 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { dbToAmp } from '@lib/num/db';
import type { Msg, Snap } from './proc';
import workletUrl from './worklet.ts?worker&url';

export class EgAudio {
  /** ワークレットから届くスナップショット */
  onSnap: ((s: Snap) => void) | null = null;
  /** 準備ができたとき（設定をまとめて送り直す） */
  onReady: (() => void) | null = null;
  /** AudioContext が止まったとき（ブラウザや OS が止めたとき） */
  onLost: (() => void) | null = null;
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ latencyHint: 'interactive' }),
    wake: true,
    build: (ac) => this.build(ac),
  });
  private node: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  private db = -14;

  /** サンプリング周波数 [Hz]（作る前は 48 kHz） */
  get rate(): number {
    return this.ac?.sampleRate ?? 48000;
  }

  /** 音を出せる状態か */
  get live(): boolean {
    return !!this.node && this.ac?.state === 'running';
  }

  /** AudioContext の時刻 [s]（止めている間は null） */
  now(): number | null {
    return this.ac?.state === 'running' ? this.ac.currentTime : null;
  }

  suspend(): void {
    void this.ac?.suspend();
  }

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** AudioContext を作って動かす（押した操作の中で呼ぶ）。鳴らせなかったら false */
  ready(): Promise<boolean> {
    return this.wk.ready();
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'electric-guitar', { numberOfInputs: 0, outputChannelCount: [2] }),
      master = ac.createGain(),
      /* フィードバックや大きな歪みでフルスケールを超えそうなときだけ働く安全のためのリミッタ */
      lim = ac.createDynamicsCompressor();
    lim.threshold.value = -3;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.15;
    master.gain.value = dbToAmp(this.db);
    node.port.onmessage = (e: MessageEvent<Snap>) => this.onSnap?.(e.data);
    node.connect(master).connect(lim).connect(ac.destination);
    this.node = node;
    this.master = master;
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running') this.onLost?.();
    });
    this.onReady?.();
    return true;
  }

  post(m: Msg): void {
    this.node?.port.postMessage(m);
  }

  /** 音量 [dB] */
  vol(db: number): void {
    this.db = db;
    const { ac, master } = this;
    if (ac && master) master.gain.setTargetAtTime(dbToAmp(db), ac.currentTime, 0.008);
  }
}
