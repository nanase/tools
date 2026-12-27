import { describe, expect, it } from 'vitest';
import { GROUPS, legendItems, rgb, second } from '../src/tools/nuclide-chart/colors';
import { type Row, Table } from '../src/tools/nuclide-chart/data';
import {
  bateman,
  chainFor,
  graph,
  populations,
  qValue,
  seedAtoms,
  summary,
  TimeAxis,
} from '../src/tools/nuclide-chart/decay';
import { detailHtml } from '../src/tools/nuclide-chart/detail';
import { dur, elab, hl, hlS, mname, mshort, name, pct, share, sym } from '../src/tools/nuclide-chart/format';
import ROWS from '../src/tools/nuclide-chart/nuclides.json';
import { layoutRoute } from '../src/tools/nuclide-chart/route';
import { PRESETS, search } from '../src/tools/nuclide-chart/search';

const T = new Table(ROWS as unknown as Row[]);
const at = (z: number, n: number) => {
  const r = T.at(z, n);
  if (!r) throw new Error(`no ${z},${n}`);
  return r;
};
const DAY = 86400;

describe('核種の表', () => {
  it('NUBASE2020 の基底状態 3,558 核種で、安定は 253', () => {
    expect(T.list).toHaveLength(3558);
    expect(T.list.filter((r) => r.k === 'S')).toHaveLength(253);
  });

  it('分岐の割合の合計は 1', () => {
    for (const r of T.list) {
      if (!r.br.length) continue;
      const s = r.br.reduce((a, b) => a + b.p, 0);
      expect(Math.abs(s - 1), `${r.sy}${r.a}`).toBeLessThan(2e-3);
    }
  });

  it('白金 182 とホルミウム 164 は IAEA の割合', () => {
    expect(at(78, 104).br.map((b) => [b.m, b.p])).toEqual([
      ['B+', 0.9996],
      ['A', 0.00038],
    ]);
    expect(at(67, 97).br.map((b) => [b.m, b.p])).toEqual([
      ['B+', 0.6],
      ['B-', 0.4],
    ]);
  });

  it('ビスマス 212 は β⁻ 64.06 %・α 35.94 %', () => {
    const r = at(83, 129);
    expect(r.br.map((b) => b.m).slice(0, 2)).toEqual(['B-', 'A']);
    expect(r.raw.slice(0, 2)).toEqual([
      ['B-', '=', 64.06],
      ['A', '=', 35.94],
    ]);
    /* β⁻ の 64.06 % には β⁻α（0.014 %）が含まれるので、分岐では引く */
    expect(r.br[0].p).toBeCloseTo(0.6405, 4);
    expect(r.br[1].p).toBeCloseTo(0.3594, 4);
  });

  it('フェルミウム 256 は自発核分裂 91.9 %', () => {
    const r = at(100, 156);
    expect(r.br[0].m).toBe('SF');
    expect(r.br[0].p).toBeCloseTo(0.919, 3);
    expect(r.g).toBe('F');
  });

  it('β 遅発核分裂は β⁺ の内訳として引き、下限の値は仮定にする（アメリシウム 230・タリウム 178）', () => {
    expect(at(95, 135).br.map((b) => [b.m, b.p, b.g])).toEqual([
      ['B+', 0.7, true],
      ['B+SF', 0.3, true],
    ]);
    expect(at(81, 97).br.map((b) => [b.m, b.p, b.g])).toEqual([
      ['A', 0.62, false],
      ['B+', 0.3785, false],
      ['B+SF', 0.0015, false],
    ]);
    expect(graph(T, at(95, 135)).by.get(at(95, 135))?.fission).toBeCloseTo(0.3, 6);
  });

  it('表の割合の過不足は仮定にする（亜鉛 54 は不足分、ホルミウム 151 は比例で縮める）', () => {
    expect(at(30, 24).br.map((b) => [b.m, b.p, b.g])).toEqual([
      ['2p', 0.87, false],
      ['?', 0.13, true],
    ]);
    expect(at(67, 84).br.map((b) => [b.m, b.p, b.g])).toEqual([
      ['B+', 0.8, true],
      ['A', 0.2, true],
    ]);
    expect(at(14, 27).br.every((b) => b.g)).toBe(true);
  });

  it('電子捕獲だけの核種は EC のまま（ベリリウム 7）', () => {
    expect(at(4, 3).br.map((b) => b.m)).toEqual(['EC']);
    expect(T.child(at(4, 3), 'EC')).toBe(at(3, 4));
  });

  it('アクチニウム 227 の発見年は 1911 年に補正', () => {
    expect(at(89, 138).y).toBe(1911);
    expect(T.list.every((r) => r.y == null || r.y >= 1896 || r.k === 'S')).toBe(true);
  });

  it('核異性体は表の状態の記号が p の状態も持つ（スカンジウム 44 の 58.61 時間）', () => {
    expect(at(21, 23).iso.map((i) => [i[0], i[3]])).toContainEqual(['p', '58.61 h']);
  });

  it('核子あたりの結合エネルギーは鉄 56・ニッケル 62 の付近で最大', () => {
    const best = T.list.filter((r) => r.be != null).sort((a, b) => (b.be ?? 0) - (a.be ?? 0))[0];
    expect(best.sy + best.a).toBe('Ni62');
    expect(at(26, 30).be).toBeCloseTo(8.79, 2);
  });

  it('魔法数の線の範囲', () => {
    expect(T.rangeZ[82][0]).toBeLessThan(100);
    expect(T.rangeN[126][1]).toBeGreaterThan(90);
  });
});

