/**
 * 2 台の音を、映像の時刻に合わせて少しずつ作って流す。左（上）の車は左寄り、右（下）の車は右寄りに鳴らす。
 * 時刻の移動・一時停止・条件の変更では、鳴っている流れを短く絞って捨て、新しい流れを始める
 */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { MasterOut } from '@lib/audio/master-out';
import { FRAME, type Run } from './drive';
import { type Bank, bank, NODES, render } from './engine-bank';
import { type Now, Voice } from './voice';

/** 先に作っておく長さ・1 回に作る長さ・走りの値を読む間隔 [s] */
const AHEAD = 0.32,
  CHUNK = 0.08,
  STEP = 0.01;
/** 流れの終わりを消す長さ [s] と、止めてから AudioContext を休ませるまで [ms] */
const FADE = 0.012,
  REST = 500;
/** 左右への寄せ方。1 で完全に分かれる */
const PAN = 0.6;
/** 音量 [dB] に足す分と、リミッタの後で下げる分 */
const GAIN = 10,
  TRIM = -1.7;

interface Rig {
  ac: AudioContext;
  out: MasterOut;
  split: ChannelSplitterNode;
  /** 車ごとの消音 */
  gate: readonly GainNode[];
}
/** 続けて鳴らしている音 */
interface Flow {
  /** 捨てるときだけ絞る */
  off: GainNode;
  /** 作り終えた所で消えるようにしておく */
  tail: GainNode;
  voices: readonly Voice[];
  /** 始めた時刻（音の時計）と、そのときの映像の時刻 [s] */
  at: number;
  t: number;
  rate: number;
  /** 作り終えた所（音の時計）[s] */
  end: number;
  done: boolean;
}

/** エンジンの音の表を裏で作る。Worker を使えなければ、間を空けながらここで作る */
async function load(fs: number): Promise<Bank> {
  try {
    const w = new Worker(new URL('./bank-worker.ts', import.meta.url), { type: 'module' });
    return await new Promise<Bank>((ok, ng) => {
      w.onmessage = ({ data }: MessageEvent<Pick<Bank, 'on' | 'off'>>) => {
        w.terminate();
        ok(bank(fs, data.on, data.off));
      };
      w.onerror = () => {
        w.terminate();
        ng(new Error('worker'));
      };
      w.postMessage(fs);
    });
  } catch {
    const make = async (power: boolean): Promise<Float32Array[]> => {
      const tables: Float32Array[] = [];
      for (const rpm of NODES) {
        tables.push(render(rpm, power, fs));
        await new Promise((f) => setTimeout(f));
      }
      return tables;
    };
    return bank(fs, await make(true), await make(false));
  }
}

/** 走りの時刻 t の値 */
function nowOf(r: Run, t: number): Now {
  const q = Math.max(0, Math.min(r.shots.length - 1.001, (t + r.lead) / FRAME)),
    i = Math.floor(q),
    a = r.shots[i],
    b = r.shots[i + 1],
    mid = (k: keyof Now): number => a[k] + (b[k] - a[k]) * (q - i);
  return { v: mid('v'), ay: mid('ay'), brake: mid('brake') };
}
/** 音にする走り */
export interface Track {
  runs: readonly Run[];
  mu: number;
  wet: boolean;
  /** 走りの終わりの時刻 [s] */
  t1: number;
}
/** 車ごとの音を、映像の時刻 t から len サンプルずつ作って y へ書く。走りの終わりでは小さくして消す */
export function compose(
  voices: readonly Voice[],
  y: readonly Float32Array[],
  k: Track,
  t: number,
  rate: number,
  fs: number,
): void {
  const m = Math.round(STEP * fs),
    len = y[0].length;
  voices.forEach((voice, i) => {
    const run = k.runs[i],
      out = y[i];
    for (let j = 0; j < len; j += m) {
      const a = t + (j / fs) * rate;
      voice.run(out, j, m, nowOf(run, a), nowOf(run, a + (m / fs) * rate), k.mu, k.wet);
    }
    for (let j = 0; j < len; j++) {
      const left = (k.t1 - t) / rate - j / fs;
      if (left < 0.3) out[j] *= Math.max(0, left / 0.3) ** 2;
    }
  });
}

export class Sound {
  on = false;
  /** 車ごとの消音 */
  readonly mute = [false, false];
  /** 鳴らせるようになったときに呼ぶ */
  onReady: () => void = () => {};
  private rig: Rig | null = null;
  private bank: Bank | null = null;
  private asked = false;
  private flow: Flow | null = null;
  private track: Track = { runs: [], mu: 1, wet: false, t1: 0 };
  /** AudioContext を動かしているか */
  private awake = false;
  private nap: ReturnType<typeof setTimeout> | undefined;
  /** 外から止められている間に tick を呼ばれた回数 */
  private wait = 0;

  /** db は音量 [dB] */
  constructor(private db: number) {}

  get ready(): boolean {
    return !!this.bank;
  }

