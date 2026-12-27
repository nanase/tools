/**
 * lib/dsp/fft.ts の出力が、まとめる前の実装とビット単位で同じことを固定する。
 * 参照の実装は、各ページにあったコピーをそのまま残したもの。0 の符号の違いも Object.is で見つける
 */

import { describe, expect, it } from 'vitest';
import { fft, fftArrays, ifft, plan } from '../../src/lib/dsp/fft';
import { mulberry32 } from '../../src/lib/num/rng';

type Pair = [Float64Array, Float64Array];

/** 双2次フィルタにあった実装（Project Nayuki の Free FFT の transformRadix2 が元） */
function nayuki(re: Float64Array, im: Float64Array): void {
  const n = re.length,
    h = n >> 1;
  let lv = 0;
  while (1 << lv < n) lv++;
  const ct = new Float64Array(h),
    st = new Float64Array(h);
  for (let i = 0; i < h; i++) {
    ct[i] = Math.cos((2 * Math.PI * i) / n);
    st[i] = Math.sin((2 * Math.PI * i) / n);
  }
  for (let i = 0; i < n; i++) {
    let j = 0,
      v = i;
    for (let b = 0; b < lv; b++) {
      j = (j << 1) | (v & 1);
      v >>>= 1;
    }
    if (j > i) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const hs = size / 2,
      ts = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = i, k = 0; j < i + hs; j++, k += ts) {
        const l = j + hs;
        const tr = re[l] * ct[k] + im[l] * st[k],
          ti = -re[l] * st[k] + im[l] * ct[k];
        re[l] = re[j] - tr;
        im[l] = im[j] - ti;
        re[j] += tr;
        im[j] += ti;
      }
    }
  }
}

/** 画像の畳み込みと変速機の音にあった実装（回転因子を表にせず、角度から毎回求める。1/n は掛けない） */
function perAngle(re: Float64Array, im: Float64Array, inv: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let L = 2; L <= n; L <<= 1) {
    const a = ((inv ? 2 : -2) * Math.PI) / L;
    for (let s = 0; s < n; s += L)
      for (let k = 0; k < L / 2; k++) {
        const c = Math.cos(a * k),
          d = Math.sin(a * k),
          p = s + k,
          q = p + L / 2,
          tr = re[q] * c - im[q] * d,
          ti = re[q] * d + im[q] * c;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
      }
  }
}

/** ピアノの響板の最小位相 FIR にあった実装（inv なら逆変換で 1/n を掛ける） */
function pianoFft(re: Float64Array, im: Float64Array, inv: boolean): void {
  const n = re.length,
    cs = new Float64Array(n / 2),
    sn = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) {
    cs[k] = Math.cos((2 * Math.PI * k) / n);
    sn[k] = (inv ? 1 : -1) * Math.sin((2 * Math.PI * k) / n);
  }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1,
      step = n / len;
    for (let i = 0; i < n; i += len)
      for (let k = 0; k < h; k++) {
        const wr = cs[k * step],
          wi = sn[k * step],
          p = i + k,
          q = p + h,
          tr = re[q] * wr - im[q] * wi,
          ti = re[q] * wi + im[q] * wr;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
      }
  }
  if (inv)
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
}

/** 乱数の複素数列のほか、0 の符号が結果に出やすい列 */
const INPUTS: readonly (readonly [string, (n: number) => Pair])[] = [
  [
    '乱数',
    (n) => {
      const u = mulberry32(n);
      return [Float64Array.from({ length: n }, () => 2 * u() - 1), Float64Array.from({ length: n }, () => 2 * u() - 1)];
    },
  ],
  [
    '実数の乱数',
    (n) => {
      const u = mulberry32(n + 1);
      return [Float64Array.from({ length: n }, () => 2 * u() - 1), new Float64Array(n)];
    },
  ],
  ['インパルス', (n) => [Float64Array.from({ length: n }, (_, i) => (i === 0 ? 1 : 0)), new Float64Array(n)]],
  ['定数', (n) => [new Float64Array(n).fill(1), new Float64Array(n)]],
  ['すべて -0', (n) => [new Float64Array(n).fill(-0), new Float64Array(n).fill(-0)]],
];

