/** lib/plot/scope-axis.ts: 周波数特性の表示窓の縦軸 */
import { describe, expect, it } from 'vitest';
import { clampY, dbLabels, phaseLabels } from '../../src/lib/plot/scope-axis';
import { DV, SH, SW } from '../../src/lib/ui/scope';

describe('clampY', () => {
  it('窓の中はそのまま、外は窓のすぐ外（1 div 外）に置く', () => {
    expect(clampY(100, SH)).toBe(100);
    expect(clampY(-1e9, SH)).toBe(-DV);
    expect(clampY(1e9, SH)).toBe(SH + DV);
    expect(clampY(-DV, SH)).toBe(-DV);
  });

  it('NaN は窓のすぐ下、窓の高さが違えばそれに従う', () => {
    expect(clampY(Number.NaN, SH)).toBe(SH + DV);
    expect(clampY(Number.NaN, 160)).toBe(160 + DV);
    expect(clampY(1e9, 160)).toBe(160 + DV);
  });
});

describe('dbLabels', () => {
  it('下端 B から 1 div あたり dv ずつ、下から 7 本', () => {
    const t = dbLabels(-60, 10);
    const m = [...t.matchAll(/<text x="-10" y="(\d+)" text-anchor="end">([^<]*)<\/text>/g)];
    expect(m.map((x) => x[2])).toEqual(['−60', '−50', '−40', '−30', '−20', '−10', '0']);
    expect(m.map((x) => Number(x[1]))).toEqual([244, 204, 164, 124, 84, 44, 4]);
  });

  it('有効数字 4 桁', () => {
    expect(dbLabels(-3.123456, 1.111111)).toContain('>−3.123<');
  });
});

describe('phaseLabels', () => {
  it('−180 … 180° を 60° ごと、右の縁に 7 本', () => {
    const m = [...phaseLabels().matchAll(/<text class="p2" x="(\d+)" y="(\d+)">([^<]*)<\/text>/g)];
    expect(m.map((x) => x[3])).toEqual(['−180', '−120', '−60', '0', '60', '120', '180']);
    expect(m.every((x) => Number(x[1]) === SW + 11)).toBe(true);
    expect(m.map((x) => Number(x[2]))).toEqual([244, 204, 164, 124, 84, 44, 4]);
  });
});
