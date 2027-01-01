/** 響板の厚さと木材を変える計算（src/lib/acoustics/piano/board-vary.ts）と、その固有値の計算（eigen.ts） */
import { describe, expect, it } from 'vitest';
import { BoardSound } from '../src/lib/acoustics/piano/board';
import { parseVary, varyBoard } from '../src/lib/acoustics/piano/board-vary';
import { eigen } from '../src/lib/acoustics/piano/eigen';
import { bridgeAdmittance } from '../src/lib/acoustics/piano/model';
import { boardBuf, boardOf, gap } from './piano-helpers';

const TYPES = ['concert', 'grand', 'upright'] as const;
const tables = Object.fromEntries(
  await Promise.all(TYPES.map(async (t) => [t, await parseVary(boardBuf(`${t}-vary`))] as const)),
);
const vary = (t: (typeof TYPES)[number], h: number, fir = false) => varyBoard(boardOf(t), tables[t], { h, fir });
/** 鍵 k の駒を f [Hz] の前後 1/3 オクターブで揺らしたときの、動きやすさの平均 */
const ease = (d: ReturnType<typeof boardOf>, k: number, f: number): number => {
  let s = 0;
  for (let i = -6; i <= 6; i++) {
    const [a, b] = bridgeAdmittance(d, k, k, 2 * Math.PI * f * 2 ** (i / 36));
    s += a * a + b * b;
  }
  return Math.sqrt(s / 13);
};

describe('一般化固有値問題', () => {
  it('K v = λ M v の小さい順の解で、M について正規直交になる', () => {
    const n = 6,
      at = (f: (i: number, j: number) => number) =>
        Float64Array.from({ length: n * n }, (_, q) => f(Math.floor(q / n), q % n)),
      K = at((i, j) => (i === j ? 3 + i : 1 / (1 + i + j))),
      M = at((i, j) => (i === j ? 2 : 0.1 * Math.cos(i + j))),
      { val, vec } = eigen(K.slice(), M.slice(), n),
      mul = (X: Float64Array, c: number, i: number) => {
        let s = 0;
        for (let j = 0; j < n; j++) s += X[i * n + j] * vec[j * n + c];
        return s;
      };
    for (let c = 0; c < n; c++) {
      if (c) expect(val[c]).toBeGreaterThanOrEqual(val[c - 1]);
      for (let i = 0; i < n; i++) expect(mul(K, c, i)).toBeCloseTo(val[c] * mul(M, c, i), 10);
      for (let d = 0; d < n; d++) {
        let s = 0;
        for (let i = 0; i < n; i++) s += vec[i * n + d] * mul(M, c, i);
        expect(s).toBeCloseTo(+(c === d), 10);
      }
    }
  });
});

describe('響板の厚さと木材', () => {
  it('標準の値では、標準の響板をそのまま返す', () => {
    for (const t of TYPES) expect(vary(t, 1)).toBe(boardOf(t));
  });
  it('標準のごく近くでは、標準の響板とつながる', { timeout: 30000 }, () => {
    for (const t of TYPES) {
      const a = boardOf(t),
        b = vary(t, 1.00001);
      for (let i = 0; i < 20; i++) expect(Math.abs(b.f[i] / a.f[i] - 1)).toBeLessThan(1e-4);
      for (const k of [0, 40, 87]) {
        for (const f of [100, 400, 1500, 5000]) expect(ease(b, k, f) / ease(a, k, f)).toBeCloseTo(1, 1);
        /* 打った直後の応答（低い側の分と残りを合わせたもの） */
        const [x, y] = [a, b].map((d) => new BoardSound(d, 48000).early(k)[0]);
        expect(gap(x.re, y.re)).toBeLessThan(0.02);
      }
    }
  });
  it('薄い板は動きやすく、厚い板は動きにくい。最も低いモードは板の厚さほどには変わらない', { timeout: 30000 }, () => {
    for (const t of TYPES) {
      const [thin, thick] = [vary(t, 2 / 3), vary(t, 4 / 3)],
        /* 鍵ごとの山と谷をならすため、広い範囲の鍵と周波数で平均する */
        mean = (d: ReturnType<typeof boardOf>) => {
          let q = 0;
          for (let k = 2; k < 88; k += 6) for (const f of [250, 400, 640, 1000, 1600]) q += Math.log(ease(d, k, f));
          return q;
        };
      expect(mean(thin)).toBeGreaterThan(mean(boardOf(t)));
      expect(mean(thick)).toBeLessThan(mean(boardOf(t)));
      for (const d of [thin, thick]) expect(Math.abs(d.f[0] / boardOf(t).f[0] - 1)).toBeLessThan(0.1);
    }
  });
  it('エゾマツでも、値はすべて有限で、モードの周波数は小さい順に並ぶ', { timeout: 30000 }, () => {
    for (const t of TYPES) {
      const d = vary(t, 0.9, true);
      for (let i = 1; i < d.n; i++) expect(d.f[i]).toBeGreaterThanOrEqual(d.f[i - 1]);
      for (const x of [
        ...d.rad,
        ...d.pb,
        ...d.pe,
        d.pu,
        d.rest.fir,
        d.rest.mix,
        ...d.h0.rows,
        ...d.h1.rows,
        ...d.h2.rows,
      ])
        expect(x.every(Number.isFinite)).toBe(true);
    }
  });
});