describe('書式', () => {
  it('半減期', () => {
    expect(hl(at(92, 146))).toBe('44.63 億年');
    expect(hl(at(86, 136))).toBe('3.821 日');
    expect(hl(at(6, 8))).toBe('5700 年');
    expect(hl(at(82, 126))).toBe('安定');
    expect(hlS(at(84, 128))).toBe('294 ns');
    expect(dur(DAY, 2)).toBe('24 時間');
    expect(dur(1e-22)).toBe('1.00×10⁻²² 秒');
    expect(dur(Infinity)).toBe('安定');
  });

  it('割合', () => {
    expect(pct(0.3594)).toBe('35.9 %');
    expect(pct(0.0012)).toBe('0.12 %');
    expect(pct(1e-9)).toBe('1×10⁻⁷ %');
    expect(pct(0.9998)).toBe('>99.9 %');
    expect(share(0.0001)).toBe('<0.05 %');
    expect(share(1e-15)).toBe('<0.05 %');
    expect(share(0)).toBe('0 %');
    expect(share(1)).toBe('100 %');
  });

  it('崩壊の型の名前。自発核分裂は略さない', () => {
    expect(mname('A')).toBe('α 崩壊');
    expect(mname('B-n')).toBe('β⁻ 遅発中性子放出');
    expect(mname('B+SF')).toBe('β⁺ 遅発核分裂');
    expect(mname('24Ne')).toBe('クラスター崩壊（²⁴Ne）');
    expect(mname('B-t')).toBe('β⁻ 遅発三重水素核放出');
    expect(mshort('SF')).toBe('自発核分裂');
    expect(mshort('B+')).toBe('β⁺/EC');
    expect(elab({ m: 'A', p: 0.3594, g: false })).toBe('α 35.9 %');
    expect(elab({ m: 'B+', p: 0.179, g: true })).toBe('β⁺/EC 仮定 17.9 %');
  });

  it('名前と記号', () => {
    expect(name(at(92, 146))).toBe('ウラン 238');
    expect(sym(at(92, 146))).toBe('²³⁸U');
    expect(name(at(0, 1))).toBe('中性子');
  });
});

