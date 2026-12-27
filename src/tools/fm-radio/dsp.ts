/** 送受信の計算で使う部品（低域通過フィルタ・19 kHz のくぼみ・正規乱数の表）。DOM に依存しない */
import { TAU } from '@lib/radio/dsp';

/* AM ラジオと同じ部品は src/lib/radio/dsp.ts に置き、ここから出し直す（FM のほかのファイルはここから読む） */
export { GAUSS, GAUSS_MASK, lowpass, TAU } from '@lib/radio/dsp';

/** 1 サンプルずつ入れる FIR。履歴を 2 つ並べて持ち、折り返しの判定を内側のループから外す */
export class Fir {
  private readonly z: Float32Array;
  private at = 0;

  constructor(private readonly h: Float32Array) {
    this.z = new Float32Array(2 * h.length);
  }

  step(x: number): number {
    const { h, z } = this,
      n = h.length;
    let p = this.at,
      sum = 0;
    z[p] = x;
    z[p + n] = x;
    p++;
    for (let i = 0; i < n; i++) sum += h[i] * z[p + i];
    this.at = p === n ? 0 : p;
    return sum;
  }
}

/** 19 kHz のくぼみ。音に漏れたパイロットを消す（直流の利得は 1） */
export class PilotNotch {
  private readonly g: number;
  private readonly b1: number;
  private readonly a1: number;
  private readonly a2: number;
  private x1 = 0;
  private x2 = 0;
  private y1 = 0;
  private y2 = 0;

  constructor(fs: number) {
    const w = (TAU * 19000) / fs,
      r = 0.9;
    this.g = (1 - 2 * r * Math.cos(w) + r * r) / (2 - 2 * Math.cos(w));
    this.b1 = -2 * Math.cos(w);
    this.a1 = 2 * r * Math.cos(w);
    this.a2 = r * r;
  }

  step(x: number): number {
    const y = this.g * (x + this.b1 * this.x1 + this.x2) + this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}
