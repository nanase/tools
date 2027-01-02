/** 電子部品のページの試聴。短い曲（demo-loop.ts）を繰り返し、回路のフィルタに通すか、そのまま鳴らす */
import { makeContext } from './context';
import { loop } from './demo-loop';
import { wakeOnRelease } from './gesture';
import { IdleSuspend } from './idle-suspend';
import { MasterOut } from './master-out';

/** 標本化周波数 [Hz] から、IIR フィルタの [分子, 分母] の係数を求める関数 */
export type Iir = (fs: number) => readonly [Iterable<number>, Iterable<number>];

/** 鳴らし始め・止め・フィルタの切り替えの速さ [s] */
const FADE = 0.015;

/** 鳴らしている 1 本の道 */
interface Path {
  filter: AudioNode | null;
  g: GainNode;
}

export class FilteredLoop {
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

  /** volume は音量 [dB] */
  constructor(private readonly volume: number) {}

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
    new MasterOut(ac, this.out, this.volume);
    const d = loop(ac.sampleRate);
    this.buf = ac.createBuffer(1, d.length, ac.sampleRate);
    this.buf.copyToChannel(d, 0);
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.on && this.began) this.onLost?.();
    });
    this.ac = ac;
    return ac;
  }
  /** 鳴らす。iir が null なら、フィルタに通さない。押した操作の中で呼ぶ。鳴らせなければ false */
  start(iir: Iir | null): boolean {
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
    this.route(iir);
    this.src.start();
    this.idle.keep();
    return true;
  }
  /** フィルタを替える。鳴っている途中でも雑音が出ないように、前の道と重ねて入れ替える */
  route(iir: Iir | null): void {
    const { ac, src, out, path: old } = this;
    if (!ac || !src || !out) return;
    const g = ac.createGain(),
      filter = iir ? ac.createIIRFilter(...iir(ac.sampleRate)) : null;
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
