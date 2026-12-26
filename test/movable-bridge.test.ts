/** 可動橋の動き: どの橋でも、人と車が渡り終えてから開き、船が橋に当たらないこと */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Bridge } from '../src/tools/movable-bridge/bridge';
import { GROUPS, INFOS, infoOf, LOAD } from '../src/tools/movable-bridge/catalog';
import { Ferry } from '../src/tools/movable-bridge/ferry';
import { LAND } from '../src/tools/movable-bridge/land';
import { AREAS, pins, tall } from '../src/tools/movable-bridge/map';
import { apply, type M4, type V3 } from '../src/tools/movable-bridge/math';
import { FL, type Mesh } from '../src/tools/movable-bridge/mesh';
import type { Sim } from '../src/tools/movable-bridge/sim';
import { simOf } from '../src/tools/movable-bridge/stage';

const DT = 0.05;
/** 開き具合の刻みの数 */
const N = 20;

/** 三角形の頂点と、辺の中点 */
function points(d: Float32Array, out: V3[] = []): V3[] {
  const at = (i: number): V3 => [d[i], d[i + 1], d[i + 2]],
    mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  for (let i = 0; i + 2 * FL < d.length; i += 3 * FL) {
    const [a, b, c] = [at(i), at(i + FL), at(i + 2 * FL)];
    out.push(a, b, c, mid(a, b), mid(b, c), mid(c, a));
  }
  return out;
}
interface Hull {
  len: number;
  wid: number;
  top: number;
}
type Span = readonly [number, number] | null;
/** 船の通り道に入る点の、水路に沿った範囲 */
function span(
  list: readonly { p: readonly V3[]; m?: M4 }[],
  x: number,
  hull: Hull,
  floor: number,
  reach = Infinity,
): Span {
  let a = Infinity,
    b = -Infinity;
  for (const { p, m } of list)
    for (const q of p) {
      const [u, v, w] = m ? apply(m, q) : q;
      if (Math.abs(v) > reach || Math.abs(u - x) > hull.wid / 2 + 0.3 || w < floor || w > hull.top + 0.3) continue;
      a = Math.min(a, v);
      b = Math.max(b, v);
    }
  return a > b ? null : [a, b];
}
const posed = (b: Bridge): ((o: number) => { p: readonly V3[]; m: M4 }[]) => {
  const q = b.build(),
    s = simOf(b),
    pts = Object.fromEntries(Object.entries(q.parts).map(([k, m]: [string, Mesh]) => [k, points(m.d)]));
  return (o) => {
    s.openness = o;
    s.gate = o > 0 ? 1 : 0;
    s.phase = o > 0 && o < 1 ? 'open' : o ? 'pass' : 'free';
    return Object.entries(q.pose(o, s)).flatMap(([k, ms]) => ms.map((m) => ({ p: pts[k], m })));
  };
};
/** 船を呼び、通り終えてふだんに戻るまで進める。渡り終えるのを待つ長さは、ページと同じ所で省く */
function round(s: Sim, kind: number, each: (s: Sim, t: number) => void): void {
  s.auto = false;
  while (!s.ready) s.step(DT);
  s.call(kind);
  let cut = false;
  for (let n = 0; n < 8000; n++) {
    s.step(DT);
    if (s.phase === 'clear' && !cut && s.t > 5 && s.remain() > 2.5) {
      s.skip();
      cut = true;
    }
    each(s, n * DT);
    if (n > 100 && s.ready) return;
  }
  throw new Error(`終わらない: ${s.phase}`);
}

