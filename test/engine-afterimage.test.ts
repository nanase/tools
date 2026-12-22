import { describe, expect, it } from 'vitest';
import { SHOTS, shots } from '../src/tools/engine/afterimage';
import { CycleLog } from '../src/tools/engine/cycle';

describe('残像に重ねる姿', () => {
  const sum = (moved: number) => shots(100, moved, 360, 1, 720).reduce((s, { weight }) => s + weight, 0);

  it.each([0, 30, 65, 100, 179, 180, 3000, -100, -3000])('1 コマで %i° 回っても、重みの和は 1', (moved) => {
    expect(sum(moved)).toBeCloseTo(1, 9);
    expect(shots(100, moved, 360, 1, 720).length).toBeLessThanOrEqual(SHOTS);
  });
  it('ゆっくりなら 1 つだけ描く', () => {
    expect(shots(100, 20, 360, 1)).toEqual([{ at: 100, weight: 1 }]);
  });
  it('間の速さでは、今の角度の姿が最も重く、1 コマで回った範囲に収まる', () => {
    const list = shots(100, 150, 360, 1),
      weights = list.map((s) => s.weight);
    expect(list.at(-1)?.at).toBe(100);
    expect(weights).toEqual([...weights].sort((a, b) => a - b));
    expect(weights.at(-1)).toBeGreaterThanOrEqual(0.35);
    expect(list[0].at).toBeGreaterThan(100 - 150);
  });
  it('速すぎるときは、1 サイクルを等分した姿と、回る向きへ流れる姿を重ねる', () => {
    const flow = (clock: number, moved: number) => shots(100, moved, 360, clock, 720)[SHOTS - 1].at;
    expect(shots(100, 700, 360, 1, 720)[1].at).toBeCloseTo(720 / (SHOTS - 1), 9);
    expect(flow(0.02, 700)).toBeGreaterThan(flow(0.01, 700));
    expect(flow(0.02, -700)).toBeLessThan(flow(0.01, -700));
  });
});

describe('直前の 1 サイクルの記録', () => {
  it('角度を 720° で折り返して読む', () => {
    const log = new CycleLog();
    log.record(370, 1500, true);
    expect(log.at(370)).toEqual({ cylinder: 1500, spark: true });
    expect(log.at(370 - 720)).toEqual({ cylinder: 1500, spark: true });
    expect(log.at(370 + 720)).toEqual({ cylinder: 1500, spark: true });
    expect(log.at(10)).toEqual({ cylinder: 0, spark: false });
  });
});
