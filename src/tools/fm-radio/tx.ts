/** FM 放送の送信側。左右の音から多重信号（和・19 kHz のパイロット・38 kHz に載せた差）を作り、搬送波の位相にする */
import { Fir, lowpass, TAU } from './dsp';

/** 計算の 1 まとまりのサンプル数（AudioWorklet の 1 回分） */
export const BLOCK = 128;
/** 音の標本化周波数に対する、電波の計算の標本化周波数の倍率（48 kHz なら 480 kHz） */
export const UP = 10;
/** 電波の計算の 1 まとまりのサンプル数 */
export const RF_BLOCK = BLOCK * UP;
/** ステレオの副搬送波のもとになるパイロットの周波数 [Hz] */
export const PILOT_HZ = 19000;
/** 最大周波数偏移 [Hz]。多重信号の 1 はこの偏移に当たる */
export const DEV_STD = 75000;

/** 偏移のうちパイロットと音に使う割合 */
const PILOT_SHARE = 0.09,
  AUDIO_SHARE = 0.91;
/** 補間フィルタの、1 位相あたりの係数の数 */
const TAPS = 8;
/** 位相がこれを超えたら 2π の整数倍を引く [rad]。倍精度の桁落ちを防ぐ */
const WRAP_AT = 1e5;

export interface TxParams {
  /** 最大周波数偏移 [Hz] */
  dev: number;
  stereo: boolean;
  /** 番組の音の倍率 */
  gain: number;
  /** 放送局のリミッタ。高い音を持ち上げたあとの振幅を 1 に抑える */
  limit: boolean;
}

export class Transmitter {
  /** 電波の計算の標本化周波数 [Hz] */
  readonly rate: number;
  /** 多重信号（RF_BLOCK 点） */
  readonly mpx = new Float32Array(RF_BLOCK);
  /** 搬送波の位相 [rad]（RF_BLOCK 点） */
  readonly phase = new Float64Array(RF_BLOCK);
  /** 直前の run で位相から引いた 2π の整数倍。引いた分は、遅れて届く経路の側でも引く */
  wrap = 0;
  /** プリエンファシスの時定数 [s]。0 は掛けない */
  tau = Number.NaN;

  private readonly firL: Fir;
  private readonly firR: Fir;
  private readonly interp: Float32Array;
  private readonly sum = new Float32Array(TAPS);
  private readonly diff = new Float32Array(TAPS);
  private b0 = 1;
  private b1 = 0;
  private prevL = 0;
  private prevR = 0;
  private limiter = 1;
  private pilot = 0;
  private ph = 0;

  constructor(private readonly fs: number) {
    this.rate = fs * UP;
    const band = lowpass(95, 16000 / fs, 60);
    this.firL = new Fir(band);
    this.firR = new Fir(band);
    /* 補間フィルタを位相ごとに並べ替え、0 を挟むサンプルの掛け算を省く */
    const h = lowpass(TAPS * UP, 24000 / this.rate, 60);
    this.interp = new Float32Array(h.length);
    for (let p = 0; p < UP; p++)
      for (let k = 0; k < TAPS; k++) this.interp[p * TAPS + k] = h[(TAPS - 1 - k) * UP + p] * UP;
    this.setPre(50e-6);
  }

  /** プリエンファシスを替える。式は (1 + sτ) を 48 kHz で扱える形にした 1 次の差分 */
  setPre(tau: number): void {
    this.tau = tau;
    if (!tau) {
      this.b0 = 1;
      this.b1 = 0;
      return;
    }
    const a = Math.exp(-1 / (tau * this.fs));
    this.b0 = 1 / (1 - a);
    this.b1 = -a / (1 - a);
  }

  /** 1 まとまり（BLOCK 点）の音を、mpx と phase にする */
  run(left: Float32Array, right: Float32Array, o: TxParams): void {
    const { interp, sum, diff, mpx, phase, b0, b1 } = this,
      kf = (TAU * o.dev) / this.rate,
      wp = (TAU * PILOT_HZ) / this.rate,
      ks = o.stereo ? 1 : 0,
      kp = o.stereo ? PILOT_SHARE : 0,
      km = o.stereo ? AUDIO_SHARE : 1;
    let { ph, pilot } = this;
    for (let i = 0; i < BLOCK; i++) {
      const l0 = left[i] * o.gain,
        r0 = right[i] * o.gain,
        hl = b0 * l0 + b1 * this.prevL,
        hr = b0 * r0 + b1 * this.prevR;
      this.prevL = l0;
      this.prevR = r0;
      if (o.limit) this.limit(Math.max(Math.abs(hl), Math.abs(hr)));
      else this.limiter = 1;
      const l = this.firL.step(hl * this.limiter),
        r = this.firR.step(hr * this.limiter);
      for (let k = 0; k < TAPS - 1; k++) {
        sum[k] = sum[k + 1];
        diff[k] = diff[k + 1];
      }
      sum[TAPS - 1] = 0.5 * (l + r);
      diff[TAPS - 1] = ks * 0.5 * (l - r);
      for (let p = 0, c = 0, j = i * UP; p < UP; p++, j++) {
        let m = 0,
          s = 0;
        for (let k = 0; k < TAPS; k++, c++) {
          m += interp[c] * sum[k];
          s += interp[c] * diff[k];
        }
        pilot += wp;
        if (pilot > TAU) pilot -= TAU;
        const x = km * (m + s * Math.sin(2 * pilot)) + kp * Math.sin(pilot);
        mpx[j] = x;
        ph += kf * x;
        phase[j] = ph;
      }
    }
    this.wrap = 0;
    if (Math.abs(ph) > WRAP_AT) {
      this.wrap = Math.trunc(ph / TAU) * TAU;
      ph -= this.wrap;
    }
    this.ph = ph;
    this.pilot = pilot;
  }

  /** リミッタの利得を進める。下げるのは即座、戻すのはゆっくり */
  private limit(peak: number): void {
    const want = peak > 1 ? 1 / peak : 1;
    this.limiter = want < this.limiter ? want : this.limiter + (1 - this.limiter) * 0.0002;
    if (this.limiter * peak > 1) this.limiter = 1 / peak;
  }
}