describe('検索', () => {
  it('いろいろな書き方', () => {
    for (const q of ['U-238', 'u238', '238U', 'ウラン238', 'ウラン 238', 'Ｕ－２３８', 'ウランー238', 'ウラン-238'])
      expect(search(T, q)?.r, q).toBe(at(92, 146));
    expect(search(T, '炭素14')?.r).toBe(at(6, 8));
    expect(search(T, 'トリチウム')?.r).toBe(at(1, 2));
    expect(search(T, 'ヨード131')?.r).toBe(at(53, 78));
    expect(search(T, '中性子')?.r).toBe(at(0, 1));
  });

  it('質量数を省くと、存在比の最も大きい核種', () => {
    expect(search(T, '鉄')?.r).toBe(at(26, 30));
    expect(search(T, 'U')?.r).toBe(at(92, 146));
    expect(search(T, 'Tc')?.r.a).toBe(97);
    /* 小文字の m で始まる元素の記号を、核異性体の記号と取り違えない */
    expect(search(T, 'mo')?.r.z).toBe(42);
    expect(search(T, 'mn')?.r.z).toBe(25);
    expect(search(T, 'mg24')?.r).toBe(at(12, 12));
    expect(search(T, '99mo')?.r).toBe(at(42, 57));
  });

  it('核異性体は基底状態と印を返す', () => {
    for (const q of ['Tc-99m', 'Tc99m', '99mTc', '99m-Tc'])
      expect(search(T, q), q).toEqual({ r: at(43, 56), iso: 'm' });
    expect(search(T, 'Sc-44m3')).toEqual({ r: at(21, 23), iso: 'p' });
  });

  it('見つからない語は null', () => {
    expect(search(T, 'ウラン999')).toBeNull();
    expect(search(T, 'あいう')).toBeNull();
    expect(search(T, '')).toBeNull();
  });

  it('代表の核種はどれも表にある', () => {
    for (const [, list] of PRESETS) for (const [z, n] of list) expect(T.at(z, n), `${z},${n}`).toBeDefined();
  });
});

describe('崩壊系列', () => {
  it('ウラン 238 は α 8 回・β⁻ 6 回で鉛 206 に着く', () => {
    const g = chainFor(T, at(92, 146), false);
    expect(summary(g)).toBe('ウラン 238 → α 8 回・β⁻ 6 回 → 鉛 206（安定）');
    expect(g.main.at(-1)?.r).toBe(at(82, 124));
  });

  it('トリウム系列はビスマス 212 で分かれて鉛 208 で合流する', () => {
    const g = chainFor(T, at(90, 142), false),
      bi = g.by.get(at(83, 129));
    expect(bi?.out.slice(0, 2).map((e) => e.to)).toEqual([at(84, 128), at(81, 127)]);
    expect(g.by.get(at(82, 126))?.p).toBeCloseTo(1, 4);
  });

  it('どの核種から始めても循環がなく、親から子の順に並ぶ', () => {
    for (const r of T.list) {
      if (r.k === 'S') continue;
      const g = graph(T, r, 1e-12);
      const pos = new Map(g.nodes.map((n, i) => [n.r, i]));
      for (const [i, n] of g.nodes.entries())
        for (const e of n.out) expect(pos.get(e.to), `${r.sy}${r.a}`).toBeGreaterThan(i);
    }
  });

  it('主な分岐は、安定核種・自発核分裂・表にない核種のどれかで終わる', () => {
    for (const r of T.list) {
      if (r.k === 'S') continue;
      const g = graph(T, r, 1e-12),
        end = g.main[g.main.length - 1];
      const ok = end.r.k === 'S' || end.fission > 0 || end.untracked > 0 || !end.r.br.length;
      expect(ok, `${r.sy}${r.a} → ${end.r.sy}${end.r.a}`).toBe(true);
    }
  });

  it('省いた分岐の分も合わせると、割合の合計は 1', () => {
    for (const [z, n] of [
      [77, 90],
      [100, 156],
      [92, 146],
      [6, 8],
    ]) {
      const g = chainFor(T, at(z, n), false),
        pop = populations(g);
      for (const t of [0, 1, 1e3, 1e9, 1e20]) {
        const s = pop.at(t).reduce((a, b) => a + b, 0);
        expect(s, `${z},${n} t=${t}`).toBeCloseTo(1, 9);
      }
    }
  });

  it('系列の外へ出る小さな分岐は、続く分岐があれば 1 % 未満を省く（ウラン 238 の系列）', () => {
    const g = chainFor(T, at(92, 146), false),
      L = layoutRoute(g, (s) => s.length * 7, 800, false),
      stops = L.layers.flat().flatMap((c) => c.edges.filter((e) => e.stop).map((e) => e.label));
    expect(stops).toEqual([]);
  });

  it('時刻 0 では起点の核種だけ', () => {
    const g = chainFor(T, at(90, 142), false),
      p = populations(g).at(0);
    expect(p[0]).toBe(1);
    expect(p.slice(1).every((v) => v === 0)).toBe(true);
  });

  it('フェルミウム 256 の系列は自発核分裂の吸収先を持つ', () => {
    const g = chainFor(T, at(100, 156), false),
      pop = populations(g);
    expect(pop.sinks.map((s) => s.key)).toContain('sf');
    const sf = pop.sinks.find((s) => s.key === 'sf');
    const end = pop.at(1e12)[sf?.index ?? -1];
    expect(end).toBeGreaterThan(0.9);
    expect(summary(g)).toContain('自発核分裂');
  });

  it('崩壊で出るエネルギー（ウラン 238 の α は 4.270 MeV）', () => {
    const u = at(92, 146);
    expect((qValue(u, 'A', T.child(u, 'A')) ?? 0) / 1000).toBeCloseTo(4.27, 2);
  });
});

