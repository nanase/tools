/** サイレンの音を鳴らす: ワークレット → 距離の大きさ・町の反射 → 音量とリミッタ */
import { airPole } from '@lib/audio/air';
import { WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { Setup } from './core';
import type { Voicer } from './machine';
import type { Msg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** 建物に当たって遅れて届く音 [遅れ s, 強さ] */
const ECHO = [
  [0.13, 0.42],
  [0.21, 0.3],
  [0.34, 0.34],
  [0.52, 0.22],
  [0.81, 0.17],
  [1.2, 0.09],
] as const;
/** 町の反射の応答。飛び飛びの反射と、薄い尾 */
function town(ac: AudioContext): AudioBuffer {
  const fs = ac.sampleRate,
    n = Math.round(fs * 2.6),
    ir = ac.createBuffer(2, n, fs);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / fs;
      lp += 0.16 * (Math.random() * 2 - 1 - lp);
      d[i] = t < 0.05 ? 0 : lp * 0.07 * Math.exp(-t / 0.55);
    }
    for (const [t, g] of ECHO) {
      const i0 = Math.round((t + c * 0.007) * fs);
      for (let i = 0; i < 40; i++) d[i0 + i] += (g / 20) * Math.sin((Math.PI * i) / 40);
    }
  }
  return ir;
}
/** 距離 r [m] での直接音と反射音の大きさ */
export function levels(r: number): [dry: number, wet: number] {
  /* 遠いほど小さくする。そのままでは聞こえなくなるので、dB で 4 割だけ下げる */
  const g = r > 50 ? (50 / r) ** 0.4 : 1;
  return [g * (1 - 0.45 * Math.min(1, r / 5000)), g * (0.12 + 0.55 * Math.min(1, r / 2500))];
}

export class Sound implements Voicer {
  private readonly host = new WorkletHost({
    url: workletUrl,
    wake: true,
    build: (ac) => this.build(ac),
    resumed: () => this.idle.keep(),
  });
  /** 鳴っているか。止まって 30 秒たったら AudioContext を休ませる */
  busy: () => boolean = () => false;
  private readonly idle = new IdleSuspend({ ac: () => this.host.ac, busy: () => this.busy() });
  private node: AudioWorkletNode | null = null;
  private dry: GainNode | null = null;
  private wet: GainNode | null = null;
  private out: MasterOut | null = null;
  /** ワークレットを読み込む前に受けた設定 */
  private readonly keep: { set?: Msg; rps?: Msg } = {};
  private r = 0;
  constructor(private db: number) {}

  get now(): number {
    return this.host.ac?.currentTime ?? 0;
  }
  get heard(): number {
    const { ac } = this.host;
    return ac ? ac.currentTime - (ac.outputLatency || ac.baseLatency || 0) : 0;
  }
  /** 押した操作の中で呼ぶ */
  ready(): Promise<boolean> {
    return this.host.ready();
  }
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'music-siren', { numberOfInputs: 0, outputChannelCount: [1] }),
      sum = ac.createGain(),
      rev = ac.createConvolver();
    this.dry = ac.createGain();
    this.wet = ac.createGain();
    /* 1 の大きさから動かすと、最初の音の出だしだけ大きくなる */
    [this.dry.gain.value, this.wet.gain.value] = levels(this.r);
    rev.normalize = false;
    rev.buffer = town(ac);
    node.connect(this.dry).connect(sum);
    node.connect(this.wet).connect(rev).connect(sum);
    this.out = new MasterOut(ac, sum, this.db);
    this.node = node;
    for (const m of [this.keep.set, this.keep.rps]) if (m) this.post(m);
    this.far(this.r);
    return true;
  }
  private post(m: Msg): void {
    this.node?.port.postMessage(m);
  }
  set(s: Setup): void {
    this.keep.set = { t: 'set', s };
    this.post(this.keep.set);
  }
  rps(v: number): void {
    if (this.keep.rps?.t === 'rps' && this.keep.rps.v === v) return;
    this.keep.rps = { t: 'rps', v };
    this.post(this.keep.rps);
  }
  /** 音 i のふたを、時刻 at に v まで開ける */
  open(i: number, v: number, at: number): void {
    this.post({ t: 'open', i, v, at });
  }
  hold(i: number, on: boolean): void {
    this.post({ t: 'hold', i, on });
  }
  clear(): void {
    this.post({ t: 'clear' });
  }
  /** 聴く人までの距離 [m]。0 ならすぐ近く */
  far(r: number): void {
    this.r = r;
    const { ac } = this.host;
    if (!ac || !this.dry || !this.wet) return;
    this.post({ t: 'air', p: airPole(r, ac.sampleRate) });
    const [dry, wet] = levels(r);
    this.dry.gain.setTargetAtTime(dry, ac.currentTime, 0.08);
    this.wet.gain.setTargetAtTime(wet, ac.currentTime, 0.08);
  }
  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
  /** 画面を隠したときに止める（スマートフォンとタブレット） */
  rest(): void {
    this.idle.stop();
    void this.host.ac?.suspend().catch(() => undefined);
  }
}
