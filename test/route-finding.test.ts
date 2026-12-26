/** 経路探索の街のデータと、探し方ごとの結果 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/lib/num/rng';
import { FOUND, SMALL } from '../src/tools/route-finding/how';
import {
  connect,
  costOf,
  type Metric,
  mainGroup,
  type Network,
  nearNode,
  nearRoad,
  type RoadClass,
  stepNode,
} from '../src/tools/route-finding/network';
import { routeLine, Spread } from '../src/tools/route-finding/paint';
import { WEIGHT } from '../src/tools/route-finding/params';
import { carry, cut, PLACES, type PlaceJson, VIEW } from '../src/tools/route-finding/places';
import { estimate, METHODS, type Method, type Query, type Result, search } from '../src/tools/route-finding/search';
import { isLonger, describe as say, showCost, showExcess } from '../src/tools/route-finding/words';

const json = (v: string): PlaceJson =>
  JSON.parse(readFileSync(new URL(`../public/route-finding/${v}.json`, import.meta.url), 'utf8'));
const DATA = PLACES.map((place) => ({ place, data: json(place.v) }));
const TOWNS = DATA.flatMap(({ place, data }) =>
  Object.entries(VIEW).map(([view, [W, H]]) => ({ name: `${place.name}（${view}）`, town: cut(data, place, W, H) })),
);
const METRICS: Metric[] = ['dist', 'time'];

/** 一方通行と行き止まりが混ざる、でたらめな道路網 */
function random(seed: number, size = 14): Network {
  const r = mulberry32(seed),
    xs = Float64Array.from({ length: size }, () => r() * 1000),
    ys = Float64Array.from({ length: size }, () => r() * 1000);
  const roads = Array.from({ length: size * 2 }, () => {
    const a = Math.floor(r() * size),
      b = (a + 1 + Math.floor(r() * (size - 1))) % size,
      cls = Math.floor(r() * 3) as RoadClass;
    return {
      a,
      b,
      cls,
      one: r() < 0.4,
      mid: [],
      len: Math.hypot(xs[a] - xs[b], ys[a] - ys[b]) * (1 + r()),
      kmh: [30, 40, 50][cls],
    };
  });
  return connect({ W: 1000, H: 1000, xs, ys, roads });
}
/** 辺を何度も緩めて求めた最短（ベルマン–フォード法）。hops なら道の本数 */
function reference(n: Network, q: Query, hops = false): number {
  const d = new Float64Array(n.xs.length).fill(Infinity);
  d[q.start] = 0;
  for (let i = 0; i < n.xs.length; i++)
    n.roads.forEach((r, k) => {
      if (q.closed?.has(k)) return;
      const c = hops ? 1 : costOf(r, q.metric);
      d[r.b] = Math.min(d[r.b], d[r.a] + c);
      if (!r.one) d[r.a] = Math.min(d[r.a], d[r.b] + c);
    });
  return d[q.goal];
}
/** 出発点から目的地まで、一方通行と通行止めを守ってつながり、長さの和が合う */
function checkRoute(n: Network, r: Result, q: Query): void {
  expect(r.nodes[0]).toBe(q.start);
  expect(r.nodes.at(-1)).toBe(q.goal);
  let sum = 0;
  r.roads.forEach((k, i) => {
    const { a, b, one } = n.roads[k],
      from = r.nodes[i],
      to = r.nodes[i + 1];
    expect((a === from && b === to) || (!one && b === from && a === to)).toBe(true);
    expect(q.closed?.has(k) ?? false).toBe(false);
    sum += costOf(n.roads[k], q.metric);
  });
  expect(sum).toBeCloseTo(r.cost, 6);
}
const run = (n: Network, how: Method, q: Query): Result => search(n, how, q);

