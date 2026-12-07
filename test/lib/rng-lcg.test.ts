import { afterEach, describe, expect, it } from 'vitest';
import {
  gaussEps12,
  gaussEps300,
  gaussOneMinus,
  gaussRetry,
  lcgAnsiC31Step,
  lcgAnsiC32Step,
  lcgNr,
  lcgNrStep,
  mulberry32,
  parkMiller,
  parkMillerStep,
  random,
  setRandomSource,
} from '../../src/lib/num/rng';
import { N, SEEDS, same } from './rng-helpers';

/* ---------- 線形合同法 ---------- */

describe('線形合同法', () => {
  const nrDouble = (seed: number) => {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };
  const nrImul = (seed: number) => {
    let s = seed >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };
  for (const seed of SEEDS) {
    it(`Numerical Recipes 種 ${seed}: 掛け算の書き方と Math.imul の書き方が 10^6 個一致`, () => {
      same(lcgNr(seed), nrDouble(seed));
      same(lcgNr(seed), nrImul(seed));
    });
  }
  it('Numerical Recipes の 1 手: フィールドで持つ書き方（trumpet・vvvf）と一致', () => {
    let a = 777,
      b = 777;
    for (let i = 0; i < N; i++) {
      a = (a * 1664525 + 1013904223) >>> 0;
      b = lcgNrStep(b);
      if (a !== b) throw new Error(`${i}`);
    }
  });
  it('1103515245（符号なし 32 bit）: pendulum-clock と 10^6 個一致', () => {
    for (const seed of [21, (12345 & 0xffff) + 7, 0, 4294967295]) {
      let x = seed,
        y = seed;
      for (let i = 0; i < N; i++) {
        x = (x * 1103515245 + 12345) >>> 0;
        y = lcgAnsiC32Step(y);
        if (x !== y) throw new Error(`${seed}: ${i}`);
      }
    }
  });
  it('1103515245（下位 31 bit）: texture-filter・z-transform と 10^6 個一致', () => {
    for (const seed of [21, 7, 0, 2147483647]) {
      let x = seed,
        y = seed;
      for (let i = 0; i < N; i++) {
        x = (x * 1103515245 + 12345) & 0x7fffffff;
        y = lcgAnsiC31Step(y);
        if (x !== y) throw new Error(`${seed}: ${i}`);
      }
    }
  });
  it('1103515245 の 2 つは別の出力（名前を分けた理由）', () => {
    let x = 21,
      y = 21,
      diff = 0;
    for (let i = 0; i < 1000; i++) {
      x = lcgAnsiC32Step(x);
      y = lcgAnsiC31Step(y);
      if ((x & 0x7fffffff) !== y) diff++;
    }
    expect(diff).toBeGreaterThan(0);
  });
});

describe('Park–Miller', () => {
  it('electric-guitar・chord-progression の書き方と 10^6 個一致', () => {
    for (const seed of [7, 12345, 3 * 7919 + 1, 1, 2147483646]) {
      let s = seed;
      const ref = () => {
        s = (s * 16807) % 2147483647;
        return s / 2147483647;
      };
      same(parkMiller(seed), ref);
    }
  });
  it('state-machine の書き方（(s − 1) / 2147483646）と 10^6 個一致', () => {
    let a = 12345,
      b = 12345;
    for (let i = 0; i < N; i++) {
      a = (a * 16807) % 2147483647;
      b = parkMillerStep(b);
      if (a !== b) throw new Error(`${i}`);
      if (!Object.is((a - 1) / 2147483646, (b - 1) / 2147483646)) throw new Error(`${i}`);
    }
  });
});

/* ---------- 正規分布 ---------- */

describe('正規分布の 4 つの式', () => {
  const NG = 200_000;
  it('gaussOneMinus', () => {
    const a = mulberry32(3),
      b = mulberry32(3);
    same(
      () => gaussOneMinus(a),
      () => Math.sqrt(-2 * Math.log(1 - b())) * Math.cos(2 * Math.PI * b()),
      NG,
    );
  });
  it('gaussEps12', () => {
    const a = mulberry32(4),
      b = mulberry32(4);
    same(
      () => gaussEps12(a),
      () => Math.sqrt(-2 * Math.log(b() + 1e-12)) * Math.cos(2 * Math.PI * b()),
      NG,
    );
  });
  it('gaussEps300', () => {
    const a = mulberry32(5),
      b = mulberry32(5);
    same(
      () => gaussEps300(a),
      () => Math.sqrt(-2 * Math.log(b() + 1e-300)) * Math.cos(2 * Math.PI * b()),
      NG,
    );
  });
  it('gaussRetry: 0 が出たら引き直す', () => {
    const a = mulberry32(6),
      b = mulberry32(6);
    same(
      () => gaussRetry(a),
      () => {
        let u = 0;
        while (u === 0) u = b();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * b());
      },
      NG,
    );
    const seq = [0, 0, 0.5, 0.25];
    let i = 0;
    const v = gaussRetry(() => seq[i++]);
    expect(i).toBe(4);
    expect(v).toBeCloseTo(Math.sqrt(-2 * Math.log(0.5)) * Math.cos(2 * Math.PI * 0.25));
  });
});

/* ---------- 種のない乱数 ---------- */

describe('random', () => {
  afterEach(() => setRandomSource(null));
  it('既定では Math.random と同じ範囲', () => {
    for (let i = 0; i < 1000; i++) {
      const v = random();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  it('差し替えると、その並びが出る。null で戻る', () => {
    const r = mulberry32(9),
      ref = mulberry32(9);
    setRandomSource(r);
    for (let i = 0; i < 100; i++) expect(random()).toBe(ref());
    setRandomSource(null);
    expect(random()).not.toBe(ref());
  });
});
