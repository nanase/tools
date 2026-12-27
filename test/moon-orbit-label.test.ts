import { describe, expect, it } from 'vitest';
import { apsides, moonState } from '../src/lib/astro/moon';
import { jdToCal } from '../src/lib/astro/time';
import { fixedBoxes, moonBox, type OrbitLabel, placeMoonName, placeOrbitLabel } from '../src/tools/moon/orbit-label';

type Box = Pick<OrbitLabel, 'l' | 'r' | 't' | 'b'>;
const hit = (a: Box, b: Box) => a.l < b.r + 5 && b.l < a.r + 5 && a.t < b.b && b.t < a.b;
const touch = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const inside = (a: Box) => a.l >= 0 && a.r <= 300 && a.t >= 0 && a.b <= 300;
/** 月の丸（半径 9）と文字の四角の、最も近い所の間 */
const gap = ([x, y]: readonly [number, number], b: Box) =>
  Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b)) - 9;

/** drawFigs と同じ、軌道の図の上の月の位置 */
const at = (jd: number): [number, number] => {
  const s = moonState(jd, null),
    r = (s.distGeo / 384400) * 110,
    e = (s.elong * Math.PI) / 180;
  return [150 + r * Math.cos(e), 150 - r * Math.sin(e)];
};
/** W0 からの 32 日の近地点・遠地点の点と文字 */
const marks = (w0: number) =>
  apsides(w0, w0 + 32).map((a) => {
    const c = jdToCal(a.jd);
    return { p: at(a.jd), name: `${a.kind === 'peri' ? '近地点' : '遠地点'} ${c.month}/${Math.floor(c.day)}` };
  });
/** drawFigs と同じ順で文字を置く */
function month(ms: ReturnType<typeof marks>, [mx, my]: [number, number]) {
  const fixed = fixedBoxes(mx, my),
    moon = placeMoonName(mx, my, fixed),
    aps: OrbitLabel[] = [];
  for (const m of ms) aps.push(placeOrbitLabel(...m.p, m.name, [...fixed, ...aps, moonBox(mx, my), moon]));
  return { fixed, aps, moon };
}

describe('月の軌道の図の文字', () => {
  it('10 年ぶんのどの月のどの日でも、図からはみ出さず、ほかの文字・月の丸・横の軸に重ならない', {
    timeout: 60_000,
  }, () => {
    const bad: string[] = [];
    for (let k = 0; k < 500; k++) {
      const w0 = 2461000.5 + k * 7.4,
        ms = marks(w0);
      expect(ms.length).toBeGreaterThanOrEqual(2);
      for (let d = 0; d < 30; d += 1.3) {
        const m = at(w0 + d),
          { fixed, aps, moon } = month(ms, m),
          where = `${w0} + ${d.toFixed(1)}`;
        aps.forEach((l, i) => {
          if (!inside(l)) bad.push(`${where} はみ出し ${i}`);
          if (l.y > 147 && l.y < 161) bad.push(`${where} 横の軸 ${i}`);
          if ([...fixed, ...aps.slice(0, i)].some((u) => hit(l, u))) bad.push(`${where} 重なり ${i}`);
        });
        /* 矢印（最後の 1 つ）は文字ではないので除く */
        [...fixed.slice(0, -1), ...aps].forEach((l, i) => {
          if (gap(m, l) < 1) bad.push(`${where} 月の丸 ${i} ${gap(m, l).toFixed(1)}`);
        });
        if (!inside(moon) || [...fixed, ...aps].some((l) => touch(l, moon))) bad.push(`${where} 月の名前`);
      }
    }
    expect(bad.length, bad.slice(0, 20).join('\n')).toBe(0);
  });
  it('余裕のある所では軌道の外側に置く', () => {
    expect(placeOrbitLabel(200, 50, '遠地点 1/2', []).anchor).toBe('start');
    expect(placeOrbitLabel(100, 250, '遠地点 1/2', []).anchor).toBe('end');
  });
});