/** 2 の累乗の長さ 2 〜 2^18 */
const LENGTHS = Array.from({ length: 18 }, (_, i) => 2 << i);

/** Object.is で食い違う最初の位置（なければ -1） */
const diffAt = (a: Float64Array, b: Float64Array): number =>
  a.length !== b.length ? 0 : a.findIndex((v, i) => !Object.is(v, b[i]));

type Transform = (re: Float64Array, im: Float64Array) => void;

/** 0 の符号は短い列で現れるので、乱数以外の入力はこの長さまで比べる（試験の時間を抑える） */
const SHORT = 1 << 10;

/** すべての長さで 2 つの変換を比べ、食い違った場面を返す */
function mismatches(actual: Transform, expected: Transform): string[] {
  const out: string[] = [];
  for (const n of LENGTHS)
    for (const [name, make] of n > SHORT ? INPUTS.slice(0, 1) : INPUTS) {
      const [ar, ai] = make(n),
        [er, ei] = make(n);
      actual(ar, ai);
      expected(er, ei);
      if (diffAt(ar, er) >= 0 || diffAt(ai, ei) >= 0) out.push(`N = ${n} ${name}`);
    }
  return out;
}

/** plan の作業用の配列を使う変換を、引数の配列に対する形にする */
const withPlan =
  (f: typeof fft): Transform =>
  (re, im) => {
    const p = plan(re.length);
    p.re.set(re);
    p.im.set(im);
    f(p);
    re.set(p.re);
    im.set(p.im);
  };

describe('まとめる前の実装とのビット一致', () => {
  it('fftArrays は双2次フィルタにあった実装と同じ', () => {
    expect(mismatches(fftArrays, nayuki)).toEqual([]);
  });

  it('fft は fftArrays と同じ', () => {
    expect(mismatches(withPlan(fft), fftArrays)).toEqual([]);
  });

  it('順変換と逆変換は、角度から回転因子を求めていた実装と同じ', () => {
    for (const inv of [false, true])
      expect(
        mismatches(
          (re, im) => fftArrays(re, im, inv),
          (re, im) => perAngle(re, im, inv),
        ),
      ).toEqual([]);
  });

  it('逆変換に 1/n を掛けると、ピアノにあった実装と同じ', () => {
    const scaled: Transform = (re, im) => {
      const n = re.length;
      fftArrays(re, im, true);
      for (let i = 0; i < n; i++) {
        re[i] /= n;
        im[i] /= n;
      }
    };
    expect(mismatches(scaled, (re, im) => pianoFft(re, im, true))).toEqual([]);
    expect(mismatches(fftArrays, (re, im) => pianoFft(re, im, false))).toEqual([]);
  });

  it('ifft は、共役をとって順変換していた実装と同じ', () => {
    const conj: Transform = (re, im) => {
      const n = re.length;
      for (let k = 0; k < n; k++) im[k] = -im[k];
      fftArrays(re, im);
      for (let k = 0; k < n; k++) {
        re[k] /= n;
        im[k] = -im[k] / n;
      }
    };
    expect(mismatches(withPlan(ifft), conj)).toEqual([]);
  });
});

describe('fftArrays の長さ', () => {
  it('2 の累乗でないか、実部と虚部で違えば RangeError', () => {
    for (const [a, b] of [
      [0, 0],
      [3, 3],
      [12, 12],
      [8, 4],
    ])
      expect(() => fftArrays(new Float64Array(a), new Float64Array(b))).toThrow(RangeError);
  });

  it('長さ 1 は値を変えない', () => {
    const re = Float64Array.of(3),
      im = Float64Array.of(-2);
    fftArrays(re, im);
    expect([re[0], im[0]]).toEqual([3, -2]);
  });
});
