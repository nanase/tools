import { describe, expect, it } from 'vitest';
import { BODY_DEFAULT } from '../src/tools/violin/body';
import { HAIR, ViolinPlayer } from '../src/tools/violin/player';
import { PIECES, performPiece } from '../src/tools/violin/score';
import { loadScore } from '../src/tools/violin/scores/load';
import { FS, rms } from './violin-helpers';

describe('音', () => {
  it('手で弾くと鳴り、弓を離すと弦は鳴り残ってから小さくなる', () => {
    const pl = new ViolinPlayer(FS, BODY_DEFAULT),
      L = new Float32Array(FS),
      R = new Float32Array(FS);
    pl.setManual({ strings: [1], stop: [0, 2, 0, 0], v: 0.3, F: 0.8, beta: 0.1, dir: 1 });
    let fr = pl.render(L, R, 0, 512);
    for (let i = 512; i < FS; i += 512) fr = pl.render(L, R, i, Math.min(512, FS - i));
    expect(L.every(Number.isFinite)).toBe(true);
    const on = rms(L.subarray(FS / 2));
    expect(on).toBeGreaterThan(0.01);
    expect(fr.c[1]).toBeCloseTo(1, 2);
    expect(fr.n[1]).toBeGreaterThan(70.5);
    expect(fr.pos).toBeGreaterThan(0);
    expect(fr.pos).toBeLessThanOrEqual(HAIR);
    pl.setManual({ strings: [], stop: [0, 2, 0, 0], v: 0.3, F: 0.8, beta: 0.1, dir: 1 });
    for (let i = 0; i < FS; i += 512) pl.render(L, R, i, Math.min(512, FS - i));
    expect(rms(L.subarray(FS / 2))).toBeLessThan(on / 10);
  });
  it('7 秒までのロングトーンは、途中で弓を返さずに 1 回の弓で弾き切る（どの曲も）', async () => {
    for (const p of PIECES) {
      const perf = performPiece(p, await loadScore(p.file), 'phrase', 1),
        pl = new ViolinPlayer(FS, BODY_DEFAULT);
      pl.play(perf);
      for (const x of perf.notes) {
        if (x.d > 7) continue;
        const inside = pl.strokes.filter((s) => s.t0 > x.t + 1e-3 && s.t0 < x.t + x.d - 0.1);
        /* その間に始まる音がなければ、弓を返してはいけない */
        const starts = perf.notes.some((y) => y.t > x.t + 1e-3 && y.t < x.t + x.d - 0.1);
        if (!starts) expect(inside).toEqual([]);
      }
    }
  });
  it('手で弾く弦を D 線から E 線へ変えると、D 線から弓が離れてから E 線に触れる', () => {
    const pl = new ViolinPlayer(FS, BODY_DEFAULT),
      L = new Float32Array(32),
      R = new Float32Array(32),
      m = { strings: [2], stop: [0, 0, 0, 0], v: 0.3, F: 0.8, beta: 0.1, dir: 1 };
    pl.setManual(m);
    for (let i = 0; i < FS / 4; i += 32) pl.render(L, R, 0, 32);
    pl.setManual({ ...m, strings: [0] });
    let both = 0,
      fr = pl.render(L, R, 0, 32);
    for (let i = 0; i < FS / 4; i += 32, fr = pl.render(L, R, 0, 32)) if (fr.c[0] > 0 && fr.c[2] > 0) both++;
    expect(both).toBe(0);
    expect(fr.c[0]).toBeGreaterThan(0.99);
    expect(fr.c[2]).toBe(0);
  });
  it('調弦で開放弦の音の高さが上がる（A 線を +20 セント）', () => {
    const f0 = (cent: number) => {
      const pl = new ViolinPlayer(FS, BODY_DEFAULT),
        N = FS,
        L = new Float32Array(N),
        R = new Float32Array(N);
      pl.setTune([0, cent, 0, 0]);
      pl.setManual({ strings: [1], stop: [0, 0, 0, 0], v: 0.3, F: 0.5, beta: 0.1, dir: 1 });
      for (let i = 0; i < N; i += 512) pl.render(L, R, i, Math.min(512, N - i));
      /* 自己相関の山（440 Hz の前後）を放物線で補間した周期 */
      const y = L.subarray(N / 2),
        r = (l: number) => {
          let s = 0;
          for (let i = 0; i + l < y.length; i++) s += y[i] * y[i + l];
          return s;
        };
      let bl = 90;
      for (let l = 90; l <= 130; l++) if (r(l) > r(bl)) bl = l;
      const a = r(bl - 1),
        b = r(bl),
        c = r(bl + 1);
      return FS / (bl + (0.5 * (a - c)) / (a - 2 * b + c));
    };
    /* 弓で弾いたときの音の下がりがわずかに変わるので、1.5 セントまでのずれは許す */
    expect(Math.abs(1200 * Math.log2(f0(20) / f0(0)) - 20)).toBeLessThan(1.5);
  });
});