  /** 音を入り・切りする。ボタンを押した操作の中で呼ぶ */
  set(on: boolean): void {
    this.on = on;
    if (!on) {
      this.stop();
      return;
    }
    this.rig ??= this.build();
    if (!this.rig) return;
    const { ac } = this.rig;
    this.wake(ac);
    wakeOnRelease(ac);
    if (this.asked) return;
    this.asked = true;
    void load(ac.sampleRate).then((b) => {
      this.bank = b;
      this.onReady();
    });
  }
  vol(db: number): void {
    this.db = db;
    this.rig?.out.vol(db + GAIN);
  }
  /** 走りが変わった */
  load(track: Track): void {
    this.track = track;
    this.cut();
  }
  /** i 台目の消音を入れ替える */
  toggle(i: number): void {
    this.mute[i] = !this.mute[i];
    const { rig } = this;
    rig?.gate[i].gain.setTargetAtTime(this.mute[i] ? 0 : 1, rig.ac.currentTime, 0.015);
  }

  /**
   * 1 コマごとに呼ぶ。t は映像の時刻、live は映像が進んでいるか。
   * 音の時刻が映像より何秒進んでいるかを返すので、映像の側を合わせる
   */
  tick(t: number, rate: number, live: boolean): number {
    const { rig, bank: tables, track } = this;
    if (!rig || !tables || !this.on || !live) {
      this.stop();
      return 0;
    }
    const { ac } = rig;
    if (!this.awake) this.wake(ac);
    if (ac.state !== 'running') {
      /* 着信などで外から止められたら、ときどき再開を試みる */
      if (++this.wait % 60 === 0) void ac.resume().catch(() => undefined);
      return 0;
    }
    const n = ac.currentTime,
      { flow } = this;
    if (flow) {
      const p = Math.min(track.t1, flow.t + Math.max(0, n - flow.at) * flow.rate),
        lost = Math.abs(p - t) > Math.max(0.06, 0.2 * rate),
        dry = !flow.done && n > flow.end;
      if (flow.rate === rate && !lost && !dry) {
        this.fill(rig, flow);
        return n > flow.at && !flow.done ? p - t : 0;
      }
      this.cut();
    }
    if (t < track.t1 - 0.05) this.begin(rig, tables, t, rate);
    return 0;
  }

  private begin(rig: Rig, tables: Bank, t: number, rate: number): void {
    const { ac } = rig,
      n = ac.currentTime,
      at = n + 0.03,
      [fade, off, tail] = [ac.createGain(), ac.createGain(), ac.createGain()];
    fade.gain.setValueAtTime(0, n);
    fade.gain.setValueAtTime(0, at);
    fade.gain.linearRampToValueAtTime(1, at + 0.12);
    tail.connect(fade).connect(off).connect(rig.split);
    this.flow = {
      off,
      tail,
      voices: [0, 1].map((i) => new Voice(tables, i)),
      at,
      t: t + 0.03 * rate,
      rate,
      end: at,
      done: false,
    };
    this.fill(rig, this.flow);
  }
  /** AHEAD 秒先まで作って予約する */
  private fill({ ac }: Rig, f: Flow): void {
    const n = ac.currentTime,
      fs = ac.sampleRate,
      len = Math.round(STEP * fs) * Math.round(CHUNK / STEP),
      was = f.end;
    while (!f.done && f.end - n < AHEAD) {
      const b = ac.createBuffer(2, len, fs),
        t = f.t + (f.end - f.at) * f.rate,
        s = ac.createBufferSource();
      compose(f.voices, [b.getChannelData(0), b.getChannelData(1)], this.track, t, f.rate, fs);
      s.buffer = b;
      s.connect(f.tail);
      s.start(f.end);
      s.onended = () => s.disconnect();
      f.end += len / fs;
      f.done = t + (len / fs) * f.rate >= this.track.t1;
    }
    if (f.end === was) return;
    /* 続きを作れなかったときも、雑音を出さずに消える */
    const g = f.tail.gain;
    g.cancelScheduledValues(n);
    g.setValueAtTime(1, n);
    g.setValueAtTime(1, f.end - FADE);
    g.linearRampToValueAtTime(0, f.end);
  }
  private cut(): void {
    const { flow, rig } = this;
    if (!flow || !rig) return;
    this.flow = null;
    flow.off.gain.setTargetAtTime(0, rig.ac.currentTime, 0.012);
    setTimeout(() => flow.off.disconnect(), 200);
  }
  private wake(ac: AudioContext): void {
    clearTimeout(this.nap);
    this.awake = true;
    void ac.resume().catch(() => undefined);
  }
  private stop(): void {
    this.cut();
    if (!this.awake) return;
    this.awake = false;
    clearTimeout(this.nap);
    this.nap = setTimeout(() => void this.rig?.ac.suspend().catch(() => undefined), REST);
  }
  private build(): Rig | null {
    const ac = makeContext();
    if (!ac) return null;
    const split = ac.createChannelSplitter(2),
      sum = ac.createGain(),
      gate = this.mute.map((mute, i) => {
        const g = ac.createGain(),
          pan = ac.createStereoPanner();
        g.gain.value = mute ? 0 : 1;
        pan.pan.value = i ? PAN : -PAN;
        split.connect(g, i);
        g.connect(pan).connect(sum);
        return g;
      });
    return { ac, out: new MasterOut(ac, sum, this.db + GAIN, TRIM), split, gate };
  }
}
