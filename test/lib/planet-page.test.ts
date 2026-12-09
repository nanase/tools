import { describe, expect, it } from 'vitest';
import { calToJd } from '../../src/lib/astro/time';
import { JUPITER_MODEL, MOONS } from '../../src/lib/planet/bodies/jupiter/model';
import { SATURN_MODEL } from '../../src/lib/planet/bodies/saturn/model';
import { Ephem } from '../../src/lib/planet/ephem';
import { dms, minus, wrap, wrap180 } from '../../src/lib/planet/page/format';
import { opposition } from '../../src/lib/planet/page/keys';
import { moonLooks, moonState } from '../../src/lib/planet/page/moon-state';
import { Nights } from '../../src/lib/planet/page/night';

describe('書式と角度', () => {
  it.each([
    [0, '0′00″'],
    [59.6, '1′00″'],
    [125.2, '2′05″'],
    [3599.7, '60′00″'],
  ])('dms(%d) は %s', (as, want) => {
    expect(dms(as)).toBe(want);
  });

  it('角度を 0〜360° と −180〜180° に収める', () => {
    expect(wrap(-30)).toBe(330);
    expect(wrap(725)).toBe(5);
    expect(wrap180(190)).toBe(-170);
    expect(wrap180(-190)).toBe(170);
  });

  it('負号を数式の記号にする', () => {
    expect(minus('-1.5')).toBe('−1.5');
  });
});

describe('衝', () => {
  /* 天文年鑑などの衝の日（UT）と 1 日以内で合う */
  it.each([
    ['木星', JUPITER_MODEL, calToJd(2025, 6, 1), calToJd(2026, 1, 10.35)],
    ['木星', JUPITER_MODEL, calToJd(2026, 6, 1), calToJd(2027, 2, 11)],
    ['土星', SATURN_MODEL, calToJd(2025, 6, 1), calToJd(2025, 9, 21.23)],
    ['土星', SATURN_MODEL, calToJd(2026, 6, 1), calToJd(2026, 10, 4.5)],
  ])('%s の次の衝', (_, M, from, want) => {
    expect(Math.abs(opposition(new Ephem(M), from) - want)).toBeLessThan(1);
  });
});

describe('衛星の状態', () => {
  const E = new Ephem(JUPITER_MODEL);

  it('2026-12-05 4:40 JST はイオとエウロパの影が木星の上にある', () => {
    const g = E.at(calToJd(2026, 12, 4) + (19 + 40 / 60) / 24);
    const sh = MOONS.map((_, k) => moonState(JUPITER_MODEL, g, k).sh);
    expect(sh).toEqual([true, true, false, false]);
  });

  it('衛星の明るさは 0〜1 で、半径と色は衛星の値のまま', () => {
    const g = E.at(calToJd(2026, 12, 4.8));
    const looks = moonLooks(JUPITER_MODEL, MOONS, g);
    expect(looks.map((l) => l.r)).toEqual(MOONS.map((m) => m.r));
    for (const l of looks) {
      expect(l.lit).toBeGreaterThanOrEqual(0);
      expect(l.lit).toBeLessThanOrEqual(1);
    }
  });
});

describe('夜の区切り', () => {
  it('夜か観測地が変わったときだけ作り直す', () => {
    let jd = 10.2;
    let site = 'a';
    const made: number[] = [];
    const n = new Nights({
      jd: () => jd,
      nightStart: (t) => Math.floor(t),
      key: () => site,
      onNew: (n0) => made.push(n0),
    });
    expect(n.get().n0).toBe(10);
    jd = 10.8;
    n.get();
    expect(made).toEqual([10]);
    site = 'b';
    n.get();
    jd = 11.1;
    n.get();
    expect(made).toEqual([10, 10, 11]);
    n.reset();
    n.get();
    expect(made).toEqual([10, 10, 11, 11]);
  });
});
