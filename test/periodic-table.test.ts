import { describe, expect, it } from 'vitest';
import { diagramRange } from '../src/tools/periodic-table/diagram';
import { ALL, bySym, byZ, cfgOf, GHOSTS, REAL } from '../src/tools/periodic-table/elements';
import {
  addC,
  fmtHL,
  fmtHLs,
  fmtKC,
  fmtP,
  fmtT,
  P2pos,
  pos2P,
  pos2T,
  pSpeech,
  shellCounts,
  shellParts,
  shellText,
  snap,
  T2pos,
  tSpeech,
  YR,
} from '../src/tools/periodic-table/format';
import { center, H, LAYOUT_ORDER, LAYOUTS, type LayoutKey, W } from '../src/tools/periodic-table/layouts';
import { CATS, cellText, modeText, modeVal, NUM, yearText } from '../src/tools/periodic-table/modes';
import {
  heMeltTs,
  LAMP,
  LAMT,
  lpv,
  phaseOf,
  type State,
  stateName,
  stateSegs,
  sulfurForm,
  tBoil,
  tMelt,
  transitions,
} from '../src/tools/periodic-table/phase';
import { P_SNAP, SCENES, sceneAt, T_SNAP } from '../src/tools/periodic-table/texts';

const B = bySym;
const st = (s: string, T: number, P: number): State => phaseOf(B(s), T, P);

describe('元素の並び', () => {
  it('発見済みの 118 元素と未発見の 50 元素', () => {
    expect(REAL).toHaveLength(118);
    expect(GHOSTS).toHaveLength(50);
    expect(ALL.map((e) => e.z)).toEqual(Array.from({ length: 168 }, (_, i) => i + 1));
  });

  it('周期・族・ブロック', () => {
    expect([B('H').p, B('H').g, B('H').b]).toEqual([1, 1, 's']);
    expect([B('He').p, B('He').g, B('He').b]).toEqual([1, 18, 's']);
    expect([B('La').b, B('Lu').b, B('Lu').g]).toEqual(['f', 'd', 3]);
    expect([B('Og').p, B('Og').g]).toEqual([7, 18]);
    expect(byZ(121).b).toBe('g');
    expect(byZ(119).s).toBe('Uue');
    expect(byZ(168).s).toBe('Uho');
  });

  it('電子殻の電子の数の合計は原子番号', () => {
    for (const e of ALL)
      expect(
        shellCounts(e.c, cfgOf).reduce((a, b) => a + b, 0),
        e.s,
      ).toBe(e.z);
  });

  it('殻ごとの副殻の内訳は、殻の電子の数と合う', () => {
    expect(shellParts(bySym('Fe').c, cfgOf)).toEqual([['1s2'], ['2s2', '2p6'], ['3s2', '3p6', '3d6'], ['4s2']]);
    for (const e of ALL) {
      const sum = shellParts(e.c, cfgOf).map((a) => a.reduce((t, x) => t + Number(x.match(/(\d+)$/)?.[1]), 0));
      expect(sum, e.s).toEqual(shellCounts(e.c, cfgOf));
    }
  });

  it('168 番の電子殻は S 殻まであり、抜けがない', () => {
    const t = shellText(shellCounts(byZ(168).c, cfgOf));
    expect(t).toContain('S 4');
    expect(t).not.toContain('undefined');
  });
});

