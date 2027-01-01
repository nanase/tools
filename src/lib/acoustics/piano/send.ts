/**
 * 部屋の響きへ送る音（DOM に依存しない）。聴く位置の音は向きによる偏りが大きいので、そのまま響かせず、
 * 全方向へ出る音の平均に合わせる最小位相のフィルタを左右の和に掛ける。
 * フィルタは LOW_TOP より上でほぼ一定なので、一定の分（hi）と、標本化周波数を下げて掛ける低い側の分に分ける。
 * 全体の遅れは SendFilter.lag サンプルで、残響の初めの遅れから引いておく
 */
import { fft, ifft, plan } from '@lib/dsp/fft';
import { lowpass, minimumPhase } from './board';
import type { BoardData } from './board-data';

/** 1 回に処理するサンプルの数 */
const BLOCK = 128;
/** 低い側の標本化周波数を下げる割合と、間引き・補間のフィルタの長さの半分 */
const DEC = 8,
  HALF = 48;
/** フィルタの値が変わる上限 [Hz]、低い側の標本化周波数で 0 へ下ろし終える所（ナイキスト周波数に対する比） */
const LOW_TOP = 1700,
  END = 0.97;
/** 応答の長さ [s] と、終わりを 0 へ下ろす長さ [s] */
const LEN_S = 0.3,
  FADE_S = 0.08;

/** 計算用の Worker で作り、音を出すスレッドへ渡す値 */
export interface SendSpec {
  hi: number;
  /** 低い側の応答（標本化周波数 fs / DEC） */
  h: Float64Array;
}

export function sendSpec({ f, db }: BoardData['send'], fs: number): SendSpec {
  const N = 32768,
    p = plan(N),
    n = f.length,
    /* 目盛りは対数で等間隔 */
    lo = Math.log2(f[0]),
    step = (Math.log2(f[n - 1]) - lo) / (n - 1),
    at = (x: number): number => {
      const u = Math.min(n - 1.001, Math.max(0, (Math.log2(Math.max(1, x)) - lo) / step)),
        i = Math.floor(u);
      return db[i] + (db[i + 1] - db[i]) * (u - i);
    },
    hi = 10 ** (db[n - 1] / 20),
    top = (END * fs) / DEC / 2;
  minimumPhase(p, (i) => at((i * fs) / N));
  const q = plan(N / DEC);
  for (let i = 0; i <= q.N / 2; i++) {
    const x = (i * fs) / N,
      g = x < LOW_TOP ? 1 : x < top ? Math.cos(((Math.PI / 2) * (x - LOW_TOP)) / (top - LOW_TOP)) ** 2 : 0,
      a = g * (p.re[i] - hi),
      b = i ? g * p.im[i] : 0;
    q.re[i] = a;
    q.im[i] = b;
    if (!i || i === q.N / 2) continue;
    q.re[q.N - i] = a;
    q.im[q.N - i] = -b;
  }
  ifft(q);
  const r = fs / DEC,
    len = Math.ceil((LEN_S * r) / (BLOCK / DEC)) * (BLOCK / DEC),
    fade = FADE_S * r;
  return { hi, h: q.re.slice(0, len).map((x, i) => x * Math.min(1, (len - i) / fade)) };
}

/** 長さ n の FFT を使う分割の畳み込みで、BLOCK サンプルずつ掛ける */
export class SendFilter {
  /** 遅れ（サンプル） */
  static readonly lag = 2 * HALF - DEC + 1;
  private readonly n = (2 * BLOCK) / DEC;
  private readonly lp = lowpass(HALF, 0.5 / DEC, 6);
  /** 応答と、これまでの入力の、区切りごとのスペクトル */
  private readonly hr: Float64Array[] = [];
  private readonly hi: Float64Array[] = [];
  private readonly xr: Float64Array[];
  private readonly xi: Float64Array[];
  private at = 0;
  /** これまでの入力（間引きのフィルタと、遅らせる分）と、低い側の入力・結果 */
  private readonly x = new Float64Array(2 * HALF + BLOCK);
  private readonly lo: Float64Array;
  private readonly out: Float64Array;
  constructor(private readonly s: SendSpec) {
    const { n } = this,
      p = plan(n),
      b = n / 2;
    for (let o = 0; o < s.h.length; o += b) {
      p.re.fill(0);
      p.im.fill(0);
      p.re.set(s.h.subarray(o, o + b));
      fft(p);
      this.hr.push(p.re.slice(0, b + 1));
      this.hi.push(p.im.slice(0, b + 1));
    }
    this.xr = this.hr.map(() => new Float64Array(b + 1));
    this.xi = this.hr.map(() => new Float64Array(b + 1));
    this.lo = new Float64Array(n);
    this.out = new Float64Array((2 * HALF) / DEC + b);
  }

  /** これまでの入力を消す */
  reset(): void {
    for (const a of [this.x, this.lo, this.out, ...this.xr, ...this.xi]) a.fill(0);
  }

  /** 左右の和の半分 m（BLOCK 点）を、フィルタを掛けた値で上書きする */
  run(m: Float64Array): void {
    const { n, lp, x, lo, out, hr, hi, xr, xi } = this,
      b = n / 2,
      p = plan(n),
      parts = hr.length,
      end = x.length - BLOCK;
    x.copyWithin(0, BLOCK);
    x.set(m, end);
    /* 間引く */
    lo.copyWithin(0, b);
    for (let j = 0; j < b; j++) {
      const o = end + DEC * j + DEC - 1 - 2 * HALF;
      let s = 0;
      for (let i = 0; i <= 2 * HALF; i++) s += lp[i] * x[o + i];
      lo[b + j] = s;
    }
    p.im.fill(0);
    p.re.set(lo);
    fft(p);
    this.at = (this.at || parts) - 1;
    xr[this.at].set(p.re.subarray(0, b + 1));
    xi[this.at].set(p.im.subarray(0, b + 1));
    const { re, im } = p;
    re.fill(0);
    im.fill(0);
    for (let q = 0; q < parts; q++) {
      const k = (this.at + q) % parts,
        a = xr[k],
        c = xi[k],
        r = hr[q],
        s = hi[q];
      for (let i = 0; i <= b; i++) {
        re[i] += a[i] * r[i] - c[i] * s[i];
        im[i] += a[i] * s[i] + c[i] * r[i];
      }
    }
    for (let i = 1; i < b; i++) {
      re[n - i] = re[i];
      im[n - i] = -im[i];
    }
    ifft(p);
    out.copyWithin(0, b);
    out.set(re.subarray(b, n), out.length - b);
    /* 補間して、遅らせた一定の分と足す */
    const taps = (2 * HALF) / DEC,
      d = end - SendFilter.lag;
    for (let t = 0; t < BLOCK; t++) {
      const j = Math.floor(t / DEC),
        q = t - j * DEC;
      let s = 0;
      for (let k = 0; k <= taps; k++) {
        const i = q + DEC * k;
        if (i <= 2 * HALF) s += lp[i] * (out[taps + j - k] ?? 0);
      }
      m[t] = this.s.hi * x[d + t] + DEC * s;
    }
  }
}
