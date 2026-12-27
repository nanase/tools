/**
 * AM 放送の送信機。番組（左右）をモノラルにし、放送局の音の処理（ゆっくりした自動音量・山のリミッタ）をかけ、
 * 帯域を制限し、AM の包絡線（1 + m·x、負は 0）を音の UP 倍の標本化周波数で作る。DOM に依存しない
 */
import { lowpass, TAU } from '@lib/radio/dsp';

/** 計算の 1 まとまりのサンプル数（AudioWorklet の 1 回分） */
export const BLOCK = 128;
/** 音の標本化周波数に対する、電波の計算の標本化周波数の倍率（48 kHz なら 96 kHz） */
export const UP = 2;
/** 電波の計算の 1 まとまりのサンプル数 */
export const RF_BLOCK = BLOCK * UP;

/** 音の上限の範囲 [Hz] */
const BW_MIN = 3000,
  BW_MAX = 10000;
/** 帯域制限の FIR の係数の数 */
const BAND_TAPS = 127;
/** ×2 の補間の、1 位相あたりの係数の数 */
const INTERP_TAPS = 12;

/** 送信の条件（Link の条件の一部） */
export interface TxDrive {
  /** 番組の音の倍率 */
  gain: number;
  /** 変調度 */
  m: number;
  /** 放送局の山のリミッタ */
  limit: boolean;
  /** 放送局の自動音量。false で止める（省くと掛ける） */
  comp?: boolean;
  /** 自動音量の目標の実効値（省くと 0.3） */
  compTarget?: number;
  /** リミッタの手前で押し込む量 [dB]（省くと 0） */
  drive?: number;
}

export class Transmitter {
  /** 電波の計算の標本化周波数 [Hz] */
  readonly rate: number;
  /** 包絡線（RF_BLOCK 点）。1 + m·x で、負の側は 0 で止まる */
  readonly env = new Float32Array(RF_BLOCK);
  /** 帯域を制限した後の音（BLOCK 点） */
  readonly aud = new Float32Array(BLOCK);
  /** 放送局の処理の後・帯域を制限する前の番組（BLOCK 点）。原音との聴き比べに使う */
  readonly pre = new Float32Array(BLOCK);
  /** 直前の run で、搬送波が途切れた（包絡線が 0 になった）サンプルの数 */
  clip = 0;
  /** 直前の run の、負の側・正の側の変調の山（m·x） */
  modNeg = 0;
  modPos = 0;
  /** 今の音の上限 [Hz] */
  bw = 0;

  private band = new Float32Array(BAND_TAPS);
  private readonly hist = new Float32Array(2 * BAND_TAPS);
  private histAt = 0;
  /** 補間の係数（位相ごとに INTERP_TAPS 個を並べ、新しいサンプルの側から掛ける順） */
  private readonly interp: Float32Array;
  private readonly interpHist = new Float32Array(INTERP_TAPS);
  /* 30 Hz の高域通過の前の入力と出力 */
  private hpX = 0;
  private hpY = 0;
  private readonly hpA: number;
  private limiter = 1;
  /** 自動音量の、実効値の 2 乗のならし */
  private power = 0.09;
  /** 自動音量の利得 */
  private compGain = 1;
  /** 実効値のならしの係数（0.3 s） */
  private readonly kPower: number;
  /** 利得を動かす係数（1.5 s） */
  private readonly kGain: number;

  constructor(private readonly fs: number) {
    this.rate = fs * UP;
    this.setBw(7500);
    /* ×2 の補間。原型は 24 タップ、24 kHz で −6 dB。音は 10.5 kHz 以下なので、48 kHz の像は 60 dB 以上落ちる */
    const proto = lowpass(INTERP_TAPS * UP, 0.25, 60);
    this.interp = new Float32Array(proto.length);
    for (let p = 0; p < UP; p++)
      for (let k = 0; k < INTERP_TAPS; k++)
        this.interp[p * INTERP_TAPS + k] = proto[(INTERP_TAPS - 1 - k) * UP + p] * UP;
    this.hpA = Math.exp((-TAU * 30) / fs);
    this.kPower = 1 - Math.exp(-1 / (0.3 * fs));
    this.kGain = 1 - Math.exp(-1 / (1.5 * fs));
  }