describe('ベイトマンの式', () => {
  it('ラドン 222 を置いて 3.64 日後は、ラドン 222 が約 51.7 %・鉛 210 が約 47.8 %', () => {
    const g = chainFor(T, at(86, 136), false),
      pop = populations(g).at(3.64 * DAY),
      p = (z: number, n: number) => pop[g.by.get(at(z, n))?.index ?? -1];
    expect(p(86, 136)).toBeCloseTo(0.517, 3);
    expect(p(82, 128)).toBeCloseTo(0.478, 3);
  });

  it('1 段の崩壊は指数の減衰', () => {
    const c = at(6, 8),
      n = at(7, 7),
      f = bateman([
        { r: c, out: [{ to: n, p: 1 }] },
        { r: n, out: [] },
      ]);
    const [a, b] = f(c.t);
    expect(a).toBeCloseTo(0.5, 6);
    expect(b).toBeCloseTo(0.5, 6);
  });

  it('時間の軸は時刻と位置を行き来できる', () => {
    const ax = new TimeAxis(chainFor(T, at(90, 142), false));
    for (const u of [0, 0.1, 0.35, 0.6, 1]) expect(ax.unitAt(ax.timeAt(u))).toBeCloseTo(u, 9);
    const names = ax.jumps(at(90, 142).t).map((j) => j[1]);
    expect(names.slice(0, 3)).toEqual(['半減期 1 回分', '半減期 2 回分', '半減期 10 回分']);
  });

  it('原子の動きは毎回同じ', () => {
    const g = chainFor(T, at(86, 136), false),
      a = seedAtoms(g),
      b = seedAtoms(g);
    expect(a).toHaveLength(96);
    expect(a.map((x) => x.times)).toEqual(b.map((x) => x.times));
    expect(a.every((x) => x.path[0] === g.root)).toBe(true);
  });
});

describe('詳細', () => {
  const html = (z: number, n: number) => detailHtml(T, at(z, n), { dark: false });
  it('割合が 0 の型を数として壊さない（鉄 68）', () => {
    expect(html(26, 42)).toContain('0 % より多い');
    expect(html(26, 42)).not.toContain('NaN');
  });
  it('出るエネルギーが 0 以下なら値を出さない（ホウ素 18）', () => {
    expect(html(5, 13)).toContain('質量の値からは決められない');
  });
  it('β⁺ では陽電子を出すときの値を添える（フッ素 18）', () => {
    expect(html(9, 9)).toContain('陽電子を出すときは 0.6339 MeV');
  });
  it('β⁺ の内訳に「うち」を付け、推定のスピンに印を付ける', () => {
    expect(html(11, 11)).toContain('うち 陽電子放出');
    expect(html(14, 27)).toContain('7/2−（推定）');
  });
});

describe('色', () => {
  it('崩壊の種類の色と凡例', () => {
    expect(GROUPS.map((g) => g[1])).toContain('自発核分裂');
    expect(rgb(at(92, 146), 'decay', false)).toEqual([240, 213, 114]);
    expect(second(at(83, 129))).toBe('#f0d572');
    expect(second(at(92, 146))).toBeNull();
    expect(legendItems('half', true)[0].kind).toBe('ramp');
  });
});