describe('状態の判定', () => {
  /* 試作の check.ts のケース: [元素, 温度 K, 圧力 atm, 状態] */
  const CASES: [string, number, number, State][] = [
    ['He', 1.0, 1, 'sf'],
    ['He', 1.0, 30, 'sol'],
    ['He', 0.3, 24.5, 'sf'],
    ['He', 0.3, 25.5, 'sol'],
    ['He', 1.5, 26, 'sf'],
    ['He', 1.5, 27, 'sol'],
    ['He', 2.0, 1, 'sf'],
    ['He', 2.5, 1, 'liq'],
    ['He', 4.2, 1, 'liq'],
    ['He', 4.3, 1, 'gas'],
    ['He', 3.0, 0.1, 'gas'],
    ['He', 6, 3, 'sc'],
    ['He', 6, 300, 'sol'],
    ['He', 1.9, 25, 'liq'],
    ['He', 1.9, 15, 'sf'],
    ['H', 14.5, 1, 'liq'],
    ['H', 13.5, 1, 'sol'],
    ['H', 21, 1, 'gas'],
    ['H', 20, 300, 'sol'],
    ['N', 77, 1, 'liq'],
    ['N', 70, 1, 'liq'],
    ['N', 60, 1, 'sol'],
    ['Ar', 100, 1000, 'sol'],
    ['C', 3000, 1, 'sol'],
    ['C', 4000, 1, 'gas'],
    ['C', 4700, 500, 'liq'],
    ['C', 4500, 200, 'sol'],
    ['As', 800, 1, 'sol'],
    ['As', 900, 1, 'gas'],
    ['As', 1100, 50, 'liq'],
    ['P', 298, 1, 'sol'],
    ['P', 400, 1, 'liq'],
    ['P', 600, 1, 'gas'],
    ['S', 298, 1, 'sol'],
    ['S', 400, 1, 'liq'],
    ['S', 800, 1, 'gas'],
    ['S', 1400, 300, 'sc'],
    ['Fe', 298, 1, 'sol'],
    ['Fe', 2000, 1, 'liq'],
    ['Fe', 3200, 1, 'gas'],
    ['Hg', 298, 1, 'liq'],
    ['Br', 298, 1, 'liq'],
    ['Ga', 310, 1, 'liq'],
    ['Cs', 302, 1, 'liq'],
    ['P', 1025, 1000, 'unk'],
    ['P', 1025, 0.001, 'gas'],
    ['As', 1800, 1, 'gas'],
    ['I', 400, 1, 'liq'],
    ['I', 380, 1, 'sol'],
    ['I', 380, 0.05, 'gas'],
    ['Xe', 300, 100, 'sc'],
    ['W', 5000, 1, 'liq'],
    ['Db', 298, 1, 'unk'],
    ['Fm', 298, 1, 'sol'],
    ['Fm', 2000, 1, 'unk'],
  ];
  it.each(CASES)('%s %f K %f atm は %s', (s, T, P, want) => {
    expect(st(s, T, P)).toBe(want);
  });
});

describe('ヘリウム', () => {
  const ph = B('He').ph;
  it('λ 点と 1 atm の沸点', () => {
    expect(Math.abs((tBoil(ph, LAMP) ?? 0) - 2.1768)).toBeLessThan(5e-4);
    expect(Math.abs((tBoil(ph, 1) ?? 0) - 4.2221)).toBeLessThan(5e-4);
    expect(stateName(B('He'), phaseOf(B('He'), LAMT, LAMP), LAMT, LAMP)).toBe('λ点（He I・He II・気体の共存）');
  });

  it('25 atm・0 K は固体で、融点は 0.8 K 台', () => {
    expect(st('He', 0, 25)).toBe('sol');
    const tr = transitions(B('He'), 25);
    expect(tr?.parts.join('・')).toMatch(/融点 0[.]8\d{2}\sK/);
    expect(tr?.parts.join('・')).not.toMatch(/融点 0[.]00/);
  });

  it('0.78 K の極小の付近では 1 つの圧力に融点が 2 つある', () => {
    const ts = heMeltTs(ph, 24.996);
    expect(ts).toHaveLength(2);
    expect(Math.min(...ts)).toBeLessThan(0.78);
    expect(Math.max(...ts)).toBeGreaterThan(0.78);
    for (const [T, want] of [
      [0.3, 'sf'],
      [0.78, 'sol'],
      [0.95, 'sf'],
      [0.001, 'sf'],
    ] as const)
      expect(st('He', T, 24.996), `${T} K`).toBe(want);
    expect(transitions(B('He'), 24.996)?.parts[0]).toMatch(
      /^固体の範囲 0[.]5\d{2}〜0[.]8\d{2}\sK（−272[.]\d{3}〜−272[.]\d{3}\s℃）$/,
    );
  });

  it('24 atm では融点がない', () => {
    expect(transitions(B('He'), 24)?.parts).toContain('融点なし（固化には約 25 atm 以上が必要）');
  });

  it('λ 点と沸点はつまみが吸い付く値にある', () => {
    expect(P_SNAP).toContain(LAMP);
    expect(T_SNAP).toContain(LAMT);
    expect(T_SNAP).toContain(4.2221);
  });
});