describe('街のデータ', () => {
  it('出典とライセンスを持つ', () => {
    for (const { data } of DATA) {
      expect(data.source).toBe('© OpenStreetMap contributors');
      expect(data.copyright).toBe('https://www.openstreetmap.org/copyright');
      expect(data.license).toMatch(/^ODbL 1\.0 https:\/\/opendatacommons\.org\//);
      expect(data.changes).not.toBe('');
      for (const [w, h] of Object.values(VIEW)) {
        expect(data.w).toBeGreaterThanOrEqual(w);
        expect(data.h).toBeGreaterThanOrEqual(h);
      }
    }
  });
  it.each(TOWNS)('$name: どの交差点も互いに行き来でき、道は直線距離より短くない', ({ town }) => {
    const { net } = town;
    expect(net.xs.length).toBeGreaterThan(1000);
    expect([...mainGroup(net.xs.length, net.roads)].every((v) => v === 1)).toBe(true);
    for (const r of net.roads)
      expect(r.len).toBeGreaterThanOrEqual(Math.hypot(net.xs[r.a] - net.xs[r.b], net.ys[r.a] - net.ys[r.b]));
    expect(Math.hypot(net.xs[town.start] - net.xs[town.goal], net.ys[town.start] - net.ys[town.goal])).toBeGreaterThan(
      1500,
    );
  });
  it.each(TOWNS)('$name: 初めの 2 地点で、A* 探索と双方向探索はダイクストラ法より調べる数が少ない', ({ town }) => {
    for (const metric of METRICS) {
      const q = { start: town.start, goal: town.goal, metric },
        all = run(town.net, 'dijkstra', q).order.length;
      expect(run(town.net, 'astar', q).order.length).toBeLessThan(all);
      expect(run(town.net, 'bi', q).order.length).toBeLessThan(all);
    }
  });
  it('初めの 2 地点で、最短にならない探し方がある', () => {
    for (const { town } of TOWNS) {
      const q = { start: town.start, goal: town.goal, metric: 'dist' } as const,
        best = run(town.net, 'dijkstra', q);
      expect(isLonger(run(town.net, 'greedy', q), best)).toBe(true);
      expect(isLonger(run(town.net, 'bfs', q), best)).toBe(true);
    }
  });
});

describe('探し方', () => {
  it.each(METRICS)('小さな道路網で、必ず最短になる 3 つは別の方法で求めた値と合う（%s）', (metric) => {
    let none = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const n = random(seed),
        q: Query = { start: 0, goal: 1 + (seed % 13), metric, closed: new Set([seed % 28]) },
        want = reference(n, q);
      if (want === Infinity) none++;
      for (const how of ['dijkstra', 'astar', 'bi'] as const) {
        const r = run(n, how, q);
        expect(r.found, `${how} ${seed}`).toBe(want < Infinity);
        if (!r.found) continue;
        expect(r.cost, `${how} ${seed}`).toBeCloseTo(want, 6);
        checkRoute(n, r, q);
      }
      const bfs = run(n, 'bfs', q),
        greedy = run(n, 'greedy', q);
      expect([bfs.found, greedy.found]).toEqual([want < Infinity, want < Infinity]);
      if (!bfs.found) continue;
      expect(bfs.roads.length, `bfs ${seed}`).toBe(reference(n, q, true));
      checkRoute(n, bfs, q);
      checkRoute(n, greedy, q);
    }
    expect(none).toBeGreaterThan(3);
  });
  it.each(TOWNS)('$name: A* 探索と双方向探索はダイクストラ法と同じ長さになる', ({ town }) => {
    const { net } = town,
      r = mulberry32(7),
      pick = (): number => Math.floor(r() * net.xs.length);
    for (let i = 0; i < 12; i++) {
      const q: Query = { start: pick(), goal: pick(), metric: METRICS[i % 2] },
        best = run(net, 'dijkstra', q);
      for (const how of ['astar', 'bi'] as const) {
        const got = run(net, how, q);
        expect(got.cost).toBeCloseTo(best.cost, 6);
        checkRoute(net, got, q);
      }
      for (const weight of [1.5, 2, WEIGHT.max]) {
        const got = run(net, 'astar', { ...q, weight });
        expect(got.cost).toBeLessThanOrEqual(best.cost * weight + 1e-6);
        expect(got.cost).toBeGreaterThanOrEqual(best.cost - 1e-6);
      }
    }
  });
  it('重み 0 の A* 探索は、ダイクストラ法と同じ順に確定する', () => {
    const { net, start, goal } = TOWNS[0].town,
      q = { start, goal, metric: 'dist' } as const;
    expect(run(net, 'astar', { ...q, weight: 0 }).order).toEqual(run(net, 'dijkstra', q).order);
  });
  it('ダイクストラ法は近い順に確定し、確定した長さは後から変わらない', () => {
    const { net, start, goal } = TOWNS[0].town,
      { order, reach } = run(net, 'dijkstra', { start, goal, metric: 'dist' });
    expect(new Set(order).size).toBe(order.length);
    for (let i = 1; i < reach.length; i++) expect(reach[i]).toBeGreaterThanOrEqual(reach[i - 1]);
  });
  it('見積もりは、道 1 本で道の長さより大きく減らない', () => {
    const { net, goal } = TOWNS[0].town;
    for (const metric of METRICS) {
      const h = estimate(net, metric, goal);
      expect(h(goal)).toBe(0);
      for (const r of net.roads) expect(Math.abs(h(r.a) - h(r.b))).toBeLessThanOrEqual(costOf(r, metric) + 1e-9);
    }
  });
  it('出発点のまわりをすべて通行止めにすると、道が見つからない', () => {
    const { net, start, goal } = TOWNS[0].town,
      closed = new Set(net.via.slice(net.head[start], net.head[start + 1]));
    for (const [how] of METHODS) {
      const r = run(net, how, { start, goal, metric: 'dist', closed });
      expect(r.found, how).toBe(false);
      expect(r.cost, how).toBe(Infinity);
      expect(routeLine(net, r), how).toEqual([]);
    }
  });
});

