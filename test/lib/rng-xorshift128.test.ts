import { describe, it } from 'vitest';
import { Xorshift128, Xorshift128Const } from '../../src/lib/num/rng';
import { SEEDS, same } from './rng-helpers';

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
