/** レコードの再生（AudioWorklet）。溝の形を針でたどり、針の動く速さを音にする */
import { type Cut, VREF } from './cut';
import { FS, radiusAt, SIDE, TIP_AT, TURN } from './disc';
import { Groove, type Shape, type Wall } from './groove';
import { type Biquad, riaa } from './riaa';

export interface Play {
  /** 目標の速さ（33 1/3 回転で 1）と、そこへ近づく時定数 [s] */
  rate: number;
  tau: number;
  /** 針が溝に下りているか */
  down: boolean;
  /** 溝の表面のざらつきの音の大きさ */
  noise: number;
  /** 中心のずれ [mm] と、反りで溝の速さが揺れる割合 */
  ecc: number;
  warp: number;
}
export const PLAY: Play = { rate: 0, tau: 0.45, down: false, noise: 1, ecc: 0, warp: 0 };

/** 中心のずれと反りで、溝の速さが 1 回転の間に変わる倍率。r は半径 [mm] */
export const sway = (p: Pick<Play, 'ecc' | 'warp'>, r: number, s: number): number => {
  const a = (2 * Math.PI * s) / TURN - TIP_AT;
  return 1 + (p.ecc / r) * Math.cos(a) + p.warp * Math.sin(a);
};

export type Msg = { cut: Cut } | { shape: Partial<Shape> } | { play: Partial<Play> } | { seek: number };
/** 画面へ知らせる、溝の位置・速さ */
export interface Pos {
  s: number;
  rate: number;
}
/** 画面へ状態を送る間隔 [サンプル] */
const REPORT = 512;

/** 針の動きから音を作る。ワークレットの外（検査）でも動く */
export class Pickup {
  readonly groove = new Groove();
  readonly play: Play = { ...PLAY };
  s = 0;
  rate = 0;
  /** 針が下りてから音を出し始めるまでの包絡（0〜1）と、下りたときの物音 */
  private env = 0;
  private thump = 0;
  private readonly last = [0, 0];
  private readonly z = new Float64Array(8);
  private readonly q: Biquad;

  constructor(private readonly fs = FS) {
    this.q = riaa(true, fs);
  }

  take(m: Msg): void {
    if ('cut' in m) {
      this.groove.cut = m.cut;
      this.env = 0;
    } else if ('shape' in m) Object.assign(this.groove.s, m.shape);
    else if ('play' in m) {
      if (m.play.down && !this.play.down) this.thump = 1;
      Object.assign(this.play, m.play);
    } else {
      this.s = m.seek;
      this.env = 0;
    }
  }

  run(out: readonly [Float32Array, Float32Array]): void {
    const { play: p, groove: g, z, fs } = this,
      k = 1 - Math.exp(-1 / (p.tau * fs));
    for (let i = 0; i < out[0].length; i++) {
      this.rate += (p.rate - this.rate) * k;
      if (Math.abs(this.rate - p.rate) < 1e-5) this.rate = p.rate;
      if (!p.down || !g.cut) {
        this.env = 0;
        z.fill(0);
        out[0][i] = out[1][i] = 0;
        continue;
      }
      this.s = Math.min(SIDE, Math.max(0, this.s + (this.rate * sway(p, radiusAt(this.s), this.s)) / fs));
      const fresh = this.env === 0;
      this.env = Math.min(1, this.env + 1 / (0.012 * fs));
      this.thump *= 0.9985;
      for (const c of [0, 1] as const) out[c][i] = this.env * this.wall(c, fresh);
    }
  }

  /** 1 つの壁の、いまのサンプルの音 */
  private wall(c: Wall, fresh: boolean): number {
    const { z, q, last } = this,
      h = this.groove.trace(c, this.s) * (c ? -1 : 1),
      o = c * 4;
    let v = fresh ? 0 : ((h - last[c]) * this.fs) / VREF;
    last[c] = h;
    v = Math.max(-6, Math.min(6, v));
    v += (Math.random() - 0.5) * 0.02 * this.play.noise * Math.min(1, Math.abs(this.rate) * 1.2);
    if (this.thump > 0.01) v += (Math.random() - 0.5) * 0.5 * this.thump;
    const y = q[0] * v + q[1] * z[o] + q[2] * z[o + 1] - q[3] * z[o + 2] - q[4] * z[o + 3];
    z[o + 1] = z[o];
    z[o] = v;
    z[o + 3] = z[o + 2];
    z[o + 2] = y;
    return y;
  }
}

if (typeof registerProcessor === 'function')
  registerProcessor(
    'record',
    class extends AudioWorkletProcessor {
      private readonly pickup = new Pickup(sampleRate);
      private n = 0;
      constructor() {
        super();
        this.port.onmessage = (e: MessageEvent<Msg>) => this.pickup.take(e.data);
      }
      process(_in: Float32Array[][], out: Float32Array[][]): boolean {
        const [l, r] = out[0];
        if (!r) return true;
        this.pickup.run([l, r]);
        this.n += l.length;
        if (this.n >= REPORT) {
          this.n = 0;
          this.port.postMessage({ s: this.pickup.s, rate: this.pickup.rate } satisfies Pos);
        }
        return true;
      }
    },
  );
