import { type EngineId, specOf } from '@lib/acoustics/engine/spec';
import { describe, expect, it } from 'vitest';
import {
  CROWN,
  EngineGeometry,
  offset,
  Polyline,
  type Pt,
  ROLLER,
  roundCorners,
  STEM_TIP,
  sampleAt,
} from '../src/tools/engine/geometry';

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const range = (n: number, step: number) => Array.from({ length: n }, (_, i) => i * step);

describe.each<EngineId>(['ja65', 'ja55'])('エンジンの断面の寸法（%s）', (id) => {
  const spec = specOf(id, 'stock'),
    geo = new EngineGeometry(spec),
    crowns = range(720, 1).map((deg) => geo.crank(deg).wristY + CROWN),
    top = Math.max(...crowns);

  it('上死点の容積が圧縮比と合う', () => {
    const { a, h } = geo.dome,
      area = (Math.PI * geo.bore ** 2) / 4,
      clearance = (Math.PI * h * (3 * a * a + h * h)) / 6 + area * (geo.deck - top),
      swept = area * spec.stroke * 1e3;
    expect((swept + clearance) / clearance).toBeCloseTo(spec.cr, 2);
  });
  it('ピストンは角度 0° と 360° で最も高く、行程だけ動く', () => {
    expect(crowns[0]).toBeCloseTo(top, 6);
    expect(crowns[360]).toBeCloseTo(top, 6);
    /* シリンダーの中心がずれている分だけ、行程より少し長い */
    const travel = top - Math.min(...crowns);
    expect(travel).toBeGreaterThanOrEqual(spec.stroke * 1e3);
    expect(travel - spec.stroke * 1e3).toBeLessThan(0.2);
  });
  it('連接棒の長さは、どの角度でも変わらない', () => {
    for (const deg of range(24, 30)) {
      const { pin, wristY } = geo.crank(deg);
      expect(dist(pin, [0, wristY])).toBeCloseTo(geo.rod, 6);
    }
  });
  it.each([
    ['吸気', -1],
    ['排気', 1],
  ] as const)('%sのロッカーアームは、弁をリフトの分だけ押し、ローラーはカムに接する', (_, side) => {
    const v = side < 0 ? geo.intake : geo.exhaust,
      cam = v.camProfile((deg) => geo.lift(side, deg), 1440),
      tip = v.at(STEM_TIP, 0);
    for (const deg of range(48, 15)) {
      const lift = geo.lift(side, deg),
        turn = v.rockerAngle(lift),
        moved = v.swing(tip, turn),
        w = ((deg / 2) * Math.PI) / 180;
      expect((tip[0] - moved[0]) * v.u[0] + (tip[1] - moved[1]) * v.u[1]).toBeCloseTo(lift, 6);
      /* カムは右へ deg/2 だけ回っている */
      const roller = v.swing(v.roller, turn),
        gap = Math.min(
          ...cam.map(([x, y]) =>
            dist(roller, [x * Math.cos(w) + y * Math.sin(w), geo.camY - x * Math.sin(w) + y * Math.cos(w)]),
          ),
        );
      expect(Math.abs(gap - ROLLER)).toBeLessThan(0.02);
    }
  });
  it('弁は開いてもピストンに当たらない', () => {
    for (const deg of range(720, 1)) {
      const crown = geo.crank(deg).wristY + CROWN;
      for (const v of [geo.intake, geo.exhaust]) {
        const lift = geo.lift(v.side, deg),
          low = Math.min(...[-v.r, v.r].map((t) => v.at(-lift, t)[1]));
        expect(low, `${deg}°`).toBeGreaterThan(crown);
      }
    }
  });
});

describe('管の中心線', () => {
  const corner: Pt[] = [
    [0, 0],
    [100, 0],
    [100, 50],
  ];
  it('角を丸めても両端は動かず、角の内側を通って短くなる', () => {
    const r = roundCorners(corner, 20);
    expect(r[0]).toEqual([0, 0]);
    expect(r.at(-1)).toEqual([100, 50]);
    const { len } = new Polyline(r);
    expect(len).toBeLessThan(150);
    expect(len).toBeGreaterThan(Math.hypot(100, 50));
  });
  it('道のりで位置と横の点を指せる', () => {
    const line = new Polyline(corner);
    expect(line.len).toBe(150);
    expect(line.at(120)).toEqual([100, 20]);
    expect(line.at(-5)).toEqual([0, 0]);
    expect(line.at(999)).toEqual([100, 50]);
    /* 右へ進む線の右側は、SVG の座標では下 */
    expect(line.side(50, 4)).toEqual([50, 4]);
  });
  it('offset は角でも同じ厚さを保つ', () => {
    expect(offset(corner, 3)).toEqual([
      [0, 3],
      [97, 3],
      [97, 50],
    ]);
  });
  it('sampleAt は間を直線で補い、端の外は端の値にする', () => {
    expect(sampleAt([0, 10, 30], 0.25)).toBe(5);
    expect(sampleAt([0, 10, 30], 0.75)).toBe(20);
    expect(sampleAt([0, 10, 30], -1)).toBe(0);
    expect(sampleAt([0, 10, 30], 2)).toBe(30);
  });
});
