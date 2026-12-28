/** ノックの音。部品が当たったときの、数 ms で消える高い響きを計算で作る */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { mulberry32 } from '@lib/num/rng';

/** 響きの高さ [Hz]。強く当たるときほど高い */
const TONES = { hard: [2300, 4100, 6900], soft: [1500, 3300, 5600] } as const;
const LEVEL = [0.09, 0.08, 0.05] as const;
/** 音を出せる状態になるのを待って鳴らす、遅れの限り [ms] */
const LATE = 150;
/** 音の長さ [s] */
const LONG = 0.05;

/** 標本化周波数 fs での波形 */
export function clickWave(hard: boolean, fs: number): Float32Array<ArrayBuffer> {
  const n = Math.round(LONG * fs),
    out = new Float32Array(n),
    rnd = mulberry32(hard ? 5 : 9),
    tones = TONES[hard ? 'hard' : 'soft'].map((f, j) => {
      const r = Math.exp(-1 / (fs * (0.0045 - j * 0.001)));
      return { a: 2 * r * Math.cos((2 * Math.PI * f) / fs), b: r * r, y1: 0, y2: 0, k: LEVEL[j] };
    });
  for (let i = 0; i < n; i++) {
    /* 当たった瞬間の短い雑音で、3 つの共振を鳴らす */
    const t = (i / fs) * 48000,
      e = (rnd() * 2 - 1) * Math.exp(-t / 40) + (t < 3 ? 1 : 0);
    let o = 0;
    for (const q of tones) {
      const v = q.a * q.y1 - q.b * q.y2 + e;
      q.y2 = q.y1;
      q.y1 = v;
      o += v * q.k;
    }
    out[i] = o * Math.min(1, ((n - i) / n) * 6);
  }
  return out;
}

export class Click {
  on = true;
  private ac: AudioContext | null = null;
  /** 音を出せる状態になる前に当たった音と、その時刻 [ms] */
  private late: { hard: boolean; at: number } | null = null;
  private readonly bufs = new Map<boolean, AudioBuffer>();
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => false });

  /** 利用者の操作の中で呼ぶ。音を出せる状態にする */
  wake(): void {
    if (!this.on) return;
    if (!this.ac) {
      this.ac = makeContext({ latencyHint: 'interactive' });
      this.ac?.addEventListener('statechange', () => {
        const q = this.late;
        this.late = null;
        if (q && performance.now() - q.at < LATE) this.hit(q.hard);
      });
    }
    if (!this.ac) return;
    void this.ac.resume();
    wakeOnRelease(this.ac);
    this.idle.keep();
  }

  hit(hard: boolean): void {
    const { ac } = this;
    if (!this.on || !ac) return;
    if (ac.state !== 'running') {
      this.late = { hard, at: performance.now() };
      return;
    }
    let buf = this.bufs.get(hard);
    if (!buf) {
      const wave = clickWave(hard, ac.sampleRate);
      buf = ac.createBuffer(1, wave.length, ac.sampleRate);
      buf.copyToChannel(wave, 0);
      this.bufs.set(hard, buf);
    }
    const s = ac.createBufferSource(),
      g = ac.createGain();
    s.buffer = buf;
    g.gain.value = hard ? 0.5 : 0.32;
    s.connect(g).connect(ac.destination);
    s.start();
    this.idle.keep();
  }
}