describe('圧力による融点と沸点', () => {
  it('Xe の 1000 atm の融点', () => {
    expect(st('Xe', 179, 1000)).toBe('sol');
    expect(Math.abs((tMelt(B('Xe').ph, 1000) ?? 0) - 201.35)).toBeLessThan(0.3);
  });

  it('Ga は圧力で融点が下がり、Hg は上がる', () => {
    const ga = B('Ga').ph;
    expect(tMelt(ga, 1000) as number).toBeLessThan((tMelt(ga, 1) as number) - 1.5);
    expect([st('Ga', 302, 1), st('Ga', 302, 1000)]).toEqual(['sol', 'liq']);
    expect([st('Hg', 236, 1000), st('Hg', 236, 1)]).toEqual(['sol', 'liq']);
  });

  it('C と As は 1 atm で昇華し、昇華点は蒸気圧の曲線と合う', () => {
    for (const s of ['C', 'As']) {
      const e = B(s);
      expect(e.sb, s).toBeDefined();
      expect(Math.abs((tBoil(e.ph, 1) ?? 0) - (e.sb ?? 0)), s).toBeLessThan(1);
      expect(transitions(e, 1)?.parts[0], s).toMatch(/^昇華点 ≈/);
      expect(modeText(e, 'm', 'sol'), s).toContain('≈');
    }
    expect(modeVal(B('C'), 'm', 'sol').txt).toBe('昇華');
    expect(modeVal(B('As'), 'bp', 'sol').txt).toBe('昇華');
  });

  it('臨界温度の目安だけ分かる元素', () => {
    expect(tBoil(B('P').ph, 1000)).toBeNull();
    const as = B('As').ph;
    expect(phaseOf(B('As'), 1800, 10 ** (lpv(as, 1673) + 0.3))).toBe('unk');
    expect(phaseOf(B('As'), 1800, 1)).toBe('gas');
  });

  it('硫黄の固体は斜方と単斜', () => {
    const s = B('S');
    expect(sulfurForm(s.ph, 380, 1)).toBe('単斜硫黄');
    expect(stateName(s, phaseOf(s, 380, 1), 380, 1)).toBe('固体（単斜硫黄）');
    expect(stateName(s, phaseOf(s, 298.15, 1), 298.15, 1)).toBe('固体（斜方硫黄）');
  });

  it('融点・沸点は状態の判定と同じ曲線の 1 atm の値', () => {
    for (const e of REAL) {
      const p = e.ph;
      if (p.kind !== 'std' || e.sb) continue;
      const tm = tMelt(p, 1),
        tb = tBoil(p, 1);
      if (e.m != null && tm != null) expect(Math.abs(e.m - tm), `${e.s} 融点`).toBeLessThanOrEqual(0.006);
      if (e.bp != null && tb != null) expect(Math.abs(e.bp - tb), `${e.s} 沸点`).toBeLessThanOrEqual(0.006);
    }
    expect(B('H').bp).toBe(20.369);
  });

  it('状態の帯は 1〜1 万 K をすき間なく覆う', () => {
    for (const s of ['He', 'Fe', 'S', 'C', 'Db']) {
      const segs = stateSegs(B(s), 1, 298.15);
      expect(segs[0][0]).toBe(1);
      expect(segs[segs.length - 1][1]).toBe(1e4);
      for (let i = 1; i < segs.length; i++) expect(segs[i][0]).toBe(segs[i - 1][1]);
    }
    expect(stateSegs(B('Fe'), 1, 298.15).map((x) => x[2])).toEqual(['sol', 'liq', 'gas']);
  });

  it('状態図の範囲', () => {
    expect(diagramRange(B('He'))).toEqual({ tmax: 6.5, lmin: -4, lmax: 3 });
    expect(diagramRange(B('Db'))).toBeNull();
    const fe = diagramRange(B('Fe'));
    expect(fe?.tmax).toBeGreaterThan(B('Fe').ph.tc ?? 0);
  });
});

