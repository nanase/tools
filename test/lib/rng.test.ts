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
  Xorshift128,
  Xorshift128Const,
  xorshift32,
  xorshift32Step,
} from '../../src/lib/rng';

/*
 * lib/rng.ts にまとめる前の実装を、そのまま写して基準にする。
 * 同じ種で 10^6 個の出力が 1 つ残らず一致すること（ビットまで同じ）を確かめる
 */

const N = 1_000_000;
const SEEDS = [0, 1, 7, 99, 12345, 777, 0x2545f491, 0x9e3779b9, 4294967295, -1, 2 ** 32 + 5];

/** n 個ずつ取って、すべて同じか確かめる（配列を作らない） */
function same(a: () => number, b: () => number, n = N): void {
  for (let i = 0; i < n; i++) {
    const x = a(),
      y = b();
    if (!Object.is(x, y)) throw new Error(`${i} 個目が違う: ${x} と ${y}`);
  }
}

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

/* ---------- xorshift128 の 2 つ ---------- */

/** noise/rng.ts にあった実装 */
class RefNoiseRng {
  private x: number;
  private y: number;
  private z: number;
  private w: number;
  private spare = Number.NaN;
  constructor(seed: number) {
    let s = seed >>> 0;
    const next = () => {
      s = (s + 0x9e3779b9) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 16), 0x21f0aaad);
      t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
      return (t ^ (t >>> 15)) >>> 0;
    };
    this.x = next();
    this.y = next();
    this.z = next();
    this.w = next() | 1;
  }
  u32(): number {
    const t = this.x ^ (this.x << 11);
    this.x = this.y;
    this.y = this.z;
    this.z = this.w;
    this.w = (this.w ^ (this.w >>> 19) ^ (t ^ (t >>> 8))) >>> 0;
    return this.w;
  }
  uni(): number {
    return this.u32() / 4294967296;
  }
  gauss(): number {
    if (!Number.isNaN(this.spare)) {
      const v = this.spare;
      this.spare = Number.NaN;
      return v;
    }
    const u1 = (this.u32() + 0.5) / 4294967296,
      u2 = this.uni(),
      r = Math.sqrt(-2 * Math.log(u1)),
      th = 2 * Math.PI * u2;
    this.spare = r * Math.sin(th);
    return r * Math.cos(th);
  }
}

/** halo/trace.ts にあった実装 */
class RefHaloRng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  constructor(seed = 1) {
    this.a = seed | 0 || 1;
    this.b = 0x9e3779b9;
    this.c = 0x243f6a88;
    this.d = 0xb7e15162;
    for (let i = 0; i < 16; i++) this.next();
  }
  next(): number {
    let t = this.d;
    const s = this.a;
    this.d = this.c;
    this.c = this.b;
    this.b = s;
    t ^= t << 11;
    t ^= t >>> 8;
    this.a = t ^ s ^ (s >>> 19);
    return (this.a >>> 0) / 4294967296;
  }
  gauss(): number {
    const u = 1 - this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.next());
  }
}

describe('xorshift128', () => {
  for (const seed of SEEDS) {
    it(`Xorshift128 種 ${seed}: u32・uni・gauss が 10^6 個一致`, () => {
      const a = new Xorshift128(seed),
        b = new RefNoiseRng(seed);
      same(
        () => a.u32(),
        () => b.u32(),
      );
      same(
        () => a.uni(),
        () => b.uni(),
      );
      same(
        () => a.gauss(),
        () => b.gauss(),
      );
    });
    it(`Xorshift128Const 種 ${seed}: next・gauss が 10^6 個一致`, () => {
      const a = new Xorshift128Const(seed),
        b = new RefHaloRng(seed);
      same(
        () => a.next(),
        () => b.next(),
      );
      same(
        () => a.gauss(),
        () => b.gauss(),
      );
    });
  }
  it('Xorshift128Const の種の既定値は 1', () => {
    same(
      () => new Xorshift128Const().next(),
      () => new RefHaloRng().next(),
      10,
    );
  });
});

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
