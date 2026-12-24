/** 再生の操作と位置。音を出せない間は、同じ動きを画面の側で進める */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { Cut } from './cut';
import { FS, radiusAt, SIDE } from './disc';
import { Groove, type Shape } from './groove';
import { type Msg, PLAY, type Play, type Pos, sway } from './worklet';
import url from './worklet.ts?worker&url';

/** 位置を変えてから、ワークレットの古い通知を無視する時間 [ms] */
const HOLD = 60;
/** 弱めて刻んだぶんを再生の音量で補う上限 [dB] */
const BOOST = 12;

export class Deck {
  readonly groove = new Groove();
  readonly play: Play = { ...PLAY };
  /** 今の速さ（33 1/3 回転で 1） */
  rate = 0;
  private s = 0;
  /** 位置の通知を最後に受け取った時刻と、通知を無視する期間の終わり */
  private stamp = 0;
  private hold = 0;
  private db = -15;
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private readonly host = new WorkletHost({
    url,
    wake: true,
    make: () => makeContext({ sampleRate: FS, latencyHint: 'interactive' }),
    build: (ac) => {
      const node = new AudioWorkletNode(ac, 'record', { numberOfInputs: 0, outputChannelCount: [2] });
      this.out = new MasterOut(ac, node, this.level());
      node.port.onmessage = (e: MessageEvent<Pos>) => {
        if (!this.running || performance.now() < this.hold) return;
        if (this.play.down) this.s = e.data.s;
        this.rate = e.data.rate;
        this.stamp = performance.now();
      };
      this.node = node;
      if (this.groove.cut) this.send(this.groove.cut);
      this.post({ shape: this.groove.s });
      this.post({ seek: this.s });
      this.post({ play: this.play });
      return true;
    },
  });
  private readonly idle = new IdleSuspend({
    ac: () => this.host.ac,
    busy: () => this.play.down || this.play.rate !== 0,
  });

  /** 音の処理が動いているか */
  private get running(): boolean {
    return !!this.node && this.host.ac?.state === 'running';
  }
  private post(m: Msg): void {
    this.node?.port.postMessage(m);
  }
  /** 溝のデータは大きいので、コピーを 1 つ作り、その所有権ごとワークレットへ渡す */
  private send(c: Cut): void {
    const k = { ...c, L: c.L.slice(), R: c.R.slice() };
    this.node?.port.postMessage({ cut: k } satisfies Msg, [k.L.buffer, k.R.buffer]);
  }
  private level(): number {
    const weak = (this.groove.cut?.amp ?? 1) * this.groove.keep;
    return this.db <= -40 ? -120 : this.db + Math.min(BOOST, -20 * Math.log10(weak));
  }

  /** 音を出せるようにする。押した操作の中で呼ぶ。出せなければ false */
  async wake(): Promise<boolean> {
    this.idle.keep();
    if (this.running) return true;
    const ok = await this.host.ready();
    /* 止まっている間に画面の側で進めた位置へ合わせる */
    this.post({ seek: this.s });
    this.stamp = performance.now();
    return ok;
  }
  cut(c: Cut): void {
    this.groove.cut = c;
    this.send(c);
    this.out?.vol(this.level());
  }
  shape(p: Partial<Shape>): void {
    Object.assign(this.groove.s, p);
    this.post({ shape: p });
    if (p.sides) this.out?.vol(this.level());
  }
  set(p: Partial<Play>): void {
    Object.assign(this.play, p);
    this.post({ play: p });
  }
  seek(s: number): void {
    this.s = Math.max(0, s);
    this.stamp = performance.now();
    this.hold = this.stamp + HOLD;
    this.post({ seek: this.s });
  }
  vol(db: number): void {
    this.db = db;
    this.out?.vol(this.level());
  }
  /** 音を出せない間の 1 コマ */
  step(dt: number): void {
    if (this.running) return;
    const p = this.play;
    this.rate += (p.rate - this.rate) * (1 - Math.exp(-dt / p.tau));
    if (Math.abs(p.rate - this.rate) < 1e-4) this.rate = p.rate;
    if (p.down) this.s = Math.min(SIDE, Math.max(0, this.s + this.rate * dt * sway(p, radiusAt(this.s), this.s)));
  }
  /** 今の溝の時刻 [s] */
  now(): number {
    const t = performance.now();
    if (!this.running || !this.play.down || t < this.hold) return this.s;
    return this.s + this.rate * Math.min(0.08, (t - this.stamp) / 1000);
  }
}
