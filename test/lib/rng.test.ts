import { describe, expect, it } from 'vitest';
import { mulberry32, xorshift32, xorshift32Step } from '../../src/lib/num/rng';
import { N, SEEDS, same } from './rng-helpers';

/* ---------- mulberry32 の 3 つの書き方 ---------- */

/** clustering・fft・focusing-mask・guitar・image-convolution・image-corruption・pendulum・reverb・sort・violin・wavelet・list-queue-stack */
function mulberryUnsigned(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** convolution・kalman */
function mulberrySigned(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** handwriting（引数の種をそのまま変える） */
function mulberryHand(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** rolling-shutter */
function mulberryShutter(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('mulberry32', () => {
  for (const seed of SEEDS) {
    it(`種 ${seed}: 4 つの書き方と 10^6 個一致`, () => {
      same(mulberry32(seed), mulberryUnsigned(seed));
      same(mulberry32(seed), mulberrySigned(seed));
      same(mulberry32(seed), mulberryHand(seed));
      same(mulberry32(seed), mulberryShutter(seed));
    });
  }
  it('値は [0, 1) に収まる', () => {
    const r = mulberry32(1);
    for (let i = 0; i < 10000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

/* ---------- xorshift32 ---------- */

/** maxwell-demon */
function xsMaxwell(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
/** png（割る数が 2 ** 32） */
function xsPng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 2 ** 32;
  };
}
/** relay-logic（種を 2654435761 倍して、出力を −1〜1 にする） */
function xsRelay(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return (s / 4294967296) * 2 - 1;
  };
}
/** solar-eclipse */
function xsEclipse(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

describe('xorshift32', () => {
  for (const seed of SEEDS) {
    it(`種 ${seed}: 4 つの書き方と 10^6 個一致`, () => {
      same(xorshift32(seed), xsMaxwell(seed));
      same(xorshift32(seed), xsPng(seed));
      same(xorshift32(seed), xsEclipse(seed));
      const a = xorshift32(seed * 2654435761),
        r = () => a() * 2 - 1;
      same(r, xsRelay(seed));
    });
  }
  it('1 手の関数: pole-zero・engine・violin・organ の書き方と一致', () => {
    /* pole-zero: 状態を符号なしで持ち、出力は 2^31 で割って 1 を引く */
    let sp = 0x9e3779b9,
      sn = 0x9e3779b9;
    for (let i = 0; i < N; i++) {
      let s = sp;
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      sp = s >>> 0;
      sn = xorshift32Step(sn) >>> 0;
      if (sp !== sn) throw new Error(`pole-zero ${i}`);
    }
    /* engine: 符号なしで持ち、出力は −1〜1 */
    let ex = 0x2545f491,
      ey = 0x2545f491;
    for (let i = 0; i < N; i++) {
      let x = ex;
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      ex = x >>> 0;
      ey = xorshift32Step(ey) >>> 0;
      if (ex !== ey) throw new Error(`engine ${i}`);
    }
    /* violin・organ: 符号付きのまま持つ */
    let va = 0x9e3779b9,
      vb = 0x9e3779b9;
    for (let i = 0; i < N; i++) {
      va ^= va << 13;
      va ^= va >>> 17;
      va ^= va << 5;
      vb = xorshift32Step(vb);
      if (!Object.is(va, vb)) throw new Error(`violin ${i}`);
    }
    let oa = 12345 | 0 || 1,
      ob = oa;
    for (let i = 0; i < N; i++) {
      oa ^= oa << 13;
      oa ^= oa >>> 17;
      oa ^= oa << 5;
      ob = xorshift32Step(ob);
      if (!Object.is(oa * 4.656612873077393e-10, ob * 4.656612873077393e-10)) throw new Error(`organ ${i}`);
    }
  });
});
