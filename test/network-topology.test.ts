/** ネットワークトポロジーの計算: グラフの形、転送の規則、まとめて流す計算、図の中で動かす計算 */
import { describe, expect, it, vi } from 'vitest';
import { axisText, curveSvg, curveX, scatterSvg, split } from '../src/tools/network-topology/charts';
import { type Reply, Runner, work } from '../src/tools/network-topology/jobs';
import { type Fate, Live } from '../src/tools/network-topology/live';
import { cellValue, even, scaleMax, worst } from '../src/tools/network-topology/matrix';
import { Net } from '../src/tools/network-topology/net';
import { PRESETS, type PresetId, preset, SAME20 } from '../src/tools/network-topology/presets';
import { ALL, batch, type Cond, DEF, lossOf, pairStats, route } from '../src/tools/network-topology/sim';
import { hitsLegend } from '../src/tools/network-topology/view';

const diameter = (g: Net): number => Math.max(...g.dist.flatMap((d) => [...d]));
const degrees = (g: Net): number[] => [...new Set(g.adj.map((l) => l.length))];
/** 最も短い輪の長さ。エッジを 1 本切ったときの、両端の間の道のり + 1 の最小 */
const girth = (g: Net): number =>
  Math.min(
    ...g.edges.map((e) => {
      const h = new Net(
        g.n,
        [],
        g.pairs().filter(([a, b]) => a !== e.a || b !== e.b),
      );
      return h.dist[e.a][e.b] < 0 ? Number.POSITIVE_INFINITY : h.dist[e.a][e.b] + 1;
    }),
  );
const cond = (o: Partial<Cond> = {}): Cond => ({ ...DEF, ...o });
/** 0 − 1 − 2 − … とつないだ道 */
const chain = (n: number): Net =>
  new Net(
    n,
    Array.from({ length: n }, (_, i) => [i, 0]),
    Array.from({ length: n - 1 }, (_, i) => [i, i + 1] as const),
  );

describe('用意したグラフ', () => {
  it('どれもつながっていて、座標がノードの数だけある', () => {
    for (const id of PRESETS) {
      const g = preset(id);
      expect(g.connected, id).toBe(true);
      expect(g.pos.length, id).toBe(g.n);
      expect(g.pos.flat().every(Number.isFinite), id).toBe(true);
    }
    for (const id of SAME20) expect(preset(id).n, id).toBe(20);
  });
  /* ノード・エッジの数・次数・直径・内周は、よく知られた値 */
  it.each<[PresetId, number, number, number, number, number]>([
    ['cycle', 20, 20, 2, 10, 20],
    ['prism', 20, 30, 3, 6, 4],
    ['dodeca', 20, 30, 3, 5, 5],
    ['desargues', 20, 30, 3, 5, 6],
    ['complete', 20, 190, 19, 1, 3],
    ['petersen', 10, 15, 3, 2, 5],
    ['heawood', 14, 21, 3, 3, 6],
    ['hs', 50, 175, 7, 2, 5],
  ])('%s の形', (id, n, m, deg, diam, gir) => {
    const g = preset(id);
    expect([g.n, g.edges.length, degrees(g), diameter(g), girth(g)]).toEqual([n, m, [deg], diam, gir]);
  });
  it('ランダム正則はどのノードも 4 本', () => expect(degrees(preset('rand4'))).toEqual([4]));
  it('スモールワールドはつなぎ替えてもエッジの数を保つ', () => expect(preset('sw').edges.length).toBe(40));
  it('写しを編集しても元は変わらない', () => {
    preset('grid').add(0, 19);
    expect(preset('grid').edges.length).toBe(31);
  });
});

describe('エッジの編集', () => {
  it('同じ組と、両端が同じエッジは足さない', () => {
    const g = chain(3);
    expect([g.add(0, 1), g.add(1, 0), g.add(2, 2), g.add(2, 0)]).toEqual([false, false, false, true]);
    expect(g.edges.length).toBe(3);
    expect(g.dist[0][2]).toBe(1);
  });
  it('切ると距離が −1 になり、残りのエッジは同じ物のまま', () => {
    const g = chain(3),
      keep = g.edges[1];
    g.remove(g.edges[0]);
    expect(g.connected).toBe(false);
    expect(g.dist[0][2]).toBe(-1);
    expect(g.edges[0]).toBe(keep);
    expect(keep.i).toBe(0);
  });
  it('ほかのノードの上を通るエッジは曲げ、端はノードに着く', () => {
    const g = chain(3);
    g.add(0, 2);
    const e = g.find(0, 2);
    if (!e) throw new Error('エッジがない');
    expect(e.h).toBeGreaterThan(0);
    expect(g.on(e, 0)).toEqual([0, 0]);
    expect(g.on(e, 1)[0]).toBeCloseTo(2);
    expect(Math.abs(g.on(e, 0.5)[1])).toBeGreaterThan(0.1);
  });
});

