/** 空の色: 光学的深さ・通る空気の量・空の色の傾き・惑星の図の位置・例の説明・保存した条件の検証・しくみの図 */
import { describe, expect, it } from 'vitest';
import { type Air, BODY, optics, tauR } from '../src/tools/sky-color/air';
import { zoom } from '../src/tools/sky-color/bars';
import { EXAMPLES, example, explain, FIRST, LONGEST } from '../src/tools/sky-color/examples';
import { globeAt, SUN, spotAt, sunAtPoint } from '../src/tools/sky-color/globe';
import { LAM } from '../src/tools/sky-color/grid';
import { STEPS } from '../src/tools/sky-color/how';
import { DARK, path } from '../src/tools/sky-color/path';
import { direct, look } from '../src/tools/sky-color/scatter';
import { N, toRgb } from '../src/tools/sky-color/spectrum';
import { readShot } from '../src/tools/sky-color/state';
import { dir, dot, exposure, graze, RAD, type Shot, sky } from '../src/tools/sky-color/view';

const EARTH: Air = { planet: 'earth', air: 1, tau: 0.06, dust: 'haze', du: 300 };
const clean: Air = { ...EARTH, tau: 0, du: 0 };
const BLUE = LAM.indexOf(475),
  RED = LAM.indexOf(650);
/** 目の向きから届く空の色（線形の sRGB） */
function at(a: Air, sun: number, az: number, el: number, h = 0.05): [number, number, number] {
  const { o, ms } = sky(a),
    v = dir(az, el),
    s = dir(0, sun);
  return toRgb(look(o, ms, h, v[1], s[1], dot(v, s)).L);
}
const mass = (sun: number): number => direct(optics(clean), 0, Math.sin(sun * RAD))?.col[0] ?? Number.NaN;

describe('通る光', () => {
  it('分子の光学的深さは Bodhaine ほか 1999 の値になる', () => {
    expect(tauR(450)).toBeCloseTo(0.221, 3);
    expect(tauR(550)).toBeCloseTo(0.0971, 3);
    expect(tauR(650)).toBeCloseTo(0.0492, 3);
  });
  it('通る空気の量は、太陽が低いほど増える', () => {
    expect(mass(90)).toBeCloseTo(1, 2);
    expect(mass(30)).toBeCloseTo(1.99, 1);
    expect(mass(5)).toBeGreaterThan(9.8);
    expect(mass(5)).toBeLessThan(10.4);
    expect(mass(0)).toBeGreaterThan(33);
    expect(mass(0)).toBeLessThan(36);
  });
  it('太陽の高さが 2.5° のとき、分子だけで青は 5.6 %、赤は 45 % になる', () => {
    const T = direct(optics(clean), 0, Math.sin(2.5 * RAD))?.T;
    expect(T?.[BLUE]).toBeCloseTo(0.056, 2);
    expect(T?.[RED]).toBeCloseTo(0.45, 1);
  });
  it('光の道すじの終わりで、まっすぐ届く光の割合と一致する', () => {
    const s: Shot = { ...example('late').s },
      p = path(s),
      T = direct(sky(s.air).o, s.h, Math.sin(s.sun * RAD))?.T,
      end = p.pts[p.pts.length - 1];
    for (let i = 0; i < N; i++) expect(end.T[i]).toBeCloseTo(T?.[i] ?? Number.NaN, 2);
    expect(p.pts[0].T[BLUE]).toBeGreaterThan(0.95);
  });
});

