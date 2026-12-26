import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';

/** 汽笛。船が長いほど低く、長く鳴らす。音の元は数枚の振動板（のこぎり波）で、低域通過・息の雑音・岸からのこだまを足す */
export interface Horn {
  f: number;
  ratio: readonly number[];
  dur: number;
  db: number;
  cut: number;
}
/** 長さ 13 m で 587 Hz、49 m で 262 Hz、140 m で 138 Hz。船の長さごとに決められた汽笛の範囲に入る */
export function hornOf(len: number, pass = false): Horn {
  const f = 587 * (13 / len) ** 0.61,
    big = len > 30,
    mid = len > 18;
  return {
    f,
    ratio: big ? [1, 1.26, 1.5] : mid ? [1, 1.26] : [1, 1.004],
    dur: (0.55 + (Math.min(len, 58) - 13) * 0.046) * (pass ? 0.62 : 1),
    db: big ? 0 : mid ? -3 : -4.5,
    cut: big ? 1100 : mid ? 1500 : 2300,
  };
}
/** 鳴らし方を ac に組む。dest は音量の段。far は遠くで鳴る度合い（小さく、こもる）。終わる時刻を返す */
export function blow(ac: BaseAudioContext, dest: AudioNode, h: Horn, t: number, far = 0): number {
  const amp = ac.createGain(),
    lp = ac.createBiquadFilter(),
    g = 10 ** (h.db / 20) * (1 - 0.35 * far),
    up = 0.18 + h.dur * 0.05,
    off = t + h.dur,
    dn = 0.16 + h.dur * 0.1;
  lp.type = 'lowpass';
  lp.frequency.value = h.cut * (1 - 0.35 * far);
  lp.Q.value = 0.6;
  amp.gain.setValueCurveAtTime(
    Float32Array.from({ length: 33 }, (_, i) => g * (0.5 - 0.5 * Math.cos((i / 32) * Math.PI))),
    t,
    up,
  );
  amp.gain.setTargetAtTime(0, off, dn / 2.5);
  const end = off + dn * 2.4;
  for (const [i, r] of h.ratio.entries())
    for (const det of [-3, 4]) {
      const o = ac.createOscillator(),
        a = ac.createGain(),
        f = h.f * r;
      o.type = 'sawtooth';
      o.detune.value = det + i;
      o.frequency.setValueAtTime(f * 0.955, t);
      o.frequency.setTargetAtTime(f, t, 0.045);
      o.frequency.setTargetAtTime(f * 0.97, off, dn / 2);
      a.gain.value = 0.5 / h.ratio.length;
      o.connect(a).connect(lp);
      o.start(t);
      o.stop(end);
    }
  const n = ac.createBufferSource(),
    len = Math.ceil(ac.sampleRate * (end - t)),
    nb = ac.createBuffer(1, len, ac.sampleRate),
    x = nb.getChannelData(0);
  let s = 1;
  for (let i = 0; i < len; i++) {
    s = (s * 16807) % 2147483647;
    x[i] = s / 1073741823.5 - 1;
  }
  n.buffer = nb;
  const bp = ac.createBiquadFilter(),
    ng = ac.createGain();
  bp.type = 'bandpass';
  bp.frequency.value = h.f * 3.2;
  bp.Q.value = 0.8;
  ng.gain.value = 0.05;
  n.connect(bp).connect(ng).connect(lp);
  n.start(t);
  lp.connect(amp).connect(dest);
  /* 岸と橋からのこだま */
  let last = 0;
  for (const [dl, v, c] of [
    [0.21, 0.2, 900],
    [0.52, 0.13, 700],
    [0.95, 0.07, 520],
  ] as const) {
    const d = ac.createDelay(1.5),
      q = ac.createBiquadFilter(),
      k = ac.createGain();
    d.delayTime.value = dl;
    q.type = 'lowpass';
    q.frequency.value = c;
    k.gain.value = v * (1 + far * 0.5);
    amp.connect(d).connect(q).connect(k).connect(dest);
    last = dl;
  }
  return end + last;
}
/** 音量 */
export const LEVEL = 0.3;
export class Horns {
  on = true;
  private ac: AudioContext | null = null;
  private bus: GainNode | null = null;
  /** 鳴り終わったら AudioContext を休ませる */
  private readonly rest = new IdleSuspend({ ac: () => this.ac, busy: () => false });
  /** 船の長さ len の汽笛を鳴らす。pass なら、橋を通るときの近い音 */
  play(len: number, pass: boolean): void {
    if (!this.on) return;
    this.ac ??= makeContext();
    const ac = this.ac;
    if (!ac) return;
    void ac.resume().catch(() => undefined);
    wakeOnRelease(ac);
    this.rest.keep();
    this.hush();
    const g = ac.createGain(),
      lim = ac.createDynamicsCompressor();
    lim.threshold.value = -3;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    g.gain.value = LEVEL;
    g.connect(lim).connect(ac.destination);
    this.bus = g;
    blow(ac, g, hornOf(len, pass), ac.currentTime + 0.03, pass ? 0 : 1);
  }
  /** 鳴っている音を絞って止める */
  hush(): void {
    const g = this.bus,
      ac = this.ac;
    this.bus = null;
    if (g && ac) {
      g.gain.setTargetAtTime(0, ac.currentTime, 0.05);
      setTimeout(() => g.disconnect(), 400);
    }
  }
}
