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
    expect(track(() => 0, r, { f: 1000, db: -10, since: 0 }, 5000)).toBeNull();
  });
  test('近くへ動いた山はすぐ追い、移った時刻を変えない', () => {
    const a = track(hills([1000, -10]), r, null, 0);
    const b = track(hills([1050, -10]), r, a, 16);
    expect(at(b)).toBe(1050);
    expect(b?.since).toBe(0);
  });
  test('わずかに高いだけの山へは、時間がたつまで移らない', () => {
    const P = hills([1000, -11], [3000, -10]),
      a: Mark = { f: 1000, db: -11, since: 0 };
    expect(at(track(P, r, a, 999))).toBe(1000);
    const b = track(P, r, a, 1000);
    expect(at(b)).toBe(3000);
    expect(b?.since).toBe(1000);
  });
  test('はっきり高い山へは早く移る', () => {
    const P = hills([1000, -30], [3000, -10]),
      a: Mark = { f: 1000, db: -10, since: 0 };
    expect(at(track(P, r, a, 499))).toBe(1000);
    expect(at(track(P, r, a, 500))).toBe(3000);
  });
  test('差が 0.5 dB に満たなければ移らない', () => {
    const P = hills([1000, -10.3], [3000, -10]);
    expect(at(track(P, r, { f: 1000, db: -10.3, since: 0 }, 1e6))).toBe(1000);
  });
  test('山が消えても、裾を山と取り違えずに待ってから移る', () => {
    const P = hills([3000, -10]),
      a: Mark = { f: 1000, db: -10, since: 0 };
    const b = track(P, r, a, 100);
    expect(at(b)).toBe(1000);
    expect(b?.db).toBeLessThan(-100);
    expect(at(track(P, r, b, 500))).toBe(3000);
  });
  test('毎フレーム最も高い山が入れ替わっても、移るのは 1 秒に 1 回まで', () => {
    let m: Mark | null = null,
      n = 0;
    for (let i = 0; i < 180; i++) {
      const b = track(hills([1000, i % 2 ? -10 : -12], [3000, i % 2 ? -12 : -10]), r, m, (i * 1000) / 60);
      if (m && b?.since !== m.since) n++;
      m = b;
    }
    expect(n).toBeLessThanOrEqual(3);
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
  test('低い周波数では隣の bin までを同じ山とみなす', () => {
    const log: Range = { ...r, k0: 1, fwd: (f) => Math.log(f / 10) / Math.log(400), inv: (x) => 10 * 400 ** x },
      a: Mark = { f: 20, db: -10, since: 0 };
    expect(track(hills([30, -10]), log, a, 16)?.since).toBe(0);
    expect(at(track(hills([30, -10]), log, a, 16))).toBe(30);
  });
  test('左右の境で行き来しない', () => {
    const x = W - w - 14;
    expect(placeTag(x - 5, 100, w, h, W, H, false).left).toBe(false);
    expect(placeTag(x - 5, 100, w, h, W, H, true).left).toBe(true);
    expect(placeTag(x - 30, 100, w, h, W, H, true).left).toBe(false);
  });
});