describe('性質の値', () => {
  it('比熱・発見年・結晶構造・磁性', () => {
    expect([B('C').cp, B('P').cp, B('S').cp, B('Sn').cp]).toEqual([0.709, 0.769, 0.71, 0.228]);
    expect([B('H').dy, B('Bi').dy, B('Lr').dy]).toEqual([1766, 1500, 1961]);
    expect(B('Ce').xs).toBe('fcc');
    expect(B('Ca').mag).toBe('par');
    expect(modeText(B('Ca'), 'mag', 'sol').startsWith('常磁性')).toBe(true);
    expect(CATS.mag.cond).toContain('293 K');
  });

  it('推定と予測の印', () => {
    expect(modeVal(B('Rf'), 'ie', 'unk').est && modeVal(B('Db'), 'ie', 'unk').est).toBe(true);
    expect(modeVal(B('At'), 'xs', 'sol').est).toBe(true);
    expect(modeVal(B('Fr'), 'hf', 'sol').est && modeVal(B('Fr'), 'hv', 'sol').est).toBe(true);
    expect(modeVal(B('He'), 'm', 'liq').txt).toBe('なし');
  });

  it('発見年の文', () => {
    expect(yearText(B('Og'))).toBe('2006 年（合成実験 2002 年）');
    expect(yearText(B('Ts'))).toBe('2010 年（合成実験 2009〜2010 年）');
    expect(yearText(B('No'))).toBe('1966 年（合成実験 1965 年）');
    expect(yearText(B('Nh'))).toBe('2004 年（合成実験 2003 年）');
    expect(yearText(B('Fe')).startsWith('古代')).toBe(true);
  });

  it('融解熱は原子 1 mol あたりで、2 原子分子は分子の値も出す', () => {
    expect(Math.abs((B('O').hf ?? 0) - 0.222)).toBeLessThan(0.001);
    expect(modeText(B('O'), 'hf', 'gas')).toContain('（O₂ 1 mol では 0.44 kJ）');
    expect(NUM.hf.cond).toContain('原子 1 mol');
    expect(NUM.hv.cond).toContain('原子 1 mol');
  });

  it('同位体', () => {
    const spot: [string, number, number][] = [
      ['Tc', 97, 4.21e6 * YR],
      ['Po', 209, 124 * YR],
      ['Rn', 222, 3.8235 * 86400],
      ['U', 238, 4.463e9 * YR],
      ['Bi', 209, 20.1e18 * YR],
    ];
    for (const [s, A, sec] of spot) {
      expect(B(s).hlA, s).toBe(A);
      expect(Math.abs((B(s).hl ?? 0) / sec - 1), s).toBeLessThan(0.01);
    }
    for (const [s, n] of [
      ['Sn', 10],
      ['Xe', 8],
      ['Fe', 4],
      ['Bi', 0],
      ['H', 2],
    ] as const)
      expect(B(s).ns, s).toBe(n);
    expect(modeVal(B('Fe'), 'hl', 'sol').txt).toBe('安定');
    expect(modeText(B('U'), 'hl', 'sol').startsWith('²³⁸U')).toBe(true);
    expect(cellText(B('U'), 'hl', 'sol', true, fmtHLs)).toMatch(/y$/);
    expect(cellText(B('U'), 'hl', 'sol', false, fmtHLs)).toMatch(/年$/);
  });
});

