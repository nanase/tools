import { describe, expect, it } from 'vitest';
import { apsides, moonState } from '../src/lib/astro/moon';
import { jdToCal } from '../src/lib/astro/time';
import { FIXED, type OrbitLabel, placeOrbitLabel } from '../src/tools/moon/orbit-label';

type Box = Pick<OrbitLabel, 'l' | 'r' | 't' | 'b'>;
const hit = (a: Box, b: Box) => a.l < b.r + 5 && b.l < a.r + 5 && a.t < b.b && b.t < a.b;
const inside = (a: Box) => a.l >= 0 && a.r <= 300 && a.t >= 0 && a.b <= 300;

/** drawFigs と同じ点と文字で、W0 からの 32 日の近地点・遠地点の文字を置く */
function month(w0: number): OrbitLabel[] {
  const out: OrbitLabel[] = [];
  for (const a of apsides(w0, w0 + 32)) {
    const s = moonState(a.jd, null),
      r = (s.distGeo / 384400) * 110,
      e = (s.elong * Math.PI) / 180,
      c = jdToCal(a.jd);
    const name = `${a.kind === 'peri' ? '近地点' : '遠地点'} ${c.month}/${Math.floor(c.day)}`;
    out.push(placeOrbitLabel(150 + r * Math.cos(e), 150 - r * Math.sin(e), name, out));
  }
  return out;
}

describe('月の軌道の図の近地点・遠地点の文字', () => {
  it('10 年ぶんのどの月でも、図からはみ出さず、ほかの文字と重ならない', () => {
    const bad: string[] = [];
    for (let k = 0; k < 500; k++) {
      const w0 = 2461000.5 + k * 7.4,
        ls = month(w0);
      expect(ls.length).toBeGreaterThanOrEqual(2);
      ls.forEach((l, i) => {
        if (!inside(l)) bad.push(`${w0} はみ出し ${i}`);
        if ([...FIXED, ...ls.slice(0, i)].some((u) => hit(l, u))) bad.push(`${w0} 重なり ${i}`);
      });
    }
    expect(bad).toEqual([]);
  });
  it('余裕のある所では軌道の外側に置く', () => {
    expect(placeOrbitLabel(200, 50, '遠地点 1/2', []).anchor).toBe('start');
    expect(placeOrbitLabel(100, 250, '遠地点 1/2', []).anchor).toBe('end');
  });
});
