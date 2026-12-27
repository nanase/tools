/** 自動車の点火の雑音。短いパルスを、決めた回数だけばらばらの時刻に足す */
import { xorshift32 } from '@lib/num/rng';
import { GAUSS, GAUSS_MASK } from './dsp';

/** パルス 1 つの長さ [サンプル] と、弱まる速さ */
const LENGTH = 8,
  DECAY = Float64Array.from({ length: LENGTH }, (_, k) => Math.exp(-k / 3));
/**
 * パルスの振幅。200 kHz の帯域の雑音（人工雑音と受信機の雑音）の振幅を 1 とし、800 に、正規乱数の大きさ × 2700 を足す。
 * 雑音を基準にするので、電波が強いほど目立たなくなる
 */
const BASE = 800,
  SPREAD = 2700;

export class Sparks {
  private readonly uni = xorshift32(2463534242);

  /**
   * 1 まとまりの電波 I・Q に足し、足したら true を返す。1 まとまりに 1 つまで。
   * rate は 1 秒の回数、dt はまとまりの長さ [s]、floor は 200 kHz の帯域の雑音の振幅
   */
  add(I: Float32Array, Q: Float32Array, rate: number, dt: number, floor: number): boolean {
    const { uni } = this,
      gauss = () => GAUSS[Math.floor(uni() * (GAUSS_MASK + 1))];
    if (uni() >= rate * dt) return false;
    const at = Math.floor(uni() * (I.length - LENGTH)),
      amp = floor * (BASE + SPREAD * Math.abs(gauss()));
    for (let k = 0; k < LENGTH; k++) {
      I[at + k] += amp * gauss() * DECAY[k];
      Q[at + k] += amp * gauss() * DECAY[k];
    }
    return true;
  }
}
