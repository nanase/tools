import { describe, expect, it } from 'vitest';
import {
  analyze,
  BAND_CENTERS,
  bandLevels,
  compare,
  decodePcm,
  type Feature,
  fft,
  TOL,
  TOL_LOOSE,
  TOL_WIDE,
  toleranceOf,
} from '../../scripts/audio-analysis';

const FS = 48000;

/** 周波数 hz、振幅 amp の正弦波（左右とも）。秒数 sec */
function sine(hz: number, amp: number, sec: number): Float32Array {
  const x = new Float32Array(Math.round(FS * sec));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * hz * i) / FS);
  return x;
}

const bandOf = (hz: number) => BAND_CENTERS.findIndex((c) => hz >= c * 2 ** (-1 / 6) && hz < c * 2 ** (1 / 6));

describe('fft', () => {
  it('周期に合う正弦波は、その周波数の窓にだけ現れる', () => {
    const n = 64,
      re = new Float64Array(n),
      im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.cos((2 * Math.PI * 5 * i) / n);
    fft(re, im);
    expect(re[5]).toBeCloseTo(n / 2, 9);
    expect(re[n - 5]).toBeCloseTo(n / 2, 9);
    expect(Math.abs(re[6] as number)).toBeLessThan(1e-9);
  });
});

describe('bandLevels', () => {
  it('1 kHz の正弦波（振幅 0.5、左右）は、1 kHz の帯域に左右の和の二乗平均 −6.02 dB で現れる', () => {
    const x = sine(1000, 0.5, 3),
      b = bandLevels([x, x], FS),
      i = bandOf(1000);
    expect(b[i]).toBeCloseTo(10 * Math.log10(0.25), 1);
    for (const [k, v] of b.entries()) if (Math.abs(k - i) > 1) expect(v).toBeLessThan(-40);
  });

  it('帯域を全部足すと、信号の二乗平均（左右の和）になる', () => {
    const x = sine(440, 0.3, 3),
      y = sine(3000, 0.1, 3);
    const mix = x.map((v, i) => v + (y[i] as number)),
      b = bandLevels([mix, mix], FS),
      sum = b.reduce((s, v) => s + 10 ** (v / 10), 0);
    expect(10 * Math.log10(sum)).toBeCloseTo(10 * Math.log10(2 * (0.3 ** 2 / 2 + 0.1 ** 2 / 2)), 1);
  });
});

describe('analyze', () => {
  it('振幅を半分にするとラウドネス・ピーク・全体の二乗平均が 6.02 下がる', () => {
    const a = sine(1000, 0.4, 5),
      b = sine(1000, 0.2, 5),
      fa = analyze(a, a, FS),
      fb = analyze(b, b, FS);
    expect((fa.lufs as number) - (fb.lufs as number)).toBeCloseTo(6.02, 1);
    expect(fa.peak - fb.peak).toBeCloseTo(6.02, 1);
    expect((fa.total as number) - (fb.total as number)).toBeCloseTo(6.02, 1);
    expect(fa.peak).toBeCloseTo(20 * Math.log10(0.4), 1);
    expect(fa.active).toBe(1);
  });

  it('無音はラウドネス・分布・全体を null にし、ピークと帯域は床の値にする', () => {
    const z = new Float32Array(FS * 2),
      f = analyze(z, z, FS);
    expect(f.lufs).toBeNull();
    expect(f.spread).toBeNull();
    expect(f.total).toBeNull();
    expect(f.peak).toBe(-200);
    expect(f.bands.every((v) => v === -200)).toBe(true);
    expect(f.active).toBe(0);
  });

  it('標本が 0 個でも例外にしない', () => {
    const e = new Float32Array(0);
    expect(analyze(e, e, FS).lufs).toBeNull();
  });
});

describe('decodePcm', () => {
  it('左 n 個・右 n 個の順に並んだ Float32 の base64 を左右に分ける', () => {
    const all = new Float32Array([1, 2, 3, -1, -2, -3]),
      b64 = Buffer.from(all.buffer).toString('base64'),
      [l, r] = decodePcm(b64, 3);
    expect([...l]).toEqual([1, 2, 3]);
    expect([...r]).toEqual([-1, -2, -3]);
  });

  it('標本の数が合わなければ例外にする', () => {
    expect(() => decodePcm(Buffer.from(new Float32Array(4).buffer).toString('base64'), 3)).toThrow();
  });
});

describe('compare', () => {
  const x = sine(1000, 0.2, 5),
    base: Feature = analyze(x, x, FS);
  const gain = (g: number) => {
    const y = x.map((v) => v * g);
    return analyze(y, y, FS);
  };

  it('同じ音は差がない', () => {
    const d = compare(base, analyze(x, x, FS));
    expect(d.issues).toEqual([]);
    expect(d.lufs).toBe(0);
  });

  it('許容の幅（LUFS ±0.15）の内の差は一致、外は差ありにする', () => {
    expect(compare(base, gain(10 ** (0.05 / 20))).issues).toEqual([]);
    const d = compare(base, gain(10 ** (0.3 / 20)));
    expect(d.lufs).toBeCloseTo(0.3, 1);
    expect(d.issues.some((s) => s.startsWith('ラウドネス'))).toBe(true);
    expect(TOL.lufs).toBe(0.15);
  });

  it('周波数の成分が移ったら、帯域の差として出る', () => {
    const y = sine(2000, 0.2, 5),
      d = compare(base, analyze(y, y, FS));
    expect(d.issues.some((s) => s.includes('Hz の帯域'))).toBe(true);
    expect(Math.abs(d.band.db)).toBeGreaterThan(TOL.band);
  });

  it('基準の全体より 60 dB 以上小さい帯域の差は数えない', () => {
    const quiet = sine(8000, 0.2 * 10 ** (-80 / 20), 5),
      mix = x.map((v, i) => v + (quiet[i] as number));
    expect(compare(base, analyze(mix, mix, FS)).issues).toEqual([]);
  });

  it('音が出なくなった・出るようになったことを知らせる', () => {
    const z = new Float32Array(x.length),
      silent = analyze(z, z, FS);
    expect(compare(base, silent).issues[0]).toContain('音が出なくなりました');
    expect(compare(silent, base).issues[0]).toContain('音が出ます');
  });

  it('揺れのある場面は、広い許容の幅で比べる', () => {
    const g = gain(10 ** (0.8 / 20));
    expect(compare(base, g).issues.length).toBeGreaterThan(0);
    expect(compare(base, g, TOL_LOOSE).issues).toEqual([]);
    expect(compare(base, gain(10 ** (3 / 20)), TOL_LOOSE).issues.length).toBeGreaterThan(0);
  });

  it('場面ごとに許容の幅を選ぶ', () => {
    expect(toleranceOf('pcm')).toBe(TOL);
    expect(toleranceOf('sort')).toBe(TOL_LOOSE);
    expect(toleranceOf('violin')).toBe(TOL_WIDE);
  });

  it('静かな区間（10 パーセンタイル）の違いは比べない', () => {
    const a = { ...base, spread: [-50, -26, -24] as [number, number, number] },
      b = { ...base, spread: [-40, -26, -24] as [number, number, number] };
    expect(compare(a, b).issues).toEqual([]);
  });

  it('特徴の形式のバージョンが違えば例外にする', () => {
    expect(() => compare(base, { ...base, v: base.v + 1 })).toThrow();
  });
});