describe('隣の選び方', () => {
  const up = (): boolean => true,
    first = (): number => 0;
  it('範囲の中なら宛先に近い隣へ送る', () => {
    const g = chain(5);
    for (const r of [0, 0.5, 0.99])
      expect(route(g, cond({ k: 2 }), 2, 3, 4, up, () => r)).toMatchObject({ v: 3, why: 'near' });
  });
  it('範囲の外ならランダムに選び、直前のノードへは戻さない', () => {
    const g = chain(5);
    for (const r of [0, 0.99])
      expect(route(g, cond({ k: 1 }), 2, 1, 4, up, () => r)).toMatchObject({ v: 3, why: 'far' });
    expect(route(g, cond({ k: 0 }), 0, 1, 4, up, first)).toMatchObject({ v: 1, why: 'far' });
  });
  it('検知できるなら故障した隣を避け、できなければ送る', () => {
    const g = chain(5),
      down3 = (v: number): boolean => v !== 3;
    expect(route(g, cond({ k: 2 }), 2, -1, 4, down3, first)).toMatchObject({ v: 1, why: 'detour' });
    expect(route(g, cond({ k: 2, detect: false }), 2, -1, 4, down3, first)).toMatchObject({ v: 3 });
    expect(route(g, cond(), 0, -1, 4, () => false, first)).toBeNull();
  });
});

describe('まとめて流す計算', () => {
  const calm = { pn: 0, pe: 0 };
  it('故障がなく全体を知っていれば、最短の道のりで全部届く', () => {
    const g = preset('grid'),
      s = batch(g, cond({ ...calm, k: ALL, ttl: 40 }), 20_000, 1),
      mean = g.dist.reduce((a, d) => a + d.reduce((x, y) => x + y, 0), 0) / (20 * 19);
    expect(s.loss).toBe(0);
    expect(s.hops).toBeCloseTo(mean, 1);
    expect(s.know).toBe(19);
  });
  it('TTL が t なら、t + 1 ホップ先まで届く', () => {
    const g = chain(4),
      s = (ttl: number): number => batch(g, cond({ ...calm, k: ALL, ttl }), 20_000, 1).loss;
    expect(s(2)).toBe(0);
    /* 3 ホップの組は 12 組のうち 2 組 */
    expect(s(1)).toBeCloseTo(2 / 12, 1);
  });
  it('内訳の合計が消失率になり、同じ種なら同じ結果になる', () => {
    const run = () => batch(preset('sf'), cond({ pe: 0.05, detect: false }), 20_000, 7),
      s = run();
    expect(s.lt + s.lf + s.ld).toBeCloseTo(s.loss, 12);
    expect(run()).toEqual(s);
  });
  it('分かれたグラフでは、届かない組を経路なしに数える', () => {
    const g = chain(4);
    g.remove(g.edges[1]);
    /* 12 組のうち 8 組が別のかたまりの間 */
    expect(batch(g, cond(calm), 20_000, 1).ld).toBeCloseTo(8 / 12, 1);
  });
  it('検知しないときの故障は、隣のノードの故障率になる', () => {
    const s = batch(preset('complete'), cond({ pn: 0.1, k: 1, detect: false }), 50_000, 3);
    expect(s.loss).toBeGreaterThan(0.08);
    expect(s.loss).toBeLessThan(0.12);
  });
  it('手で故障させたノードには届かない', () => {
    const g = preset('complete'),
      p = pairStats(20);
    batch(g, cond(calm), 40_000, 1, { n: [3], e: [] }, p);
    for (let s = 0; s < 20; s++) expect(p.ok[s * 20 + 3]).toBe(0);
    for (let d = 0; d < 20; d++) expect(p.sent[3 * 20 + d]).toBe(0);
    expect(batch(g, cond(calm), 1000, 1, { n: g.pos.map((_, i) => i), e: [] }).sent).toBe(0);
  });
  it('多くのパケットを流しても、行列の切り詰めで数が変わらない', () => {
    const p = pairStats(20),
      s = batch(preset('cycle'), cond(calm), 30_000, 2, undefined, p);
    expect(s.sent).toBe(30_000);
    expect(p.sent.reduce((a, b) => a + b, 0)).toBe(30_000);
    expect(p.ok.reduce((a, b) => a + b, 0)).toBeCloseTo((1 - s.loss) * 30_000, 6);
  });
});

