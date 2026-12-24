/** ドライブの音の合成: ヘッドが 1 トラック動くごとの打撃と、円板の回る音。測った音ではなく、耳で合わせた近似 */
import { makeContext } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import { random } from '@lib/num/rng';

/** 出力の音量 [dB]。既定の例を実際の速さで鳴らして −26 LUFS に合わせた値 */
const LEVEL = -12;
/** 円板の回る音の大きさ */
const HUM = 0.09;

/** 1 トラック動くときの打撃 */
function knock(ac: AudioContext): AudioBuffer {
  const n = Math.round(ac.sampleRate * 0.05),
    b = ac.createBuffer(1, n, ac.sampleRate),
    d = b.getChannelData(0);
  for (let i = 0; i < n; i++) {
    const t = i / ac.sampleRate,
      tone = (hz: number, decay: number): number => Math.sin(2 * Math.PI * hz * t) * Math.exp(-t * decay);
    d[i] =
      tone(165, 95) * 0.7 +
      tone(690, 170) * 0.35 +
      tone(2100, 420) * 0.22 +
      (random() * 2 - 1) * Math.exp(-t * 900) * 0.3;
  }
  return b;
}
/** 円板の回る音の元。1 周ごとに強さが揺れる雑音 */
function rustle(ac: AudioContext): AudioBuffer {
  const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate),
    d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++)
    d[i] = (random() * 2 - 1) * (0.7 + 0.3 * Math.sin((2 * Math.PI * 5 * i) / ac.sampleRate));
  return b;
}

interface Rig {
  ac: AudioContext;
  bus: GainNode;
  hum: GainNode;
  knock: AudioBuffer;
}
export class DriveSound {
  private rig: Rig | null = null;
  private on = false;
  /** 鳴らす・止めるを押した回数。準備を待つ間に押し直されたら、前の分を捨てる */
  private turn = 0;
  private spinning = false;
  private readonly idle = new IdleSuspend({ ac: () => this.rig?.ac ?? null, busy: () => this.spinning });

  get enabled(): boolean {
    return this.on;
  }
  /** 押した操作の中で呼ぶ。鳴らせなければ false。待つ間に止められたら、鳴らさずに true */
  async enable(): Promise<boolean> {
    const turn = ++this.turn;
    try {
      this.rig ??= this.build();
      await this.rig?.ac.resume();
    } catch {
      return turn !== this.turn;
    }
    if (turn !== this.turn) return true;
    if (this.rig?.ac.state !== 'running') return false;
    this.on = true;
    this.idle.keep();
    return true;
  }
  disable(): void {
    this.turn++;
    this.on = false;
    this.spin(false);
    this.idle.stop();
    void this.rig?.ac.suspend();
  }
  private build(): Rig | null {
    const ac = makeContext();
    if (!ac) return null;
    const bus = ac.createGain(),
      hum = ac.createGain(),
      noise = ac.createBufferSource(),
      tone = ac.createBiquadFilter();
    new MasterOut(ac, bus, LEVEL);
    hum.gain.value = 0;
    noise.buffer = rustle(ac);
    noise.loop = true;
    tone.type = 'bandpass';
    tone.frequency.value = 420;
    tone.Q.value = 0.6;
    noise.connect(tone).connect(hum).connect(bus);
    noise.start();
    return { ac, bus, hum, knock: knock(ac) };
  }
  /** 円板の回る音を鳴らす・止める。毎フレーム呼んでもよい */
  spin(on: boolean): void {
    const next = on && this.on,
      { rig } = this;
    if (next === this.spinning || !rig) return;
    this.spinning = next;
    if (this.spinning) this.wake(rig);
    rig.hum.gain.setTargetAtTime(this.spinning ? HUM : 0, rig.ac.currentTime, 0.12);
  }
  /** s 秒後に打撃を 1 回鳴らす */
  step(s: number, gain: number): void {
    const { rig } = this;
    if (!this.on || !rig) return;
    this.wake(rig);
    const src = rig.ac.createBufferSource(),
      v = rig.ac.createGain();
    src.buffer = rig.knock;
    src.playbackRate.value = 0.96 + random() * 0.08;
    v.gain.value = gain;
    src.connect(v).connect(rig.bus);
    src.start(rig.ac.currentTime + Math.max(0, s));
  }
  private wake({ ac }: Rig): void {
    this.idle.keep();
    if (ac.state !== 'running') void ac.resume().catch(() => undefined);
  }
}
