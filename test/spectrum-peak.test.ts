import { describe, expect, test } from 'vitest';
import { keepGap, type Mark, placeTag, type Range, track } from '../src/tools/spectrum/peak';

/** 1 bin = 10 Hz、0〜4000 Hz のリニア軸 */
const r: Range = { k0: 0, k1: 400, df: 10, fwd: (f) => f / 4000, inv: (x) => x * 4000 };
/** [周波数, dB] の山を並べたパワー。地は −120 dB */
const hills =
  (...h: [number, number][]) =>
  (k: number) =>
    h.reduce((s, [f, db]) => s + 10 ** ((db - 3 * (k - f / 10) ** 2) / 10), 1e-12);
const at = (m: Mark | null) => m && Math.round(m.f);

describe('印を付ける山', () => {
  test('初めは最も高い山', () => {
    const m = track(hills([1000, -20], [3000, -10]), r, null, 0);
    expect(at(m)).toBe(3000);
    expect(m?.db).toBeCloseTo(-10, 1);
  });
  test('無音は印なし', () => {
    expect(track(() => 0, r, { f: 1000, db: -10, since: 0, over: [null, null] }, 5000)).toBeNull();
  });
  const mk = (f: number, db: number): Mark => ({ f, db, since: 0, over: [null, null] });
  /** t0 から t1 まで 1/60 秒ごとに同じ音を渡す */
  const run = (P: (k: number) => number, m: Mark | null, t0: number, t1: number, range = r) => {
    let a = m;
    for (let t = t0; t <= t1; t += 1000 / 60) a = track(P, range, a, t);
    return a;
  };
  test('近くへ動いた山はすぐ追い、移った時刻を変えない', () => {
    const b = track(hills([1050, -10]), r, mk(1000, -10), 16);
    expect(at(b)).toBe(1050);
    expect(b?.since).toBe(0);
  });
  test('わずかに高いだけの山へは 1 秒続くまで移らない', () => {
    const P = hills([1000, -11], [3000, -10]);
    expect(at(run(P, mk(1000, -11), 0, 990))).toBe(1000);
    expect(at(run(P, mk(1000, -11), 0, 1050))).toBe(3000);
  });
  test('はっきり高い山へは 0.5 秒で移る', () => {
    const P = hills([1000, -30], [3000, -10]);
    expect(at(run(P, mk(1000, -30), 0, 490))).toBe(1000);
    expect(at(run(P, mk(1000, -30), 0, 550))).toBe(3000);
  });
  test('長く付けていた山でも、一瞬だけの大きな音へは移らない', () => {
    const tone = hills([1000, -20]),
      m = run(hills([1000, -20], [3000, 0]), run(tone, null, 0, 10000), 10017, 10100);
    expect(at(m)).toBe(1000);
    expect(at(run(tone, m, 10117, 12000))).toBe(1000);
  });
  test('差が 0.5 dB に満たなければ移らない', () => {
    expect(at(run(hills([1000, -10.3], [3000, -10]), mk(1000, -10.3), 0, 5000))).toBe(1000);
  });
  test('山が消えても、裾を山と取り違えずに待ってから移る', () => {
    const P = hills([3000, -10]),
      b = run(P, mk(1000, -10), 0, 400);
    expect(at(b)).toBe(1000);
    expect(b?.db).toBeLessThan(-100);
    expect(at(run(P, b, 417, 600))).toBe(3000);
  });
  test.each([
    ['離れた', 3000],
    ['すぐ近くの', 1050],
  ])('%s 2 つの山が毎フレーム入れ替わっても移らない', (_, f) => {
    let m: Mark | null = null;
    for (let i = 0; i < 300; i++) {
      const [u, v] = i % 2 ? [-10, -11] : [-11, -10];
      m = track(hills([1000, u], [f, v]), r, m, (i * 1000) / 60);
      expect(at(m)).toBe(f);
    }
  });
  test('低い周波数では隣の bin までを同じ山とみなす', () => {
    const log: Range = { ...r, k0: 1, fwd: (f) => Math.log(f / 10) / Math.log(400), inv: (x) => 10 * 400 ** x },
      b = track(hills([30, -10]), log, mk(20, -10), 16);
    expect(at(b)).toBe(30);
    expect(b?.since).toBe(0);
  });
});

describe('札の置き場所', () => {
  const W = 560,
    H = 358,
    w = 112,
    h = 52;
  test('図の中に収まる', () => {
    for (const left of [false, true])
      for (let x = 0; x <= W; x += 7)
        for (let y = 0; y <= H; y += 11) {
          const t = placeTag(x, y, w, h, W, H, left);
          expect(t.x).toBeGreaterThanOrEqual(3);
          expect(t.x + w).toBeLessThanOrEqual(W - 3);
          expect(t.y).toBeGreaterThanOrEqual(3);
          expect(t.y + h).toBeLessThanOrEqual(H - 3);
          /* 印（半径 4.5 の円）に重ねない */
          expect(t.x > x + 5 || t.x + w < x - 5).toBe(true);
        }
  });
  test('遅れて追う間も印に重ならない', () => {
    expect(keepGap(100, 100, w, false)).toBeGreaterThan(104.5);
    expect(keepGap(400, 480, w, true) + w).toBeLessThan(475.5);
  });
  test('左右の境で行き来しない', () => {
    const x = W - w - 14;
    expect(placeTag(x - 5, 100, w, h, W, H, false).left).toBe(false);
    expect(placeTag(x - 5, 100, w, h, W, H, true).left).toBe(true);
    expect(placeTag(x - 30, 100, w, h, W, H, true).left).toBe(false);
  });
});
