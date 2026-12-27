/** 声道の応答を音に掛けて足す（DOM に依存しない）。続けて鳴る声（synth.ts）と、文の声（speaker.ts）が使う */
import { fft, ifft, plan } from '@lib/dsp/fft';

/** 応答の長さ（2 のべき）と、掛けるときの長さ */
export const RESP = 2048;
export const NF = 4096;
/** 応答の NF 点の周波数の値（実部と虚部） */
export type Spec = readonly [Float64Array, Float64Array];

export class Conv {
  private readonly pl = plan(NF);
  /** 応答を掛ける前の音を入れる所。lay のあとは 0 に戻る */
  readonly x: Float64Array = this.pl.re;
  constructor(private readonly fs: number) {}
  /**
   * fs/RESP おきの応答 h（実部と虚部を交互に並べる）を、時間の側で窓を掛けてから NF 点に広げる。
   * 計算した範囲の上の端は、割合 keep から上をなめらかに消す。g は周波数 [Hz] ごとの倍率
   */
  spread(h: Float32Array, keep: number, g: (f: number) => number): Spec {
    const q = plan(RESP),
      { re, im } = q,
      K = h.length / 2;
    re.fill(0);
    im.fill(0);
    for (let k = 1; k < K; k++) {
      const e = k / K,
        w = (e > keep ? 0.5 + 0.5 * Math.cos((Math.PI * (e - keep)) / (1 - keep)) : 1) * g((k * this.fs) / RESP);
      re[k] = w * h[2 * k];
      im[k] = w * h[2 * k + 1];
      re[RESP - k] = re[k];
      im[RESP - k] = -im[k];
    }
    ifft(q);
    const { pl } = this,
      cut = RESP * 0.8;
    pl.re.fill(0);
    pl.im.fill(0);
    for (let i = 0; i < RESP; i++)
      pl.re[i] = re[i] * (i < cut ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (i - cut)) / (RESP - cut)));
    fft(pl);
    const o: Spec = [pl.re.slice(), pl.im.slice()];
    pl.re.fill(0);
    pl.im.fill(0);
    return o;
  }
  /** x の音へ応答を掛け、out の at から足す。端まで来たら先頭へ戻る */
  lay([hr, hi]: Spec, gain: number, out: Float32Array | Float64Array, at: number): void {
    const { pl } = this,
      { re, im } = pl,
      n = out.length;
    fft(pl);
    for (let k = 0; k < NF; k++) {
      const a = re[k] * hr[k] - im[k] * hi[k];
      im[k] = re[k] * hi[k] + im[k] * hr[k];
      re[k] = a;
    }
    ifft(pl);
    for (let i = 0; i < NF; i++) out[(at + i) % n] += gain * re[i];
    re.fill(0);
    im.fill(0);
  }
}
/** 頭があるぶん、高い音ほど前へ強く出る（最大で約 2 倍） */
export const head = (f: number): number => 1 + (f * f) / (f * f + 7e5);
