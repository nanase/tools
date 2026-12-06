import { describe, expect, it } from 'vitest';
import { BODY_DEFAULT } from '../src/tools/violin/body';
import { HAIR, ViolinPlayer } from '../src/tools/violin/player';
import { PIECES, performPiece, pieceOf } from '../src/tools/violin/score';
import { loadScore } from '../src/tools/violin/scores/load';
import { FS, rms } from './violin-helpers';

describe('音', () => {
  it('弓の速さの向きは、弓の端で変わる', () => {
    const pl = new ViolinPlayer(FS, BODY_DEFAULT),
      L = new Float32Array(512),
      R = new Float32Array(512),
      vs: number[] = [];
    pl.setManual({ strings: [2], stop: [0, 0, 0, 0], v: 0.5, F: 1, beta: 0.1, dir: 1 });
    for (let k = 0; k < 4 * 94; k++) vs.push(pl.render(L, R, 0, 512).vb);
    expect(vs.some((v) => v > 0.3)).toBe(true);
    expect(vs.some((v) => v < -0.3)).toBe(true);
  });
  it('曲を鳴らせる（サラバンドの初め）', async () => {
    const p = pieceOf('sarabanda'),
      perf = performPiece(p, await loadScore(p.file), 'phrase', 1),
      pl = new ViolinPlayer(FS, BODY_DEFAULT),
      N = 3 * FS,
      L = new Float32Array(N),
      R = new Float32Array(N);
    pl.play(perf);
    let beat = 0;
    for (let i = 0; i < N; i += 512) beat = pl.render(L, R, i, Math.min(512, N - i)).beat ?? 0;
    expect(L.every(Number.isFinite)).toBe(true);
    expect(rms(L.subarray(FS))).toBeGreaterThan(0.01);
    expect(beat).toBeGreaterThan(1);
  });
  it('曲の弓は毛の長さに収まり、弓を離さずに続くひと弾きは位置がつながる。和音の前では弓を離して下げ弓', async () => {
    for (const p of PIECES) {
      const pl = new ViolinPlayer(FS, BODY_DEFAULT);
      pl.play(performPiece(p, await loadScore(p.file), 'phrase', 1));
      const S = pl.strokes;
      expect(S.length).toBeGreaterThan(10);
      for (let j = 0; j < S.length; j++) {
        const s = S[j];
        for (const x of [s.p0, s.p1]) {
          expect(x).toBeGreaterThanOrEqual(0.03 - 1e-9);
          expect(x).toBeLessThanOrEqual(HAIR - 0.03 + 1e-9);
        }
        expect(Math.sign(s.p1 - s.p0)).toBe(s.p1 === s.p0 ? 0 : s.dir);
        /* 弓の長さに収まらないひと弾きは、弓速を落として 1 回の弓に収める（倍率の下限を外す） */
        if (s.vmin >= 0.22) expect(s.k).toBeGreaterThanOrEqual(0.7 - 1e-9);
        expect(s.k).toBeLessThanOrEqual(1.15 + 1e-9);
        if (j > 0 && !s.lift) {
          expect(s.t0).toBeCloseTo(S[j - 1].t1, 9);
          expect(s.p0).toBeCloseTo(S[j - 1].p1, 9);
        }
        if (j > 0 && s.lift) expect(s.t0).toBeGreaterThan(S[j - 1].t1);
        if (s.chord && s.lift) expect(s.dir).toBe(1);
      }
    }
  });
});
