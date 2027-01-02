/** 音量の回路例の試聴。可変抵抗器で分けた割合で、短い曲の大きさを変える */
import { makeContext } from '@lib/audio/context';
import { loop } from '@lib/audio/demo-loop';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';

/** 鳴らし始め・止め・つまみの動きの速さ [s] と、音量 [dB]。つまみが 100 % のときに −26 LUFS になる */
const FADE = 0.02,
  VOLUME = -14;

export class Sound {
  on = false;
  /** ブラウザや OS が音を止めた */
  onLost: (() => void) | null = null;
  private ac: AudioContext | null = null;
  /** 可変抵抗器で分けた割合 */
  private pot: GainNode | null = null;
  private buf: AudioBuffer | null = null;
  /** 鳴らしている曲と、再生と停止で変える音量 */
  private src: AudioBufferSourceNode | null = null;
  private gate: GainNode | null = null;
  /** 鳴らし始めてから、音の装置が動いたか */
  private began = false;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.on });

  private open(): AudioContext | null {
    if (this.ac) return this.ac;
    let ac: AudioContext | null = null;
    try {
      ac = makeContext();
    } catch {
      /* 数の上限などで作れない */
    }
    if (!ac) return null;
    this.pot = ac.createGain();
    new MasterOut(ac, this.pot, VOLUME);
    const d = loop(ac.sampleRate);
    this.buf = ac.createBuffer(1, d.length, ac.sampleRate);
    this.buf.copyToChannel(d, 0);
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.on && this.began) this.onLost?.();
    });
    this.ac = ac;
    return ac;
  }
  /** 鳴らす。v はつまみの位置（0〜1）。押した操作の中で呼ぶ。鳴らせなければ false */
  start(v: number): boolean {
    const ac = this.open();
    if (!ac || !this.pot) return false;
    this.on = true;
    this.began = ac.state === 'running';
    void ac.resume().then(
      () => {
        this.began = true;
      },
      () => undefined,
    );
    wakeOnRelease(ac);
    this.pot.gain.cancelScheduledValues(ac.currentTime);
    this.pot.gain.setValueAtTime(v, ac.currentTime);
    /* 止めた曲の終わりと重なっても、互いの音量を変えないように、曲ごとに音量を分ける */
    this.gate = ac.createGain();
    this.gate.gain.value = 0;
    this.gate.gain.setTargetAtTime(1, ac.currentTime, FADE);
    this.src = ac.createBufferSource();
    this.src.buffer = this.buf;
    this.src.loop = true;
    this.src.connect(this.gate).connect(this.pot);
    this.src.start();
    this.idle.keep();
    return true;
  }
  /** つまみの位置を変える */
  level(v: number): void {
    if (this.ac) this.pot?.gain.setTargetAtTime(v, this.ac.currentTime, FADE);
  }
  stop(): void {
    const { ac, src, gate } = this;
    if (!this.on || !ac || !src || !gate) return;
    this.on = false;
    gate.gain.setTargetAtTime(0, ac.currentTime, FADE);
    src.onended = () => gate.disconnect();
    src.stop(ac.currentTime + FADE * 10);
    this.src = this.gate = null;
    this.idle.keep();
  }
  /** 画面が隠れたスマートフォンで、音の装置も止める */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend();
  }
}