describe('地図の操作', () => {
  const { net } = TOWNS[0].town;
  it('交差点と道の真上を指すと、その交差点と道を選ぶ', () => {
    const v = 100,
      r = net.roads.findIndex((q) => q.mid.length > 0);
    expect(nearNode(net, net.xs[v] + 1, net.ys[v])).toBe(v);
    expect(nearRoad(net, net.roads[r].mid[0], net.roads[r].mid[1]).dist).toBeCloseTo(0, 6);
  });
  it('矢印キーは押した向きの交差点へ移り、端では動かない', () => {
    const v = TOWNS[0].town.start;
    expect(net.xs[stepNode(net, v, 1, 0)]).toBeGreaterThan(net.xs[v]);
    expect(net.ys[stepNode(net, v, 0, -1)]).toBeLessThan(net.ys[v]);
    const right = net.xs.indexOf(Math.max(...net.xs));
    expect(stepNode(net, right, 1, 0)).toBe(right);
  });
  it('矢印キーは、もう一方の印がある交差点を飛ばす', () => {
    const v = TOWNS[0].town.start,
      next = stepNode(net, v, 1, 0),
      over = stepNode(net, v, 1, 0, next);
    expect(over).not.toBe(next);
    expect(net.xs[over]).toBeGreaterThan(net.xs[v]);
  });
  it('候補の丸は、一方通行を逆走しないと行けない交差点には出さない', () => {
    const { start, goal } = TOWNS[0].town;
    for (const how of ['dijkstra', 'bi'] as const) {
      const r = run(net, how, { start, goal, metric: 'dist' }),
        g = new Proxy({}, { get: () => () => {}, set: () => true }) as CanvasRenderingContext2D,
        C = new Proxy({}, { get: () => '#000000' }) as never,
        spread = new Spread(g, g, { n: net, r, C, z: { k: 1, w: 1 }, closed: new Set(), far: 1 });
      spread.to(200);
      const done = [new Set<number>(), new Set<number>()];
      for (let i = 0; i < 200; i++) done[r.side[i]].add(r.order[i]);
      expect(spread.open.size).toBeGreaterThan(10);
      for (const u of spread.open) {
        const reachable = net.roads.some(
          ({ a, b, one }) =>
            (b === u && done[0].has(a)) ||
            (!one && a === u && done[0].has(b)) ||
            (a === u && done[1].has(b)) ||
            (!one && b === u && done[1].has(a)),
        );
        expect(reachable, `${how} ${u}`).toBe(true);
      }
    }
  });
  it('縦長と横長を替えても、2 つの印と通行止めが同じ所に残る', () => {
    const { place, data } = DATA[0],
      wide = cut(data, place, ...VIEW.wide),
      tall = cut(data, place, ...VIEW.tall),
      at = (t: typeof wide, v: number): number[] => [t.net.xs[v] + t.origin[0], t.net.ys[v] + t.origin[1]],
      goal = stepNode(wide.net, stepNode(wide.net, wide.goal, -1, 0), 0, -1),
      road = wide.net.via[wide.net.head[wide.start]],
      moved = carry({ ...wide, goal }, tall, new Set([road]));
    expect(goal).not.toBe(wide.goal);
    expect(at(tall, moved.start)).toEqual(at(wide, wide.start));
    expect(at(tall, moved.goal)).toEqual(at(wide, goal));
    expect(moved.closed.map((k) => tall.source[k])).toEqual([wide.source[road]]);
  });
  it('見つけた道の線は、逆向きにたどる道でも途切れない', () => {
    const { start, goal } = TOWNS[0].town,
      r = run(net, 'dijkstra', { start, goal, metric: 'dist' }),
      p = routeLine(net, r);
    let sum = 0;
    for (let i = 2; i < p.length; i += 2) sum += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    expect([p[0], p[1]]).toEqual([net.xs[start], net.ys[start]]);
    expect(p.slice(-2)).toEqual([net.xs[goal], net.ys[goal]]);
    expect(Math.abs(sum / r.cost - 1)).toBeLessThan(0.02);
  });
});