describe('図の中で動かす計算', () => {
  /* 2 つに分けた格子（縦の 1 列を切る）も入れ、経路なしの数え方まで確かめる */
  const halves = preset('grid');
  for (const y of [0, 5, 10, 15]) {
    const e = halves.find(y + 1, y + 2);
    if (e) halves.remove(e);
  }
  /* 星は中心の故障の回数で揺れ、1 つの種では標準偏差が 0.01 を超えるので、3 つの種を合わせる */
  it.each<[string, Net, Partial<Cond>]>([
    ['格子', preset('grid'), {}],
    ['スター', preset('star'), {}],
    ['検知なし・エッジの故障あり', preset('dodeca'), { detect: false, pe: 0.05 }],
    ['2 つに分けた格子', halves, { pn: 0 }],
  ])('まとめて流す計算と、消失率と内訳が合う: %s', (_, g, o) => {
    const n: Record<Fate, number> = { ok: 0, lt: 0, lf: 0, ld: 0 };
    for (const seed of [1, 2, 3]) {
      const live = new Live(g, cond(o), seed);
      for (let i = 0; i < 12_000; i++) {
        const t = live.t;
        live.step(1);
        for (const m of live.marks) if (m.t > t) n[m.k]++;
      }
    }
    const all = n.ok + n.lt + n.lf + n.ld,
      s = batch(g, cond(o), 100_000, 5);
    for (const k of ['lt', 'lf', 'ld'] as const) expect(Math.abs(n[k] / all - s[k]), k).toBeLessThan(0.02);
  });
  it('まとめて復旧させると、手で故障させたものがなくなる', () => {
    const g = preset('grid'),
      live = new Live(g, cond({ pn: 0 }), 3);
    live.toggleNode(4);
    live.toggleEdge(g.edges[2]);
    expect(live.forced).toBe(true);
    live.restore();
    expect([live.forced, live.upN(4), live.upE(g.edges[2])]).toEqual([false, true, true]);
  });
  it('発生の間隔は、発生率どおりの平均になる', () => {
    const live = new Live(preset('grid'), cond({ pn: 0, rate: 0.1 }), 3);
    for (let i = 0; i < 3000; i++) live.step(1);
    const gen = live.nodes.reduce((a, s) => a + s.gen, 0);
    expect(gen / (3000 * 20)).toBeCloseTo(0.1, 2);
  });
  it('エッジを切ると、その上のパケットは消える', () => {
    const g = preset('grid'),
      live = new Live(g, cond(), 3);
    live.step(8.5);
    const e = live.packets[0].e;
    g.remove(e);
    live.edited();
    expect(live.packets.some((p) => p.e === e)).toBe(false);
    expect(live.links.has(e)).toBe(false);
    expect(live.links.size).toBe(g.edges.length);
  });
  it('手で故障させたノードは、復旧させるまで動かない', () => {
    const live = new Live(preset('grid'), cond({ pn: 0 }), 3);
    live.toggleNode(4);
    live.step(200);
    expect(live.upN(4)).toBe(false);
    expect(live.nodes[4].gen).toBe(0);
    live.toggleNode(4);
    expect(live.upN(4)).toBe(true);
    expect(live.forced).toBe(false);
  });
});

describe('消失の内訳', () => {
  it('つながっていない組は経路なし、遠回りした後は故障', () => {
    const g = chain(4);
    g.remove(g.edges[1]);
    expect([lossOf(g, 0, 3, true), lossOf(g, 0, 1, true), lossOf(g, 0, 1, false)]).toEqual(['ld', 'lf', 'lt']);
  });
  it('丸めた内訳の合計は、丸めた消失率と合う', () => {
    expect(split(0.1044, [0.0526, 0.0518, 0])).toEqual([5.2, 5.2, 0]);
    expect(split(0, [0, 0, 0])).toEqual([0, 0, 0]);
  });
});