describe.each(INFOS.map((b) => b.id))('%s', (id) => {
  it('人と車が渡り終えてから開き、どの船も橋に当たらない', async () => {
    const b = await LOAD[id](),
      hulls = b.ships(),
      x = b.shipX ?? 0,
      parts = posed(b),
      fixed = b.build().still;
    expect(hulls.length).toBe(b.spec.ships.length);
    hulls.forEach((h, k) => {
      expect(h.len).toBeCloseTo(b.spec.ships[k].len, 0);
      /* 動かない部分は、水の上で通り道に入らない */
      expect(span([{ p: points(fixed.sh, points(fixed.d)) }], x, h, 0.15, b.spec.shipFar + h.len)).toBeNull();
      const room = Array.from({ length: N + 1 }, (_, i) => span(parts(i / N), x, h, -2));
      /* 閉じた橋は、台が高い所を通る橋のほかは通り道をふさぐ */
      expect(room[0] === null).toBe('dock' in b.spec);
      let hit = 0,
        left = 0,
        jump = 0,
        o = -1,
        start = -1;
      round(simOf(b), k, (s, t) => {
        const r = room[Math.round(s.openness * N)],
          y = s.boat?.y;
        if (r && y !== undefined && y + h.len / 2 > r[0] - 1 && y - h.len / 2 < r[1] + 1) hit++;
        if (s instanceof Ferry) left += s.riding ? s.stray() : 0;
        else if (s.phase === 'open' || s.phase === 'pass' || s.phase === 'close')
          left += s.movers.filter((m) => Math.abs(m.s) - m.len / 2 < b.spec.gate).length;
        if (o >= 0) jump = Math.max(jump, Math.abs(s.openness - o) / DT);
        o = s.openness;
        if (start < 0 && s.phase === (s instanceof Ferry ? 'clear' : 'open')) start = t;
      });
      expect({ hit, left }).toEqual({ hit: 0, left: 0 });
      /* 船を呼んでから 15 秒以内に動き出し、途中で急に速くならない */
      expect(start).toBeGreaterThan(0);
      expect(start).toBeLessThan(15);
      expect(jump * Math.min(b.spec.open, b.spec.close)).toBeLessThan(2.1);
    });
  }, 30_000);
  it('続けて呼んでも、動き出した人や車を橋へ乗せたまま開かない', async () => {
    const b = await LOAD[id](),
      s = simOf(b);
    let left = 0,
      late = 0,
      n = 0;
    for (let k = 0; k < 12; k++) {
      n = 0;
      round(s, k % Math.max(1, b.spec.ships.length), (_, t) => {
        if (s instanceof Ferry) return;
        if (s.phase === 'open' || s.phase === 'pass' || s.phase === 'close')
          left += s.movers.filter((m) => Math.abs(m.s) - m.len / 2 < b.spec.gate).length;
        if (!n && s.phase === 'open') n = t;
      });
      late = Math.max(late, n);
    }
    expect(left).toBe(0);
    expect(late).toBeLessThan(15);
  }, 30_000);
});

it('船を通さない橋は、人が渡り終えてから動いて元へ戻る', async () => {
  const b = await LOAD.rolling();
  let top = 0,
    left = 0;
  round(simOf(b), 0, (s) => {
    top = Math.max(top, s.openness);
    if (s.phase === 'open' || s.phase === 'pass' || s.phase === 'close')
      left += s.movers.filter((m) => Math.abs(m.s) - m.len / 2 < b.spec.gate).length;
  });
  expect(top).toBe(1);
  expect(left).toBe(0);
});

it('人と車を乗せて渡る橋は、乗っていない人と車を台の道へ入れずに両岸を行き来する', async () => {
  const s = simOf(await LOAD.vizcaya()) as Ferry;
  s.auto = false;
  let [a, z, left, most] = [1, 0, 0, 0];
  for (let n = 0; n < 4000; n++) {
    s.step(DT);
    [a, z] = [Math.min(a, s.openness), Math.max(z, s.openness)];
    if (!s.riding) continue;
    left += s.stray();
    most = Math.max(most, s.movers.filter((m) => Math.abs(m.s) < s.spec.gate).length);
  }
  expect([a, z, left]).toEqual([0, 1, 0]);
  expect(most).toBeGreaterThan(2);
});

describe('一覧と地図', () => {
  it('どの橋も、一覧の絵・形・地図の点を 1 つずつ持つ', () => {
    expect(INFOS.map((b) => b.id).sort()).toEqual(Object.keys(LOAD).sort());
    expect(GROUPS.flatMap((g) => g.list)).toHaveLength(14);
    for (const b of INFOS) expect(existsSync(`public/movable-bridge/${b.id}.webp`), b.id).toBe(true);
    expect(AREAS.flatMap((a) => pins(a, 0.05).map((p) => p.b.id)).sort(), 'どちらか 1 枚の地図に入る').toEqual(
      INFOS.map((b) => b.id).sort(),
    );
  });
  it('地図の点は重ならず、地図からはみ出さない', () => {
    for (const a of AREAS) {
      const gap = a.id === 'europe' ? 0.088 : 0.1,
        list = pins(a, gap);
      expect(LAND[a.id].length).toBeGreaterThan(1000);
      for (const [i, p] of list.entries()) {
        expect(p.put[0]).toBeGreaterThan(0.02);
        expect(p.put[0]).toBeLessThan(0.98);
        expect(p.put[1]).toBeGreaterThan(0.02);
        expect(p.put[1]).toBeLessThan(tall(a) - 0.02);
        for (const q of list.slice(i + 1))
          expect(Math.hypot(p.put[0] - q.put[0], p.put[1] - q.put[1])).toBeGreaterThan(gap * 0.98);
      }
    }
  });
  it('今は動かない橋は、そのことを現在の欄に書く', () => {
    for (const id of ['rolling', 'hoern'] as const) expect(infoOf(id).now).toBe('no');
  });
});
