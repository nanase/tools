/**
 * ドップラー効果の音を Web Audio API で鳴らす: AudioWorklet（worklet.ts、聞き手の位置の音圧 [Pa]）→ 音量 → 制限器 → 出力。
 * AudioContext は再生を押した操作の中で作る（自動再生の制限）。止めたら AudioContext も止めて CPU を休ませる
 */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { ampDb, dbToAmp } from '@lib/num/db';
import type { PropSet } from './prop';
import { paOf, type SourceId, sourceOf } from './sources';
import type { DopMsg, PosMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/**
 * 音量 0 dB で、音源から 10 m の音の実効値をこの大きさ（フルスケールに対する比）にする。音源ごとに大きさをそろえ、
 * 静かなエンジンもサイレンと同じくらいに聞こえるようにする（距離による変化はそのまま）
 */
const REF_10M = 0.25;
/** 音源から 10 m の音圧の実効値 [Pa] */
const pa10 = (src: SourceId): number => {
  const s = sourceOf(src);
  return paOf(s.db + ampDb(s.r0 / 10));
};

export class DopplerAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ latencyHint: 'interactive' }),
    build: (ac) => this.build(ac),
  });
  private node: AudioWorkletNode | null = null;
  private master: GainNode | null = null;
  /** 音量の前の音圧（波形・スペクトラム用） */
  analyser: AnalyserNode | null = null;
  private db = -10;
  /** 音圧 [Pa] からフルスケールへの比（音源ごと） */
  private ref = REF_10M / pa10('siren');
  private stopT: ReturnType<typeof setTimeout> | undefined;

  /** AudioContext の今の時刻 [s]（まだなければ 0） */
  get now(): number {
    return this.ac?.currentTime ?? 0;
  }

  get running(): boolean {
    return this.ac?.state === 'running' && !!this.node;
  }

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** 使える状態にする。鳴らせなければ false */
  ready(): Promise<boolean> {
    return this.wk.ready();
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'doppler', { numberOfInputs: 0, outputChannelCount: [2] }),
      master = ac.createGain(),
      lim = ac.createDynamicsCompressor(),
      an = ac.createAnalyser();
    /* 速いピークだけを抑える制限器（マッハコーンが届いたときの大きな音で割れないように） */
    lim.threshold.value = -3;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.1;
    an.fftSize = 8192;
    master.gain.value = this.gain();
    node.connect(an);
    node.connect(master).connect(lim).connect(ac.destination);
    this.node = node;
    this.master = master;
    this.analyser = an;
    return true;
  }

  private gain(): number {
    return dbToAmp(this.db) * this.ref;
  }

  private post(m: DopMsg): void {
    this.node?.port.postMessage(m);
  }

  /** 音源を鳴らし始める（記録は空から） */
  start(src: SourceId, set: PropSet, tone?: number): void {
    clearTimeout(this.stopT);
    this.ref = REF_10M / pa10(src);
    const { ac, master } = this;
    if (ac && master) {
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.setTargetAtTime(this.gain(), ac.currentTime, 0.02);
    }
    this.post({ type: 'init', src, set, tone });
  }

  set(set: PropSet): void {
    this.post({ type: 'set', set });
  }

  tone(f: number): void {
    this.post({ type: 'tone', f });
  }

  /** 動きの節目を送る（t は AudioContext の時刻 [s]） */
  pos(m: Omit<PosMsg, 'type'>): void {
    this.post({ type: 'pos', ...m });
  }

  /** 音を絞ってから止め、AudioContext も止める */
  stop(): void {
    const { ac, master } = this;
    if (!ac || !master) return;
    master.gain.setTargetAtTime(0, ac.currentTime, 0.05);
    this.stopT = setTimeout(() => {
      this.post({ type: 'stop' });
      void ac.suspend();
    }, 300);
  }

  vol(db: number): void {
    this.db = db;
    const { ac, master } = this;
    if (ac && master) master.gain.setTargetAtTime(this.gain(), ac.currentTime, 0.01);
  }
}
