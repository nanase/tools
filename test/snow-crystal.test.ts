import { describe, expect, it } from 'vitest';
import { TEMPS, VAPORS } from '../src/tools/snow-crystal/atlas';
import { type Border, Growth } from '../src/tools/snow-crystal/growth';
import { Lattice } from '../src/tools/snow-crystal/lattice';
import { ARMS, type Ask, Limb, type Part } from '../src/tools/snow-crystal/limb';
import {
  barriers,
  G_MAX,
  G_MIN,
  humidity,
  icePressure,
  saturatedExcess,
  T_MAX,
  T_MIN,
  waterPressure,
} from '../src/tools/snow-crystal/physics';
import { kindOf } from '../src/tools/snow-crystal/shape';
import { tempColor } from '../src/tools/snow-crystal/tint';

/** 枝 1 本を、隣も自分と同じ形とみなして育てる。半径か上半分の高さが size になったら止める */
function grow(t: number, g: number, size: number, rounds = 260): Growth {
  const a = new Growth(60, 60);
  a.air(t, g);
  a.disorder(0);
  a.reset(1, 0);
  for (let n = 0; n < rounds && a.maxR < size && a.maxZ < size; n++) {
    for (let k = 0; k < 8; k++) a.step();
    const b: [Border, Border] = [a.border(0), a.border(1)];
    a.join(0, b[1]);
    a.join(1, b[0]);
  }
  return a;
}

/** 6 本の枝を 8 手ずつ進めて、最後の答えを返す */
function six(seed: number, amp: number, rounds: number): Part[] {
  const limbs = Array.from({ length: ARMS }, (_, a) => new Limb(a)),
    base: Ask = {
      id: 1,
      t: -15,
      g: 0.2,
      amp,
      age: 1,
      steps: 16,
      until: 0,
      wholeR: 0,
      wholeZ: 0,
      borders: null,
      show: null,
    };
  let parts = limbs.map((l) => l.run({ ...base, seed }));
  for (let n = 0; n < rounds; n++) {
    const ask: Ask = {
      ...base,
      steps: 32,
      until: Math.min(...parts.map((p) => p.time)) + 8 * Math.min(...parts.map((p) => p.dt)),
      wholeR: Math.max(...parts.map((p) => p.r)),
      wholeZ: Math.max(...parts.map((p) => p.z)),
      borders: parts.map((p) => p.border),
      show: n === rounds - 1 ? { radius: 40, layers: 8 } : null,
    };
    parts = limbs.map((l) => l.run(ask));
  }
  return parts;
}

describe('水蒸気の量', () => {
  it('飽和水蒸気圧は WMO の表の値に合う', () => {
    /* 0 °C で 6.112 hPa、−10 °C で水 2.86・氷 2.60 hPa、−20 °C で水 1.25・氷 1.03 hPa */
    expect(waterPressure(0)).toBeCloseTo(6.112, 3);
    expect(waterPressure(-10)).toBeCloseTo(2.86, 1);
    expect(icePressure(-10)).toBeCloseTo(2.6, 1);
    expect(waterPressure(-20)).toBeCloseTo(1.25, 1);
    expect(icePressure(-20)).toBeCloseTo(1.03, 1);
  });

  it('水が飽和した空気の余分な水蒸気は、−15〜−10 °C で最も多い', () => {
    let best = 0;
    for (let t = 0; t >= T_MIN; t -= 0.5) if (saturatedExcess(t) > saturatedExcess(best)) best = t;
    expect(best).toBeLessThanOrEqual(-10);
    expect(best).toBeGreaterThanOrEqual(-15);
  });

  it('水が飽和した空気の湿度は 100 % になる', () => {
    for (const t of [-2, -15, -30]) expect(humidity(t, saturatedExcess(t))).toBeCloseTo(100, 6);
  });
});

describe('温度と形', () => {
  it('底面と柱面の育ちにくさは、板・柱・板・柱の順に入れ替わる', () => {
    const plate = (t: number): boolean => barriers(t).basal > barriers(t).prism;
    expect([-2, -5, -15, -32].map(plate)).toEqual([true, false, true, false]);
  });

  it('計算した結晶も、板・柱・板・柱の順に入れ替わる', () => {
    const tall = [-2, -5.5, -15, -32].map((t) => {
      const c = grow(t, 0.15, 24);
      return c.maxZ > c.maxR;
    });
    expect(tall).toEqual([false, true, false, true]);
  });

  it('−15 °C では、水蒸気が多いほど枝の間が空く', () => {
    const fill = (g: number): number => {
      const c = grow(-15, g, 34);
      return c.measure().area / (3 * c.maxR * (c.maxR + 1) + 1);
    };
    expect(fill(0.25)).toBeLessThan(fill(0.03));
  });

  it('条件の種類は、図の範囲のどこでも決まる', () => {
    for (let t = T_MAX; t >= T_MIN; t -= 0.5)
      for (const g of [G_MIN, 0.1, 0.2, G_MAX]) expect(['branch', 'plate', 'column']).toContain(kindOf(t, g));
    expect(kindOf(-15, 0.2)).toBe('branch');
    expect(kindOf(-5, 0.2)).toBe('column');
  });
});

describe('形の乱れ', () => {
  const key = (p: Part): string => `${p.r} ${p.z} ${p.time} ${p.measure?.area} ${p.measure?.volume}`;

  it('0 % では 6 本の枝が同じ形になる', () => {
    expect(new Set(six(5, 0, 30).map(key)).size).toBe(1);
  });

  it('同じ種からは同じ結晶が育ち、種を変えると形が変わる', () => {
    const a = six(5, 0.5, 30),
      b = six(5, 0.5, 30),
      c = six(6, 0.5, 30);
    expect(a.map(key)).toEqual(b.map(key));
    expect(a.map((p) => p.pixels)).toEqual(b.map((p) => p.pixels));
    expect(a.map(key)).not.toEqual(c.map(key));
    expect(new Set(a.map(key)).size).toBeGreaterThan(1);
  });
});

describe('格子', () => {
  it('枝 1 本の重みを 6 倍すると、六角形の点の数になる', () => {
    const L = new Lattice(20);
    let n = 0;
    for (let i = 0; i < L.size; i++) if (L.along[i] + L.aside[i] <= 20) n += L.weight[i];
    /* 重みは結晶全体での数。中央の点は 1 */
    expect(n).toBeCloseTo(3 * 20 * 21 + 1, 6);
  });
});

describe('図', () => {
  it('小さな結晶の絵の条件は、図の範囲に収まる', () => {
    for (const t of TEMPS) expect(t >= T_MIN && t <= T_MAX).toBe(true);
    for (const g of VAPORS) expect(g >= G_MIN && g <= G_MAX).toBe(true);
  });

  it('温度の色は、範囲の外でも端の色になる', () => {
    expect(tempColor(5)).toEqual([255, 158, 94]);
    expect(tempColor(-50)).toEqual([226, 120, 214]);
  });
});
