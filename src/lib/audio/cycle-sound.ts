/** 回路の計算で求めた 1 周期の電圧の波を、決まった高さで繰り返す音。トランジスタと FET のページの「音声信号の増幅」が使う */
import { makeContext } from './context';
import { wakeOnRelease } from './gesture';
import { IdleSuspend } from './idle-suspend';
import { MasterOut } from './master-out';

/** 鳴らし始め・止め・波の切り替えにかける時間 [s] */
const FADE = 0.03,
  /** 電圧 1 V の振幅。バッファには −1〜1 で入れる */
  UNIT = 1 / 4,
  /** 1 周期のサンプルの数と、バッファに並べる周期の数 */
  LAP = 100,
  LAPS = 20;

/** 1 周期の電圧 v [V] を、LAP 個のサンプルにする。終わりは始めにつながる */
export function samples(v: readonly number[]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(LAP),
    mean = v.reduce((a, b) => a + b, 0) / v.length;
  for (let i = 0; i < LAP; i++) {
    const p = (i * v.length) / LAP,
      k = Math.floor(p),
      a = v[k],
      b = v[(k + 1) % v.length];
    out[i] = (a + (b - a) * (p - k) - mean) * UNIT;
  }
  return out;
}

export interface CycleSoundOptions {
  /** 音の高さ [Hz] */
  hz: number;
  /** 音量 [dB] */
  volume: number;
}
export class CycleSound {
  on = false;
  /** ブラウザや OS が音を止めた */
  onLost: (() => void) | null = null;
  /** 音の装置を動かせなかった */
  onFail: (() => void) | null = null;
  private ac: AudioContext | null = null;
  private out: GainNode | null = null;
  private now: { src: AudioBufferSourceNode; g: GainNode } | null = null;
  /** 鳴らし始めてから、音の装置が動いたか */
  private began = false;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.on });

  constructor(private readonly opts: CycleSoundOptions) {}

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
    new MasterOut(ac, this.out, this.opts.volume);
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.on && this.began) this.onLost?.();
    });
    this.ac = ac;
    return ac;
  }
  /** 1 周期の電圧 v [V] を鳴らす。押した操作の中で呼ぶ。鳴らせなければ false */
  start(v: readonly number[]): boolean {
    const ac = this.open();
    if (!ac) return false;
    this.on = true;
    this.began = ac.state === 'running';
    void ac.resume().then(
      () => {
        this.began = true;
      },
      () => {
        if (this.on) this.onFail?.();
      },
    );
    wakeOnRelease(ac);
    this.set(v);
    this.idle.keep();
    return true;
  }
  /** 鳴っている波を v [V] に替える。前の波と重ねて入れ替える */
  set(v: readonly number[]): void {
    const { ac, out } = this;
    if (!ac || !out || !this.on) return;
    const buf = ac.createBuffer(1, LAP * LAPS, ac.sampleRate),
      lap = samples(v),
      src = ac.createBufferSource(),
      g = ac.createGain(),
      t = ac.currentTime;
    for (let k = 0; k < LAPS; k++) buf.copyToChannel(lap, 0, k * LAP);
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = (this.opts.hz * LAP) / ac.sampleRate;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + FADE);
    src.connect(g).connect(out);
    src.start();
    this.drop();
    this.now = { src, g };
  }
  /** 今の波を絞ってから外す */
  private drop(): void {
    const { ac, now } = this;
    if (!ac || !now) return;
    const t = ac.currentTime,
      { src, g } = now;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + FADE);
    src.stop(t + FADE + 0.02);
    src.onended = () => g.disconnect();
    this.now = null;
  }
  stop(): void {
    if (!this.on) return;
    this.on = false;
    this.drop();
    this.idle.keep();
  }
  /** 画面が隠れたスマートフォンで、音の装置も止める */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend();
  }
}
