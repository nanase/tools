import { describe, expect, it } from 'vitest';
import { dynOf } from '../src/lib/music/expression';
import { VEL } from '../src/tools/piano/params';
import { hammerSpeed, playedSpeed, SPEEDS } from '../src/tools/piano/velocity';

const ALL = Array.from({ length: 127 }, (_, i) => i + 1);

describe('ベロシティとハンマーの速さ', () => {
  it('表には ppp から fff までの 8 つがこの順に並び、強いほど速い', () => {
    expect(SPEEDS.map(([v]) => dynOf(v))).toEqual(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff']);
    for (let i = 1; i < SPEEDS.length; i++) expect(SPEEDS[i][1]).toBeGreaterThanOrEqual(SPEEDS[i - 1][1]);
  });
  it('表の値を必ず通る', () => {
    for (const [v, s] of SPEEDS) expect(hammerSpeed(v)).toBeCloseTo(s, 9);
  });
  it('どのタッチでも、強いほど遅くならず、鍵盤の打鍵の範囲に収まる', () => {
    for (const t of ['light', 'std', 'heavy'] as const) {
      const s = ALL.map((v) => playedSpeed(v, t));
      for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThanOrEqual(s[i - 1]);
      expect(s[0]).toBeGreaterThanOrEqual(VEL.min);
      expect(s[126]).toBeLessThanOrEqual(VEL.max);
    }
  });
  it('MIDI 機器のタッチは、標準が表と同じで、軽いほど速く、重いほど遅い', () => {
    for (const v of ALL) {
      const std = playedSpeed(v, 'std');
      expect(std).toBeCloseTo(hammerSpeed(v), 9);
      expect(playedSpeed(v, 'light')).toBeGreaterThanOrEqual(std - 1e-9);
      expect(playedSpeed(v, 'heavy')).toBeLessThanOrEqual(std + 1e-9);
    }
    expect(playedSpeed(64, 'light')).toBeGreaterThan(playedSpeed(64, 'heavy') * 1.2);
  });
});