describe('空の色', () => {
  it('昼の空は青く、夕方の太陽の近くは赤い', () => {
    const noon = at(EARTH, 55, 110, 40),
      late = at(EARTH, 1, 3, 2);
    expect(noon[2]).toBeGreaterThan(1.5 * noon[0]);
    expect(late[0]).toBeGreaterThan(1.5 * late[2]);
  });
  it('ちりが増えると昼の空は白っぽく、空気が増えると青が薄れる', () => {
    const r = (a: Air) => {
      const c = at(a, 35, 90, 30);
      return c[2] / c[0];
    };
    expect(r({ ...EARTH, tau: 1.2, dust: 'dust' })).toBeLessThan(0.6 * r(EARTH));
    expect(r({ ...EARTH, air: 6 })).toBeLessThan(0.7 * r(EARTH));
  });
  it('日が沈んだ後の頭の上は、オゾンがあるほうが青い', () => {
    const a = at(EARTH, -5, 0, 85),
      b = at({ ...EARTH, du: 0 }, -5, 0, 85);
    expect(a[2] / a[0]).toBeGreaterThan(1.3 * (b[2] / b[0]));
  });
  it('火星の昼は赤みが強く、夕日のすぐまわりは離れた所より青い', () => {
    const m = example('mars').s.air,
      noon = at(m, 45, 100, 20),
      near = at(m, 4, 0, 6),
      far = at(m, 4, 40, 6);
    expect(noon[0]).toBeGreaterThan(1.5 * noon[2]);
    expect(near[2] / near[0]).toBeGreaterThan(1.3 * (far[2] / far[0]));
  });
  it('空気もちりもなければ黒く、高い所ほど暗い', () => {
    const none = at({ ...clean, air: 0 }, 40, 90, 30);
    expect(Math.max(...none)).toBeLessThan(1e-6);
    expect(at(EARTH, 35, 60, 40, 11)[2]).toBeLessThan(0.6 * at(EARTH, 35, 60, 40)[2]);
  });
});

describe('例', () => {
  it('どの例でも、露出と説明が決まる', () => {
    expect(EXAMPLES.some((e) => e.k === FIRST)).toBe(true);
    const said = EXAMPLES.map(({ s }) => {
      expect(Number.isFinite(exposure(s))).toBe(true);
      return explain(s);
    });
    for (const t of said) expect(t.length).toBeLessThanOrEqual(LONGEST.length);
    expect(new Set(said).size).toBeGreaterThanOrEqual(10);
  });
  it('宇宙の例では、太陽の光が大気をかすめて届く', () => {
    const g = graze(example('space').s);
    expect(g?.low).toBeGreaterThan(5);
    expect(g?.low).toBeLessThan(60);
  });
  it('沈んだ太陽の光は、足もとではなく高い所を通る', () => {
    const p = path(example('twi').s),
      { R } = BODY.earth,
      low = Math.min(...p.pts.map((v) => Math.hypot(v.x, v.y + R) - R));
    expect(example('twi').s.sun).toBeLessThan(DARK);
    expect(p.pts.length).toBeGreaterThan(0);
    expect(low).toBeGreaterThan(3);
  });
});

describe('惑星の図', () => {
  const g = globeAt(392, 392);
  it('立つ場所の位置から、太陽の高さへ戻る', () => {
    for (const v of [-12, 0, 2.5, 45, 90]) {
      const [x, y] = spotAt(g, v);
      expect(sunAtPoint(g, x, y)).toBeCloseTo(v, 6);
    }
  });
  it('惑星の裏側では、近いほうの端で止まる', () => {
    expect(sunAtPoint(g, g.cx + 5, g.cy + g.R)).toBe(SUN[1]);
    expect(sunAtPoint(g, g.cx - g.R, g.cy)).toBe(SUN[0]);
    expect(sunAtPoint(g, g.cx - g.R, g.cy + 20)).toBe(SUN[0]);
  });
});

describe('保存した条件', () => {
  const back = (v: unknown) => readShot(JSON.parse(JSON.stringify(v)));
  it('すべての例を読み戻せる', () => {
    for (const { s } of EXAMPLES) expect(back(s)).toEqual(s);
  });
  it('範囲の外の値や、惑星に合わないちりは読まない', () => {
    const s = example('noon').s;
    expect(readShot(undefined)).toBeNull();
    expect(back({ ...s, sun: null })).toBeNull();
    expect(back({ ...s, h: 1e9 })).toBeNull();
    expect(back({ ...s, air: { ...s.air, dust: 'mars' } })).toBeNull();
    expect(back({ ...s, air: { ...s.air, planet: 'moon' } })).toBeNull();
    expect(back({ ...s, air: 3 })).toBeNull();
  });
});

it('グラフの倍率は、いちばん長い棒が上端を越えない', () => {
  expect(zoom([0.3, 0.1])).toBe(2);
  expect(zoom([0.9])).toBe(1);
  expect(zoom([0.004])).toBe(200);
  expect(zoom([0])).toBe(1000);
});
it('しくみの図に NaN がない', () => {
  expect(STEPS).toHaveLength(7);
  for (const s of STEPS) expect(s.fig).toMatch(/^<svg viewBox="0 0 160 86"/);
  expect(STEPS.map((s) => s.fig).join('')).not.toContain('NaN');
});