describe('裏の計算とグラフの絵', () => {
  it('止めた計算の答えは届かない', () => {
    vi.useFakeTimers();
    const r = new Runner(() => {
        throw new Error('Worker なし');
      }),
      nets = [{ id: 'a', n: 3, pairs: chain(3).pairs() }],
      got: string[] = [],
      job = { job: 'curve', nets, c: cond(), packets: 100, axis: 'k', xs: [0, 1, ALL] } as const,
      on = (s: string) => (x: Reply) => got.push(s + (x.job === 'curve' ? x.x : ''));
    r.run('p', { ...job }, on('a'));
    vi.advanceTimersByTime(20);
    r.run('p', { ...job }, on('b'));
    vi.advanceTimersByTime(20);
    r.stop('p');
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();
    expect(got).toEqual(['a0', 'b0']);
  });
  it('依頼ごとに、グラフと条件の数だけ答えが出る', () => {
    const nets = [{ id: 'a', n: 3, pairs: chain(3).pairs() }],
      c = cond();
    expect([...work({ job: 'stats', nets, c, packets: 100 })]).toHaveLength(1);
    expect(
      [...work({ job: 'curve', nets, c, packets: 100, axis: 'k', xs: [0, 1, ALL] })].map(
        (r) => r.job === 'curve' && r.x,
      ),
    ).toEqual([0, 1, ALL]);
    expect([...work({ job: 'pair', nets, c, packets: 100 })][0]).toMatchObject({ job: 'pair', n: 3 });
  });
  it('組の表: 送っていない組は値なし、最も届きにくい組を選ぶ', () => {
    const p = pairStats(3);
    p.sent[1] = 10;
    p.ok[1] = 5;
    p.hops[1] = 10;
    p.sent[5] = 10;
    expect([cellValue(p, 0, 'loss'), cellValue(p, 1, 'loss'), cellValue(p, 1, 'hop'), cellValue(p, 5, 'hop')]).toEqual([
      null,
      0.5,
      2,
      null,
    ]);
    expect(worst(p, 3)).toEqual({ cell: [1, 2], loss: 1 });
    expect([scaleMax(p, 'loss'), scaleMax(p, 'hop')]).toEqual([1, 2]);
    expect(even(p, 3, 1)).toBe(false);
  });
  it('組の表: 対称なグラフは差なし、格子は差ありとみなす', () => {
    const f = (id: PresetId): boolean => {
      const g = preset(id),
        p = pairStats(g.n);
      batch(g, cond(), 200_000, 9, undefined, p);
      return even(p, g.n, worst(p, g.n).loss);
    };
    expect([f('complete'), f('grid'), f('cycle')]).toEqual([true, false, false]);
  });
  it('絵に NaN が入らない（エッジ 1 本、消失率 0・1、点が 1 つ）', () => {
    const dots = [
      { id: '', name: '編集中', m: 1, loss: 0, me: true },
      { id: 'star', name: 'スター', m: 19, loss: 1 },
    ];
    const svg = [
      scatterSvg(300, dots, []),
      scatterSvg(300, [], []),
      ...(['ttl', 'pn', 'k'] as const).map((ax) =>
        curveSvg(300, ax, [{ name: 'スター', p: new Map() }], { x: 0, loss: 0 }, null),
      ),
    ].join('');
    expect(svg).not.toMatch(/NaN|Infinity|undefined/);
  });
  it('横軸は値の順に並ぶ', () => {
    const X = curveX(400, 'k');
    expect([0, 1, 2, 3, ALL].map(X)).toEqual([...[0, 1, 2, 3, ALL].map(X)].sort((a, b) => a - b));
    expect([axisText('k', ALL), axisText('pn', 0.15), axisText('ttl', 12)]).toEqual(['全体', '15%', '12']);
  });
});

describe('左上の消失率と凡例をよける', () => {
  const WIDTHS = [740, 766, 800, 900, 1146];
  it('幅 800 px 前後の格子は重なり、消失率の右に置くと離れる', () => {
    for (const w of [740, 766, 800, 900])
      expect(hitsLegend(preset('grid'), w, 660, [52, 60, 222, 60]), `${w}`).toBe(true);
    for (const id of PRESETS)
      for (const w of WIDTHS)
        for (const b of [222, 84]) expect(hitsLegend(preset(id), w, 660, [52, 60, b, 222]), `${id} ${w}`).toBe(false);
  });
  it('重ならないグラフは動かさない', () => {
    for (const id of PRESETS)
      if (id !== 'grid')
        for (const w of WIDTHS) expect(hitsLegend(preset(id), w, 660, [52, 60, 222, 60]), `${id} ${w}`).toBe(false);
    expect(hitsLegend(preset('grid'), 1146, 660, [52, 60, 222, 60])).toBe(false);
  });
});
