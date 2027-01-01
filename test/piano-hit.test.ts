import { describe, expect, it } from 'vitest';
import { type Hit, hitBuffers } from '../src/lib/acoustics/piano/attack';
import { Rig } from '../src/lib/acoustics/piano/rig';
import { KEY_LO, PIANO_TYPES } from '../src/lib/acoustics/piano/strings';
import { FS, rmsSec as rms } from './helpers/audio';
import { blow, engineOf, hitOf, play, render, rigOf, soundOf, specOf } from './piano-helpers';

const finite = (y: ArrayLike<number>) => Array.from(y).every(Number.isFinite);

describe('打鍵の値', () => {
  const same = (a: Hit, b: Hit) => {
    const [x, y] = [a, b].map((h) => hitBuffers(h).map((q) => new Uint8Array(q)));
    return x.length === y.length && x.every((q, i) => q.length === y[i].length && q.every((v, j) => v === y[i][j]));
  };
  const fresh = () => new Rig(specOf(), soundOf('concert', FS), 1),
    c4 = blow(60, 3, [48]);
  it('鍵・速さ・上がっているダンパーが同じなら、同じ値になる', () => {
    const r = fresh(),
      a = r.strike(c4).hit;
    r.strike(blow(61, 5));
    expect(same(r.strike(c4).hit, a)).toBe(true);
    expect(same(r.strike(blow(60, 3.1, [48])).hit, a)).toBe(false);
    /* 先に計算を済ませておいた、別に作ったピアノ */
    const q = fresh();
    q.warm(60 - KEY_LO);
    expect(same(q.strike(c4).hit, a)).toBe(true);
  });
  it('前に打った鍵の強さや鍵盤の音の大きさによらず、同じ値になる', () => {
    const a = fresh().strike(c4).hit;
    for (const first of [blow(72, 1, 'all'), blow(60, 7), blow(60, 3, [], { thump: 0 })]) {
      const r = fresh();
      r.strike(first);
      expect(same(r.strike(c4).hit, a)).toBe(true);
    }
  });
  it('どのピアノでも、どの鍵をどの強さで打っても、値も音も有限で、初めの音より後の音が小さい', () => {
    for (const { v: type } of PIANO_TYPES)
      for (const [key, v, soft] of [
        [21, 0.05, true],
        [21, 7, false],
        [45, 2, false],
        [64, 0.3, true],
        [89, 7, false],
        [108, 3, false],
      ] as const) {
        const r = rigOf(type),
          { hit } = r.strike(blow(key, v, 'all', { soft })),
          e = engineOf(r);
        for (const b of [hit.wl, hit.wr, hit.ar, hit.ai, hit.ur, hit.ui, hit.qr, hit.qi, hit.ring.a, hit.low.x])
          expect(finite(b), `${type} 鍵 ${key}`).toBe(true);
        expect(hit.s.every((x) => x > 0)).toBe(true);
        e.strike(hit, 1);
        const y = render(e, FS);
        expect(finite(y), `${type} 鍵 ${key}`).toBe(true);
        expect(rms(y, 0, 0.1)).toBeGreaterThan(0);
        expect(rms(y, 0.9, 1)).toBeLessThan(rms(y, 0, 0.1));
      }
  });
  it('強く打つほど大きく、明るい音になる', () => {
    const [p, mf, ff] = [1, 2.5, 6].map((v) => play(60, v, 0.5)),
      high = (y: Float32Array) => {
        /* 1 階差分の大きさ ÷ 大きさ */
        const d = y.map((x, i) => x - (y[i - 1] ?? 0));
        return rms(d, 0.05, 0.5) / rms(y, 0.05, 0.5);
      };
    expect(rms(mf, 0, 0.5)).toBeGreaterThan(1.5 * rms(p, 0, 0.5));
    expect(rms(ff, 0, 0.5)).toBeGreaterThan(1.5 * rms(mf, 0, 0.5));
    expect(high(mf)).toBeGreaterThan(high(p));
    expect(high(ff)).toBeGreaterThan(high(mf));
  });
  it('鍵盤の音の大きさ（thump）は、打った直後の音だけを変える', () => {
    const run = (thump: number) => {
        const e = engineOf();
        e.strike(hitOf(84, 2.5, [], { thump }), 1);
        return render(e, FS);
      },
      [a, b] = [run(0), run(2)],
      d = a.map((x, i) => b[i] - x);
    expect(rms(d, 0, 0.05)).toBeGreaterThan(1e-3 * rms(a, 0, 0.05));
    expect(rms(d, 0.5, 1)).toBeLessThan(1e-3 * rms(d, 0, 0.05));
  });

  /* 打った直後の波形・高い部分音・低い側（low.ts）の音のつなぎ目 */
  describe('約 1 kHz より上の部分音のつなぎ目', () => {
    /** 秒 t のまわり 2w 秒の、高さ f の成分の大きさ */
    const at = (y: Float32Array, f: number, t: number, w: number) => {
      const n = Math.round(w * FS),
        c = Math.round(t * FS);
      let r = 0,
        i = 0;
      for (let j = -n; j <= n; j++) {
        const g = Math.cos((Math.PI / 2) * (j / n)) ** 2 * (y[c + j] ?? 0),
          a = (2 * Math.PI * f * j) / FS;
        r += g * Math.cos(a);
        i += g * Math.sin(a);
      }
      return Math.hypot(r, i) / n;
    };
    it('打ってから約 42 ms で波形がモードの和に替わっても、部分音が強くならない', () => {
      /* コンサートグランドの A#2・A3・C#6。境目のすぐ上の部分音 */
      for (const [key, n] of [
        [46, 9],
        [57, 5],
        [85, 1],
      ] as const) {
        const y = play(key, 2.5, 0.1),
          f = n * 440 * 2 ** ((key - 69) / 12),
          near = [0.026, 0.03, 0.034, 0.056, 0.06, 0.064].map((t) => at(y, f, t, 0.004)),
          join = [0.04, 0.042, 0.044, 0.046, 0.048].map((t) => at(y, f, t, 0.004));
        expect(Math.max(...join) / Math.max(...near), `鍵 ${key}`).toBeLessThan(1.2);
      }
    });
    it('低い側の計算の間引きで折り返した音が残らない', () => {
      for (const { v: type } of PIANO_TYPES) {
        const r = rigOf(type),
          e = engineOf(r),
          f = 440 * 2 ** ((92 - 69) / 12);
        e.strike(r.strike(blow(92, 2.5, [], { thump: 0 })).hit, 1);
        const y = render(e, FS / 10);
        /* 48 kHz のとき、低い側は毎秒 3000 回計算する */
        expect(at(y, 3000 - f, 0.03, 0.025) / at(y, f, 0.03, 0.025), type).toBeLessThan(0.05);
      }
    });
  });
});