  /**
   * 音の上限 [Hz]（3000〜10000）を決める。FIR は 127 タップ・阻止域 60 dB で、遷移の幅が約 1.4 kHz あるので、
   * 遮断（−6 dB）を上限より 500 Hz 上に置く。上限で約 −0.5 dB、上限 + 1.2 kHz で −60 dB
   */
  setBw(bw: number): void {
    const v = Math.min(BW_MAX, Math.max(BW_MIN, bw));
    if (v === this.bw) return;
    this.bw = v;
    this.band = lowpass(BAND_TAPS, (v + 500) / this.fs, 60);
  }

  /** BLOCK 点の番組 L・R から、env・aud・pre を作る */
  run(L: Float32Array, R: Float32Array, o: TxDrive): void {
    const gain = o.gain,
      m = o.m,
      target = o.compTarget ?? 0.3,
      push = 10 ** ((o.drive || 0) / 20),
      N = BAND_TAPS,
      z = this.hist,
      h = this.band,
      T = INTERP_TAPS,
      hu = this.interp,
      zu = this.interpHist,
      env = this.env,
      aud = this.aud,
      pre = this.pre,
      a = this.hpA,
      kr = this.kPower,
      kg = this.kGain,
      comp = o.comp !== false;
    let zp = this.histAt,
      hx = this.hpX,
      hy = this.hpY,
      lim = this.limiter,
      r2 = this.power,
      cg = this.compGain,
      clip = 0,
      mneg = 0,
      mpos = 0;
    for (let i = 0; i < BLOCK; i++) {
      let x = 0.5 * (L[i] + R[i]) * gain;
      /* 30 Hz の 1 次の高域通過（直流が変調度を偏らせないように） */
      hy = a * (hy + x - hx);
      hx = x;
      x = hy;
      /* 放送局の自動音量: 実効値（0.3 s でならす）を compTarget（既定 0.3）に近づける。利得は ±12 dB まで、1.5 s でゆっくり動かす。
         無音に近い間（実効値 0.01 未満）は利得を保つ。中波の局は音を強く圧縮して平均の変調度を上げる（その簡略な形） */
      if (comp) {
        r2 += (x * x - r2) * kr;
        const r = Math.sqrt(r2);
        if (r > 0.01) {
          const want = Math.min(4, Math.max(0.25, target / r));
          cg += (want - cg) * kg;
        }
        x *= cg;
      }
      /* リミッタの手前で押し込む量（drive [dB]）。リミッタがあると山は 1 のままで平均の変調度が上がり、limit: false なら山も上がる */
      x *= push;
      /* 放送局のリミッタ: 山を 1 に抑え、ゆっくり戻す（戻りの時定数は約 100 ms） */
      const pk = Math.abs(x);
      if (o.limit) {
        const want = pk > 1 ? 1 / pk : 1;
        lim = want < lim ? want : lim + (1 - lim) * 0.0002;
        if (lim * pk > 1) lim = 1 / pk;
      } else lim = 1;
      pre[i] = x * lim;
      z[zp] = z[zp + N] = x * lim;
      zp++;
      if (zp === N) zp = 0;
      let s = 0;
      for (let k = 0; k < N; k++) s += h[k] * z[zp + k];
      aud[i] = s;
      for (let k = 0; k < T - 1; k++) zu[k] = zu[k + 1];
      zu[T - 1] = s;
      for (let p = 0, c = 0, j = i * UP; p < UP; p++, j++) {
        let y = 0;
        for (let k = 0; k < T; k++, c++) y += hu[c] * zu[k];
        /* 変調度 1 を超えると、負の側で搬送波が途切れる（陽極変調の送信機は 0 で止まる） */
        const my = m * y;
        if (my > mpos) mpos = my;
        else if (-my > mneg) mneg = -my;
        let e = 1 + my;
        if (e < 0) {
          e = 0;
          clip++;
        }
        env[j] = e;
      }
    }
    this.histAt = zp;
    this.hpX = hx;
    this.hpY = hy;
    this.limiter = lim;
    this.power = r2;
    this.compGain = cg;
    this.clip = clip;
    this.modNeg = mneg;
    this.modPos = mpos;
  }
}
