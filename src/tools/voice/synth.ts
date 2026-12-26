/**
 * 声の合成（DOM に依存しない。worklet.ts と試験が使う）。声帯が 1 回開くごとに、息の流れの微分へ、そのときの声道の
 * 応答を掛けて足す。声道の形が変わっても、鳴り始めた分は元の形のまま消えるので、つなぎ目に雑音が出ない
 */
import { gaussOneMinus, random } from '@lib/num/rng';
import { Conv, head, RESP, type Spec } from './conv';
import { BREATH, flutter, JITTER, pulse, SHIMMER } from './glottis';

const RING = 8192;
const HOP = 512;
/** 母音「あ」（成人男性）での響きの強さ。声の大きさをそろえる基準 */
const EVEN = 0.0064;

export class Voice {
  /** 出す・止める */
  on = false;
  whisper = false;
  f0 = 120;
  rd = 1;
  private readonly ring = new Float64Array(RING);
  private n = 0;
  private next = 0;
  private gain = 0;
  private gw = 0;
  private f = 0;
  private slow = 0;
  private toNoise = 0;
  /** 声帯の音に掛ける応答と、息の雑音に掛ける応答 */
  private hv: Spec | null = null;
  private hn: Spec | null = null;
  private readonly cv: Conv;
  constructor(
    private readonly fs: number,
    private readonly rnd: () => number = random,
  ) {
    this.cv = new Conv(fs);
  }

  /** 声道の応答（直流から fs/RESP おきの複素数。実部と虚部を交互に並べる） */
  set(h: Float32Array): void {
    /* 人は母音が替わっても声の大きさをおおよそそろえる。計算のままの差を半分（dB で）に縮める */
    let e = 0;
    for (let k = Math.ceil((200 * RESP) / this.fs); k < h.length / 2; k++) {
      const x = (k * this.fs) / RESP;
      e += (h[2 * k] ** 2 + h[2 * k + 1] ** 2) * (head(x) / x) ** 2;
    }
    const even = (EVEN / (e + 1e-12)) ** 0.25;
    this.hv = this.cv.spread(h, 0.75, (x) => even * head(x));
    /* 声帯の音には周波数を掛けた形で効くので、雑音では割る。大きさは 1 kHz でそろえる */
    this.hn = this.cv.spread(h, 0.75, (x) => (even * 1000) / Math.max(150, x));
  }
  private open(): void {
    const { fs, rnd } = this;
    /* ゆっくりした揺れと、1 回ごとのわずかな違い */
    this.slow += (rnd() * 2 - 1) * 0.0012 - this.slow * 0.03;
    this.f += (this.f0 - this.f) * 0.25;
    const f = this.f * (1 + 0.5 * this.slow + flutter(this.n / fs) + JITTER * gaussOneMinus(rnd)),
      T = fs / f,
      off = this.next - this.n;
    if (this.gain > 1e-4 && this.hv) {
      const rd = Math.min(2.6, this.rd + 0.7 * (1 - Math.min(1, this.gain))),
        p = pulse(rd),
        nz = BREATH * (0.35 + rd * rd * 0.65);
      for (let i = 0; i < Math.min(RESP, T + 1); i++) {
        const x = (i - off) / T;
        this.cv.x[i] = x < 0 || x >= 1 ? 0 : p.d(x) + nz * (0.25 + 0.75 * p.u(x)) * gaussOneMinus(rnd);
      }
      /* 高い声は開閉の回数が多いぶん大きくなるので、そろえる */
      this.cv.lay(
        this.hv,
        this.gain * Math.sqrt(125 / Math.max(60, f)) * (1 + SHIMMER * gaussOneMinus(rnd)),
        this.ring,
        this.n % RING,
      );
    }
    this.next += T;
  }
  private breath(): void {
    this.toNoise = HOP;
    const g = this.gw;
    if (g < 1e-4 || !this.hn) return;
    for (let i = 0; i < 2 * HOP; i++)
      this.cv.x[i] = (this.rnd() + this.rnd() - 1) * (0.5 - 0.5 * Math.cos((Math.PI * i) / HOP));
    this.cv.lay(this.hn, g, this.ring, this.n % RING);
  }
  get silent(): boolean {
    return !this.on && this.gain < 1e-4 && this.gw < 1e-4;
  }
  step(): number {
    const { fs } = this,
      to = this.on && !this.whisper ? 1 : 0,
      tw = this.on && this.whisper ? 1.1 : 0;
    if (!this.on && this.silent) this.f = 0;
    if (this.on && this.f === 0) {
      this.f = this.f0 * 0.93;
      this.next = this.n;
    }
    this.gain += (to - this.gain) / (fs * (to ? 0.045 : 0.07));
    this.gw += (tw - this.gw) / (fs * (tw ? 0.04 : 0.05));
    if (this.f && this.n >= Math.floor(this.next)) this.open();
    if (--this.toNoise <= 0) this.breath();
    const i = this.n % RING,
      y = this.ring[i];
    this.ring[i] = 0;
    this.n++;
    return y;
  }
}
