/** 高音用スピーカの試聴。短い曲を、コンデンサとスピーカのフィルタに通すか、そのまま鳴らす */
import { makeContext } from '@lib/audio/context';
import { loop } from '@lib/audio/demo-loop';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import { highpass } from './highpass';

/** 鳴らし始め・止め・フィルタの切り替えの速さ [s] と、音量 [dB]。コンデンサありの音が −26 LUFS になる */
const FADE = 0.015,
  VOLUME = -3;

/** 鳴らしている 1 本の道 */
interface Path {
  filter: AudioNode | null;
  g: GainNode;
}

export class Sound {
  on = false;
  /** ブラウザや OS が音を止めた */
  onLost: (() => void) | null = null;
  private ac: AudioContext | null = null;
  private out: GainNode | null = null;
  private buf: AudioBuffer | null = null;
  private src: AudioBufferSourceNode | null = null;
  private path: Path | null = null;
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
    this.out = ac.createGain();
    new MasterOut(ac, this.out, VOLUME);
    const d = loop(ac.sampleRate);
    this.buf = ac.createBuffer(1, d.length, ac.sampleRate);
    this.buf.copyToChannel(d, 0);
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.on && this.began) this.onLost?.();
    });
    this.ac = ac;
    return ac;
  }
  /** 鳴らす。c は静電容量 [F]、has はコンデンサがあるか。押した操作の中で呼ぶ。鳴らせなければ false */
  start(c: number, has: boolean): boolean {
    const ac = this.open();
    if (!ac || !this.out) return false;
    this.on = true;
    this.began = ac.state === 'running';
    void ac.resume().then(
      () => {
        this.began = true;
      },
      () => undefined,
    );
    wakeOnRelease(ac);
    this.src = ac.createBufferSource();
    this.src.buffer = this.buf;
    this.src.loop = true;
    this.path = null;
    this.route(c, has);
    this.src.start();
    this.idle.keep();
    return true;
  }
  /** 通り道を替える。鳴っている途中でも雑音が出ないように、前の道と重ねて入れ替える */
  route(c: number, has: boolean): void {
    const { ac, src, out, path: old } = this;
    if (!ac || !src || !out) return;
    const g = ac.createGain(),
      filter = has ? ac.createIIRFilter(...highpass(c, ac.sampleRate)) : null;
    g.gain.value = 0;
    g.gain.setTargetAtTime(1, ac.currentTime, FADE);
    (filter ? src.connect(filter) : src).connect(g).connect(out);
    this.path = { filter, g };
    if (old) this.fade(ac, src, old);
  }
  /** 道 p を絞ってから外す */
  private fade(ac: AudioContext, src: AudioNode, { filter, g }: Path): void {
    g.gain.setTargetAtTime(0, ac.currentTime, FADE);
    setTimeout(() => {
      src.disconnect(filter ?? g);
      filter?.disconnect();
      g.disconnect();
    }, FADE * 12000);
  }
  stop(): void {
    const { ac, src, path } = this;
    if (!this.on || !ac || !src) return;
    this.on = false;
    if (path) this.fade(ac, src, path);
    src.stop(ac.currentTime + FADE * 10);
    this.src = this.path = null;
    this.idle.keep();
  }
  /** 画面が隠れたスマートフォンで、音の装置も止める */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend();
  }
}