describe('書式とつまみ', () => {
  it('温度と圧力の文', () => {
    expect(fmtT(298.15)).toBe('298');
    expect(fmtT(4.2221)).toBe('4.22');
    expect(fmtP(1)).toBe('1.00 atm');
    expect(fmtHL(3.8235 * 86400)).toMatch(/日$/);
  });

  it('温度は K と ℃ を並べ、℃ は K と同じ小数の桁', () => {
    expect(fmtKC(1811)).toBe('1811\u00a0K（1538\u00a0℃）');
    expect(fmtKC(20.369)).toBe('20.4\u00a0K（−252.8\u00a0℃）');
    expect(fmtKC(4.2221)).toBe('4.22\u00a0K（−268.93\u00a0℃）');
    expect(fmtKC(273.15)).toBe('273\u00a0K（0\u00a0℃）');
    expect(fmtKC(325, true)).toBe('≈325\u00a0K（52\u00a0℃）');
    expect(fmtKC(null)).toBe('不明');
    expect(addC('953 K')).toBe('953\u00a0K（680\u00a0℃）');
    expect(addC('273〜303 K')).toBe('273〜303\u00a0K（0〜30\u00a0℃）');
    expect(addC('不明')).toBe('不明');
  });

  it('読み上げ', () => {
    expect(tSpeech(298.15)).toBe('298.15 ケルビン（25.0 度）');
    expect(pSpeech(1)).toBe('1.00 気圧');
    expect(pSpeech(3e-15)).toMatch(/マイナス 15 乗 気圧$/);
  });

  it('つまみの位置と値は往復で戻り、目盛りの近くで吸い付く', () => {
    for (const T of [0, 1, 298.15, 1e4]) expect(pos2T(T2pos(T))).toBeCloseTo(T, 6);
    for (const P of [1e-15, 1, 1e3]) expect(Math.log10(pos2P(P2pos(P)))).toBeCloseTo(Math.log10(P), 9);
    const p = Math.round(T2pos(298.15));
    expect(snap(pos2T(p), T_SNAP, T2pos, p)).toBe(298.15);
    expect(snap(pos2P(500), P_SNAP, P2pos, 500)).toBe(pos2P(500));
  });

  it('場面', () => {
    expect(Math.abs((SCENES.find((s) => s.n === '金星の地表')?.P ?? 0) - 90.797)).toBeLessThan(0.01);
    expect(SCENES[sceneAt(298.15, 1)].n).toBe('室温');
    expect(sceneAt(300, 1)).toBe(-1);
  });
});

describe('周期表の形', () => {
  /* 試作の check.ts: 欄は盤からはみ出さず、ほかの欄と重ならない */
  it.each(LAYOUT_ORDER)('%s: 欄は盤の中にあり、重ならない', (k: LayoutKey) => {
    const L = LAYOUTS[k],
      boxes: [string, number, number][] = [];
    for (const e of ALL) {
      const p = L.pos(e);
      if (!p) continue;
      expect(p[0], `${e.s} 左`).toBeGreaterThanOrEqual(0);
      expect(p[1], `${e.s} 上`).toBeGreaterThanOrEqual(0);
      expect(p[0] + L.c, `${e.s} 右`).toBeLessThanOrEqual(W);
      expect(p[1] + L.c, `${e.s} 下`).toBeLessThanOrEqual(H);
      boxes.push([e.s, p[0], p[1]]);
    }
    const hits: string[] = [];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        if (Math.abs(a[1] - b[1]) < L.c - 0.5 && Math.abs(a[2] - b[2]) < L.c - 0.5) hits.push(`${a[0]}・${b[0]}`);
      }
    expect(hits).toEqual([]);
  });

  it('形ごとの元素の数', () => {
    const n = (k: LayoutKey) => ALL.filter((e) => LAYOUTS[k].pos(e)).length;
    expect(n('std')).toBe(118);
    expect(n('ext')).toBe(168);
    expect(n('janet')).toBe(120);
    expect(n('tell')).toBe(118);
  });

  it('スパイラルの中心は水素', () => {
    const [x, y] = center('spiral', B('H'));
    const [x2, y2] = center('spiral', B('He'));
    expect(Math.hypot(x2 - x, y2 - y)).toBeGreaterThan(20);
  });
});
