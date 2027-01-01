import { describe, expect, it } from 'vitest';
import type { Hit } from '../src/lib/acoustics/piano/attack';
import { firstDecay, NO_DAMPER } from '../src/lib/acoustics/piano/model';
import { KEY_LO, KEYS } from '../src/lib/acoustics/piano/strings';
import { FS, rmsSec as rms } from './helpers/audio';
import { engineOf, gap, hitOf, piano, play, render, rigOf, soundOf, toneAt } from './piano-helpers';

const finite = (y: ArrayLike<number>) => Array.from(y).every(Number.isFinite);
/** 打った直後の波形の長さ（サンプル） */
const EARLY = soundOf('concert', FS).len;

describe('音', () => {
  it('打つと音が出て減衰し、鍵を離すとダンパーで速く消える', () => {
    for (const key of [30, 48, 60]) {
      const held = play(key, 3, 3),
        rel = play(key, 3, 3, 0.5);
      expect(rms(held, 0, 0.1)).toBeGreaterThan(1e-3);
      expect(rms(held, 2.5, 3)).toBeLessThan(rms(held, 0, 0.5));
      expect(rms(rel, 2.5, 3)).toBeLessThan(rms(held, 2.5, 3) / 30);
    }
  });
  it('第 1 部分音の減り方は、計算結果に出す初めの減衰率と 3 割以内で合う', () => {
    for (const key of [36, 48, 55, 60, 64]) {
      const y = play(key, 2.5, 0.6),
        level = (t: number) =>
          Math.log(toneAt(y, piano().f1[key - KEY_LO], Math.round(t * FS), Math.round((t + 0.1) * FS))),
        rate = (level(0.1) - level(0.45)) / 0.35;
      expect(rate / firstDecay(piano(), key)[0]).toBeGreaterThan(0.7);
      expect(rate / firstDecay(piano(), key)[0]).toBeLessThan(1.3);
    }
  });
  it('ペダルを踏んでいれば、鍵を離しても鳴り続ける', () => {
    const rel = play(48, 3, 2.5, 0.3, false),
      ped = play(48, 3, 2.5, 0.3, true);
    expect(rms(ped, 2, 2.5)).toBeGreaterThan(10 * rms(rel, 2, 2.5));
  });
  it('ダンパーのない高音は、鍵を離しても鳴り続ける', () => {
    const k = NO_DAMPER + 2,
      held = play(k, 3, 1.5),
      rel = play(k, 3, 1.5, 0.2);
    expect(rms(rel, 1, 1.5) / rms(held, 1, 1.5)).toBeCloseTo(1, 3);
  });
  it('打った直後の波形からモードの和へ移るところで、音が跳ばない', () => {
    for (const key of [30, 60, 84, 100]) {
      const y = Float64Array.from(play(key, 3, 0.1)),
        jump = (i: number) => Math.abs(y[i + 1] - 3 * y[i] + 3 * y[i - 1] - y[i - 2]);
      let at = 0,
        around = 0;
      for (let i = EARLY - 900; i < EARLY + 900; i++) {
        if (i >= EARLY - 260 && i < EARLY + 10) at = Math.max(at, jump(i));
        else around = Math.max(around, jump(i));
      }
      expect(at / around, `鍵 ${key}`).toBeLessThan(1.5);
    }
  });
  it('同じ鍵を重ねて打った音は、1 打ずつの音の和になる', () => {
    const h = hitOf(48, 3),
      wait = 128 * 20,
      run = (at: number[]) => {
        const e = engineOf();
        return render(e, 128 * 100, (i) => {
          if (at.includes(i)) e.strike(h, 1);
        });
      },
      one = run([0]),
      two = run([0, wait]);
    let top = 0,
      off = 0;
    for (let i = 0; i < two.length; i++) {
      top = Math.max(top, Math.abs(two[i]));
      off = Math.max(off, Math.abs(two[i] - one[i] - (i < wait ? 0 : one[i - wait])));
    }
    expect(off / top).toBeLessThan(1e-3);
  });
  it('左右の音は違い、右を受け取らなくても左は変わらない', () => {
    const run = (r?: Float32Array) => {
        const e = engineOf();
        e.strike(hitOf(40, 3), 1);
        const l = new Float32Array(FS / 2);
        e.render(l, 0, l.length, r);
        return l;
      },
      r = new Float32Array(FS / 2),
      l = run(r);
    expect(gap(run(), l)).toBe(0);
    expect(rms(r, 0, 0.5)).toBeGreaterThan(0.1 * rms(l, 0, 0.5));
    expect(rms(r, 0, 0.5)).toBeLessThan(10 * rms(l, 0, 0.5));
    expect(gap(l, r)).toBeGreaterThan(0.05);
  });
  it('半端な長さに分けて受け取っても、同じ音になる', () => {
    const run = (step: number) => {
      const e = engineOf(),
        y = new Float32Array(6000);
      e.strike(hitOf(60, 3), 1);
      for (let i = 0; i < y.length; i += step) e.render(y, i, Math.min(step, y.length - i));
      return y;
    };
    expect(gap(run(77), run(128))).toBe(0);
  });
  it('リリースは押している鍵もペダルも離して音を減衰させ、あとで同じ鍵を離しても、次のペダルからまた効く', () => {
    const run = (rel: boolean) => {
      const e = engineOf();
      e.setPedal(true);
      for (const k of [48, 55]) e.strike(hitOf(k, 3, 'all'), 1);
      const y = render(e, 3 * FS, (i) => {
        if (rel && i === 128 * 100) e.releaseAll();
        /* 曲があとで離す鍵（もう離れている） */
        if (rel && i === 128 * 200) e.release(48);
      });
      return { e, y };
    };
    const held = run(false).y,
      { e, y } = run(true);
    expect(rms(y, 2.5, 3)).toBeLessThan(rms(held, 2.5, 3) / 30);
    /* 次のペダルのイベントから、また離した鍵の音が響き続ける */
    e.setPedal(true);
    e.strike(hitOf(60, 3, 'all'), 1);
    e.release(60);
    const z = render(e, FS);
    expect(rms(z, 0.8, 1)).toBeGreaterThan(rms(z, 0, 0.2) / 20);
  });
  it('何も打たなければ無音、すべて止めると消え、そのあとも同じ音で鳴る', () => {
    const e = engineOf();
    expect(render(e, 1024).every((v) => v === 0)).toBe(true);
    const h = hitOf(50, 4);
    e.strike(h, 1);
    const a = render(e, 4864);
    expect(e.modeCount()).toBeGreaterThan(0);
    e.stopAll(0.005);
    const y = render(e, FS);
    expect(rms(y, 0.5, 1)).toBe(0);
    expect(e.modeCount()).toBe(0);
    e.strike(h, 1);
    expect(gap(a, render(e, 4864))).toBe(0);
  });
  it('続けて何度止めても、鳴らし直せる', () => {
    const e = engineOf();
    for (let i = 0; i < 6; i++) {
      e.strike(hitOf(50 + i, 4), 1);
      render(e, 256);
      e.stopAll(0.5);
    }
    e.strike(hitOf(60, 3), 1);
    const y = render(e, FS);
    expect(finite(y)).toBe(true);
    expect(rms(y, 0, 0.1)).toBeGreaterThan(1e-3);
  });
});