describe('画面の文と図', () => {
  it('重みと基準で、A* 探索の説明が替わる', () => {
    const all = [0, 0.5, 1, 2].map((w) => say('astar', 'dist', w));
    expect(new Set(all).size).toBe(4);
    expect(say('astar', 'dist', 1.5)).toContain('1.5 倍');
    expect(say('astar', 'time', 1)).not.toBe(all[2]);
  });
  it('長さ・時間・最短との差の書き方', () => {
    const at = (cost: number) => ({ cost, found: cost < Infinity }) as Result;
    expect(showCost(2476, 'dist')).toBe('2.48 km');
    expect(showCost(330, 'time')).toBe('5.5 分');
    expect(showCost(Infinity, 'dist')).toBe('—');
    expect(showExcess(at(1190), at(1000))).toBe('最短より 19.0 % 長い');
    expect(showExcess(at(1000.5), at(1000))).toBe('最短より 0.1 % 未満だけ長い');
    expect(showExcess(at(1000), at(1000))).toBe('');
    expect(showExcess(at(Infinity), at(Infinity))).toBe('');
  });
  it('しくみの小さな道路網は、図の説明のとおりに確定する', () => {
    for (const r of SMALL.roads)
      expect(r.len).toBeGreaterThanOrEqual(Math.hypot(SMALL.xs[r.a] - SMALL.xs[r.b], SMALL.ys[r.a] - SMALL.ys[r.b]));
    expect([...FOUND.order]).toEqual([0, 1, 2, 3, 4, 5]);
    expect(FOUND.nodes).toEqual([0, 2, 4, 5]);
    expect(FOUND.cost).toBe(21);
  });
});
