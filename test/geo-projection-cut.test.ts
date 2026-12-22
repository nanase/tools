/** 全球図の縁で線と面を分ける計算（lib/geo/projection.ts の cutLine・cutRing など） */
import { describe, expect, it } from 'vitest';
import { alongGreatCircle, closeRing, cutLine, cutRing, D2R, equalEarth, type LatLon } from '../src/lib/geo/projection';

const p = (lat: number, lon: number): LatLon => ({ lat: lat * D2R, lon: lon * D2R });
const deg = (l: LatLon[]) =>
  l.map((q) => [Math.round((q.lat / D2R) * 1e4) / 1e4, Math.round((q.lon / D2R) * 1e4) / 1e4]);
const W = 1000;
/** 地図の上で、隣り合う点の横の間隔の最大 [px] */
const widest = (parts: LatLon[][], lon0: number) => {
  const pr = equalEarth(W, lon0);
  let m = 0;
  for (const s of parts)
    for (let k = 1; k < s.length; k++) {
      const [a, b] = [s[k - 1], s[k]].map((q) => pr.fwd(q.lat, q.lon) as [number, number]);
      m = Math.max(m, Math.abs(a[0] - b[0]));
    }
  return m;
};

describe('cutLine', () => {
  it('縁をまたぐ線を両側の縁まで延ばして分ける', () => {
    expect(cutLine([p(0, 170), p(10, -170)], 0).map(deg)).toEqual([
      [
        [0, 170],
        [5, 180],
      ],
      [
        [5, -180],
        [10, -170],
      ],
    ]);
    // 西向きにまたぐ場合と、中心の経度をずらした場合
    expect(cutLine([p(0, -80), p(10, -100)], 90 * D2R).map(deg)).toEqual([
      [
        [0, -80],
        [5, -90],
      ],
      [
        [5, 270],
        [10, 260],
      ],
    ]);
  });
  it('縁をまたがない線は分けない', () => {
    // 中心が東経 150° なら、±180° は縁ではない
    expect(cutLine([p(0, 170), p(0, -170)], 150 * D2R)).toHaveLength(1);
    expect(cutLine([], 0)).toEqual([]);
  });
  it('どの中心の経度でも、地図を横切る線にならない', () => {
    const line = Array.from({ length: 181 }, (_, k) => p(60 * Math.sin(k / 30), k * 4));
    for (let c = -180; c < 180; c += 30) expect(widest(cutLine(line, c * D2R), c * D2R)).toBeLessThan(W / 40);
  });
});

describe('cutRing', () => {
  const box = [p(-5, 170), p(-5, -170), p(5, -170), p(5, 170)];
  it('縁をまたぐ面を 2 つに分け、それぞれを片側に収める', () => {
    const parts = cutRing(box, 0).map(deg);
    expect(parts).toHaveLength(2);
    const lons = parts.map((r) => r.map((q) => q[1]));
    expect(lons.map((l) => [Math.min(...l), Math.max(...l)]).sort((a, b) => a[0] - b[0])).toEqual([
      [-180, -170],
      [170, 180],
    ]);
  });
  it('またがない面は 1 つのまま', () => {
    expect(cutRing(box, Math.PI)).toHaveLength(1);
    expect(cutRing([], 0)).toEqual([]);
  });
  it('極を囲む面は、極までを塗る', () => {
    const cap = Array.from({ length: 36 }, (_, k) => p(80, k * 10));
    expect(
      closeRing(cap)
        .slice(-2)
        .map((q) => q.lat),
    ).toEqual([Math.PI / 2, Math.PI / 2]);
    expect(closeRing(cap.map((q) => ({ ...q, lat: -q.lat }))).at(-1)?.lat).toBe(-Math.PI / 2);
    // 緯度・経度の平面での面積は 360° × 10°
    const area = cutRing(cap, 0.3)
      .map(deg)
      .map((r) => r.reduce((a, q, k) => a + q[1] * r[(k + 1) % r.length][0] - r[(k + 1) % r.length][1] * q[0], 0) / 2);
    expect(Math.abs(area.reduce((a, b) => a + b, 0))).toBeCloseTo(3600, 0);
  });
});

describe('alongGreatCircle', () => {
  it('極の近くを通る線は、極へ寄ってから反対側へ下りる', () => {
    const l = alongGreatCircle([p(85, 0), p(85, 170)]);
    expect(Math.max(...l.map((q) => q.lat)) / D2R).toBeGreaterThan(89);
    expect(deg([l[0], l[l.length - 1]])).toEqual([
      [85, 0],
      [85, 170],
    ]);
  });
  it('経度の差が小さい区間には足さない', () => {
    const l = [p(0, 178), p(1, -179)];
    expect(alongGreatCircle(l)).toEqual(l);
  });
});