describe('共鳴', () => {
  /** 打っていない F4・A4・F3 の第 1 部分音 */
  const others = [65, 69, 53].map((k) => piano().keys[k - KEY_LO].w[0][0] / (2 * Math.PI));
  it('ペダルを踏んで打つと、打っていない鍵の弦も鳴る', () => {
    const off = play(60, 3, 2),
      on = play(60, 3, 2, Infinity, true);
    for (const f of others) expect(toneAt(on, f, FS, 2 * FS)).toBeGreaterThan(100 * toneAt(off, f, FS, 2 * FS));
  });
  it('ペダルを上げると、共鳴していた弦もダンパーで止まる', () => {
    const e = engineOf();
    e.setPedal(true);
    e.strike(hitOf(60, 3, 'all'), 1);
    const y = render(e, 3 * FS, (i) => {
      if (i === 128 * 375) e.setPedal(false);
    });
    for (const f of others) expect(toneAt(y, f, 2 * FS, 3 * FS)).toBeLessThan(0.01 * toneAt(y, f, FS / 4, FS));
  });
  it('高い側の共鳴は、ダンパーの上がっている鍵と、ダンパーのない鍵、駒より先の部分にだけ与える', () => {
    const { key, rear } = rigOf().engine.ring,
      keysOf = (h: Hit) => new Set(Array.from(h.ring.ix).flatMap((p) => (rear[p] ? [] : [key[p]])));
    expect([...keysOf(hitOf(60, 3))]).toEqual([]);
    expect([...keysOf(hitOf(60, 3, [48, 67]))].sort()).toEqual([48, 67]);
    expect(keysOf(hitOf(60, 3, 'all')).size).toBe(KEYS - 1);
    expect(hitOf(60, 3).ring.ix.some((p) => rear[p])).toBe(true);
  });
});
