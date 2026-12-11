import { describe, expect, it } from 'vitest';
import { energy, type Filtered, grayTarget, makeFilt, resp } from '../../src/lib/dsp/noise-color';
import { Xorshift128 as Rng } from '../../src/lib/num/rng';
import { dbPower, FS } from '../helpers/audio';

const OCT = 10 * Math.log10(2);
/** dB の最大と最小の差の半分（log 周波数で 20 Hz〜20 kHz） */
function ripple(fn: (f: number) => number, slope: number, f0 = 20, f1 = 20000): number {
  let mx = -1e9,
    mn = 1e9;
  for (let i = 0; i <= 2000; i++) {
    const f = f0 * (f1 / f0) ** (i / 2000),
      y = fn(f) - slope * Math.log2(f);
    mx = Math.max(mx, y);
    mn = Math.min(mn, y);
  }
  return (mx - mn) / 2;
}

describe('色のフィルタ', () => {
  it('Kellett のピンクは 20 Hz〜20 kHz で 1/f から ±0.05 dB 以内（48 kHz）', () => {
    expect(ripple((f) => dbPower(resp('pink', f, FS)), -OCT)).toBeLessThan(0.05);
  });
  it('ブラウン・ブルー・バイオレットは 20 Hz〜20 kHz で理想の傾きから ±0.2 dB 以内', () => {
    expect(ripple((f) => dbPower(resp('brown', f, FS)), -2 * OCT)).toBeLessThan(0.2);
    expect(ripple((f) => dbPower(resp('blue', f, FS)), OCT)).toBeLessThan(0.2);
    expect(ripple((f) => dbPower(resp('violet', f, FS)), 2 * OCT)).toBeLessThan(0.2);
  });
  it('グレーは 20 Hz〜20 kHz で、A 特性の逆数 × 20 Hz の 4 次の高域通過から ±0.05 dB 以内（48 kHz・44.1 kHz）', () => {
    for (const fs of [48000, 44100])
      expect(ripple((f) => dbPower(resp('gray', f, fs)) - 20 * Math.log10(grayTarget(f)), 0, 20, 20000)).toBeLessThan(
        0.05,
      );
  });
  it('グレーの目標は 1 kHz に対して 20 Hz で +47 dB、10 kHz で +2.5 dB', () => {
    const r = (f: number) => 20 * Math.log10(grayTarget(f) / grayTarget(1000));
    expect(r(20)).toBeCloseTo(47.4, 1);
    expect(r(10000)).toBeCloseTo(2.5, 1);
  });
  it('インパルス応答のエネルギーは、白色雑音を通した出力の分散', () => {
    for (const k of ['pink', 'brown', 'blue', 'violet', 'gray'] as Filtered[]) {
      const f = makeFilt(k, FS),
        r = new Rng(5),
        n = 1 << 18;
      let s2 = 0;
      for (let i = 0; i < 40000; i++) f.step(r.gauss());
      for (let i = 0; i < n; i++) s2 += f.step(r.gauss()) ** 2;
      expect(dbPower(s2 / n / energy(k, FS)), k).toBeCloseTo(0, 0);
    }
  });
});
