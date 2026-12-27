/**
 * karnaugh の計算の固定。logic（最小化・主項・ハザードの項・式の評価）・kmap（カルノー図の配置と SVG）・
 * circuit（2 段の回路図と各行での線の値）・samples（真理値表のサンプル）。
 * 選んだ表の表示用の HTML（view.ts）としくみのパネル（how.ts）も通す。client・params は対象外。
 * kmapSvg は id を省くと呼び出しの回数で切り抜きの id が決まるので、必ず id を渡す
 */
import { buildCircuit, type Kind, kindOf } from '../../../src/tools/karnaugh/circuit';
import { HOW } from '../../../src/tools/karnaugh/how';
import { fmtV, kgeo, kmapSvg, type Loop } from '../../../src/tools/karnaugh/kmap';
import {
  bitOf,
  canonical,
  cellsOf,
  cover,
  covers,
  DC,
  evalLits,
  type Form,
  flip,
  hazardTerms,
  type Lit,
  litsOf,
  MAX_N,
  minimize,
  pc,
  type Term,
  termLits,
  type Val,
  VN,
} from '../../../src/tools/karnaugh/logic';
import { DEF_ID, GROUPS, SAMPLE, SAMPLES } from '../../../src/tools/karnaugh/samples';
import {
  capText,
  exprHtml,
  exprList,
  initState,
  mapHtml,
  outName,
  outTabs,
  type St,
  solHtml,
  solve,
  statHtml,
  ttHtml,
} from '../../../src/tools/karnaugh/view';
import { type Scenes, str } from '../support';

const ones = (n: number, on: readonly number[], dc: readonly number[] = []): Val[] =>
  Array.from({ length: 1 << n }, (_, k) => (dc.includes(k) ? DC : on.includes(k) ? 1 : 0));
const FORMS: Form[] = ['sop', 'pos'];
/** 項を「ABC̄」のような短い文字にする */
const tstr = (t: Term, n: number): string =>
  litsOf(t, n)
    .map((l) => `${l.neg ? '!' : ''}${VN[l.i]}`)
    .join('') || '1';
const sols = (f: readonly Val[], n: number, form: Form) => {
  const m = minimize(f, n, form);
  return { on: m.on, dc: m.dc, P: m.P.map((t) => tstr(t, n)), sols: m.sols.map((s) => s.map((t) => tstr(t, n))) };
};

const scenes: Scenes = {};

/* logic */
scenes['logic/定数と小関数'] = () => ({
  DC,
  MAX_N,
  VN,
  pc: [0, 1, 7, 8, 255, 1023].map(pc),
  bitOf: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [0, 1, 2].map((i) => bitOf(k, i, 3)).join('')),
  covers: [covers({ v: 5, m: 2 }, 5), covers({ v: 5, m: 2 }, 7), covers({ v: 5, m: 2 }, 6), covers({ v: 0, m: 7 }, 3)],
  cellsOf: [cellsOf({ v: 5, m: 2 }, 3), cellsOf({ v: 0, m: 7 }, 3), cellsOf({ v: 6, m: 0 }, 3)],
});
scenes['logic/litsOf・flip・termLits'] = () => {
  const ts: Term[] = [
    { v: 5, m: 2 },
    { v: 0, m: 7 },
    { v: 6, m: 0 },
  ];
  return {
    litsOf: ts.map((t) => litsOf(t, 3)),
    flip: flip(litsOf(ts[2], 3)),
    sop: termLits(ts, 3, 'sop'),
    pos: termLits(ts, 3, 'pos'),
  };
};
scenes['logic/cover'] = () => ({
  多数決: cover(3, [3, 5, 6, 7], []),
  ドントケア: cover(4, [1, 3, 7, 11, 15], [0, 2, 5]),
  循環: cover(3, [0, 1, 2, 5, 6, 7], []),
  一行: cover(3, [5], []),
  全部: cover(2, [0, 1, 2, 3], []),
});
const SIMPLE: [string, number, Val[]][] = [
  ['多数決', 3, ones(3, [3, 5, 6, 7])],
  ['排他的論理和', 2, ones(2, [1, 2])],
  ['全部 0', 3, ones(3, [])],
  ['全部 1', 3, ones(3, [0, 1, 2, 3, 4, 5, 6, 7])],
  ['全部 X', 2, [DC, DC, DC, DC]],
  ['0 と X', 2, [0, DC, 0, DC]],
  ['循環', 3, ones(3, [0, 1, 2, 5, 6, 7])],
  ['ドントケア', 4, ones(4, [1, 3, 7, 11, 15], [0, 2, 5])],
  ['1 入力', 1, [0, 1]],
];
scenes['logic/minimize 簡単な表'] = () =>
  Object.fromEntries(SIMPLE.map(([k, n, f]) => [k, { sop: sols(f, n, 'sop'), pos: sols(f, n, 'pos') }]));
for (const s of SAMPLES)
  scenes[`logic/minimize サンプル ${s.id}`] = () =>
    Object.fromEntries(s.outs.map((o) => [o.name, Object.fromEntries(FORMS.map((fm) => [fm, sols(o.f, s.n, fm)]))]));
scenes['logic/canonical'] = () =>
  Object.fromEntries(FORMS.map((fm) => [fm, canonical(ones(3, [3, 5, 6, 7], [0]), 3, fm).map((t) => t.v)]));
scenes['logic/hazardTerms'] = () => {
  /* 隣り合う 1 が別々の項で覆われていると、間を覆う項を足す */
  const f = ones(3, [1, 3, 4, 5, 6, 7].filter((k) => k !== 5 && k !== 7).concat([5, 7].slice(0, 0)));
  const m = minimize(f, 3, 'sop'),
    base = m.sols[0];
  const mux = ones(3, [2, 3, 5, 7]),
    mm = minimize(mux, 3, 'sop');
  return {
    f1: { 解: base.map((t) => tstr(t, 3)), 追加: hazardTerms(3, f, base, m.P).map((t) => tstr(t, 3)) },
    マルチプレクサ: {
      解: mm.sols[0].map((t) => tstr(t, 3)),
      追加: hazardTerms(3, mux, mm.sols[0], mm.P).map((t) => tstr(t, 3)),
    },
    足りている: hazardTerms(3, mux, mm.P, mm.P).length,
    ゼロ: hazardTerms(3, ones(3, []), [], []).length,
  };
};
scenes['logic/evalLits'] = () => {
  const mux = ones(3, [2, 3, 5, 7]),
    mm = minimize(mux, 3, 'sop'),
    mp = minimize(mux, 3, 'pos'),
    sop = termLits(mm.sols[0], 3, 'sop'),
    pos = termLits(mp.sols[0], 3, 'pos');
  const row = (ls: Lit[][], fm: Form) => Array.from({ length: 8 }, (_, k) => evalLits(ls, fm, k, 3)).join('');
  return {
    表: mux.join(''),
    sop: row(sop, 'sop'),
    pos: row(pos, 'pos'),
    空のsop: row([], 'sop'),
    空のpos: row([], 'pos'),
  };
};

/* samples */
scenes['samples/SAMPLES'] = () => ({
  DEF_ID,
  GROUPS: GROUPS.map(([k, f]) => [k, SAMPLES.filter(f).map((s) => s.id)]),
  SAMPLE一致: Object.keys(SAMPLE).join(),
  表: SAMPLES.map((s) => ({
    id: s.id,
    name: s.name,
    sub: s.sub,
    n: s.n,
    outs: s.outs.map((o) => ({ name: o.name, f: o.f.join('') })),
  })),
});

/* kmap */
scenes['kmap/fmtV'] = () => ({
  '01': ([0, 1, DC] as Val[]).map((v) => fmtV(v, '01')),
  LH: ([0, 1, DC] as Val[]).map((v) => fmtV(v, 'LH')),
});
scenes['kmap/kgeo'] = () =>
  Object.fromEntries(
    [2, 3, 4, 5, 6].map((n) => {
      const g = kgeo(n);
      return [
        n,
        {
          S: g.S,
          z: g.z,
          rb: g.rb,
          cb: g.cb,
          rows: g.rows,
          cols: g.cols,
          nr: g.nr,
          nc: g.nc,
          tr: g.tr,
          tc: g.tc,
          ox: g.ox,
          oy: g.oy,
          gap: g.gap,
          W: g.W,
          H: g.H,
          org: [g.org(0, 0), g.org(g.tr - 1, g.tc - 1)],
          at: Array.from({ length: g.tr * g.tc }, (_, i) =>
            Array.from({ length: g.nr }, (_, r) =>
              Array.from({ length: g.nc }, (_, c) => g.at(i >> 1, i & 1, r, c)).join(','),
            ).join(' / '),
          ),
        },
      ];
    }),
  );
scenes['kmap/kgeo 小さい図'] = () => {
  const g = kgeo(4, 24);
  return { S: g.S, z: g.z, ox: g.ox, oy: g.oy, W: g.W, H: g.H };
};
const loopsOf = (f: readonly Val[], n: number, form: Form): Loop[] =>
  minimize(f, n, form).sols[0].map((t, j) => ({ t, c: j }));
for (const n of [2, 3, 4, 5, 6])
  scenes[`kmap/kmapSvg ${n} 入力`] = () => {
    const f = Array.from(
      { length: 1 << n },
      (_, k) => ((k * 7 + (k >> 2)) % 5 === 0 ? DC : pc(k) % 2 === 1 ? 1 : 0) as Val,
    );
    return Object.fromEntries(
      (['01', 'LH'] as const).map((nt) => [nt, str(kmapSvg(n, f, loopsOf(f, n, 'sop'), { nt, id: `k${n}${nt}` }))]),
    );
  };
scenes['kmap/kmapSvg 囲みが端をまたぐ'] = () => {
  const f = ones(4, [0, 2, 8, 10, 5, 7, 13, 15]);
  return str(kmapSvg(4, f, loopsOf(f, 4, 'sop'), { id: 'wrap' }));
};
scenes['kmap/kmapSvg 小さい図・番号なし・追加の絵'] = () => ({
  小: str(kmapSvg(4, ones(4, [1, 2]), [{ t: { v: 1, m: 0 }, c: 0, inset: 2 }], { S: 24, idx: false, id: 's' })),
  番号なし: str(kmapSvg(3, ones(3, [1]), [], { idx: false, id: 'n' })),
  追加: kmapSvg(2, ones(2, [1]), [], { id: 'e', label: '見出し', extra: (g) => `<g>${g.W}x${g.H}</g>` }),
  クラスつき囲み: str(kmapSvg(3, ones(3, [3, 7]), [{ t: { v: 3, m: 4 }, c: 9, cls: 'hz' }], { id: 'c' })),
});
scenes['kmap/kmapSvg 全部'] = () => {
  const f = ones(3, [0, 1, 2, 3, 4, 5, 6, 7]);
  return str(kmapSvg(3, f, [{ t: { v: 0, m: 7 }, c: 0 }], { id: 'all' }));
};

/* circuit */
const KINDS: Kind[] = ['and-or', 'or-and', 'nand', 'nor'];
const circ = (n: number, ts: Lit[][], kind: Kind, style: 'mil' | 'jis' = 'mil', name?: string) => {
  const c = buildCircuit(n, ts, kind, style, { name });
  const ev = Array.from({ length: 1 << n }, (_, k) => c.ev(k)).map((e) =>
    Object.entries(e)
      .sort()
      .map(([a, b]) => `${a}${b}`)
      .join(' '),
  );
  return `${c.gates}/${c.ins}/${c.levels}/${c.outS} ${str(c.svg)} ${ev.join('|')}`;
};
const L = (i: number, neg = false): Lit => ({ i, neg });
const MUX: Lit[][] = [
  [L(0, true), L(1)],
  [L(0), L(2)],
];
scenes['circuit/kindOf'] = () => ({ sop: kindOf('sop'), pos: kindOf('pos') });
for (const kind of KINDS)
  scenes[`circuit/buildCircuit ${kind}`] = () => ({
    mil: circ(3, MUX, kind, 'mil', 'Y1'),
    jis: circ(3, MUX, kind, 'jis'),
  });
scenes['circuit/buildCircuit 項の形'] = () => ({
  項1つ: Object.fromEntries(KINDS.map((k) => [k, circ(3, [[L(0), L(1, true), L(2)]], k)])),
  一文字だけ: Object.fromEntries(KINDS.map((k) => [k, circ(3, [[L(1)]], k)])),
  一文字の否定: Object.fromEntries(KINDS.map((k) => [k, circ(3, [[L(1, true)]], k)])),
  一文字を複数: circ(3, [[L(0)], [L(2, true)]], 'nand'),
  一文字と複数: circ(3, [[L(0)], [L(1), L(2, true)]], 'and-or'),
});
scenes['circuit/buildCircuit 定数'] = () => ({
  項なし: Object.fromEntries(KINDS.map((k) => [k, circ(3, [], k)])),
  空の項: Object.fromEntries(KINDS.map((k) => [k, circ(3, [[]], k)])),
});
scenes['circuit/buildCircuit 大きい式'] = () => {
  const m = minimize(ones(4, [1, 3, 7, 11, 15], [0, 2, 5]), 4, 'sop').sols[0];
  const ts = termLits(m, 4, 'sop');
  return { 積和: circ(4, ts, 'and-or'), NAND: circ(4, ts, 'nand', 'jis') };
};
scenes['circuit/buildCircuit 色の割り当て'] = () => {
  const c = buildCircuit(3, MUX, 'and-or', 'mil', { col: (j) => j + 5, name: 'Q' });
  return { タグ: [...c.svg.matchAll(/data-t="(\d+)"/g)].map((m) => m[1]), 末尾: c.svg.slice(-160) };
};

/* view */
const stOf = (id: string, p: Partial<St> = {}): St => {
  const s = SAMPLE[id];
  return { ...initState(), sid: id, n: s.n, outs: s.outs.map((o) => ({ name: o.name, f: [...o.f] })), ...p };
};
scenes['view/initState'] = () => ({
  ...initState(),
  outs: initState().outs.map((o) => ({ name: o.name, f: o.f.join('') })),
});
scenes['view/solve'] = () =>
  Object.fromEntries(
    (
      [
        ['多数決 積和', stOf('maj')],
        ['多数決 和積', stOf('maj', { form: 'pos' })],
        ['ハザード', stOf('mux', { hz: true })],
        ['7 セグメント', stOf(DEF_ID)],
        ['解が 2 通り 2 番目', stOf('two', { sol: 1 })],
        ['解の番号が範囲外', stOf('two', { sol: 99 })],
        ['出力 3 番目', stOf(DEF_ID, { o: 2 })],
      ] as [string, St][]
    ).map(([k, st]) => {
      const r = solve(st);
      return [
        k,
        {
          sol: st.sol,
          項: r.terms.map((t) => tstr(t, st.n)),
          nHz: r.nHz,
          lits: r.lits,
          解の数: r.min.sols.length,
          gates: r.ckt.gates,
          ins: r.ckt.ins,
          levels: r.ckt.levels,
          出力ごとの項の数: r.all.map((a) => a.length),
        },
      ];
    }),
  );
scenes['view/HTML'] = () => {
  const out: Record<string, unknown> = {};
  for (const [k, st] of [
    ['ハザード', stOf('mux', { hz: true, nt: 'LH' })],
    ['複数出力 和積', stOf(DEF_ID, { o: 1, form: 'pos', cur: 3 })],
  ] as [string, St][]) {
    const r = solve(st);
    out[k] = {
      outName: st.outs.map((o) => outName(o.name)),
      exprHtml: exprHtml(r.all[st.o], st.form, true, r.terms.length - r.nHz),
      リンクなし: exprHtml(r.all[st.o], st.form, false),
      exprList: str(exprList(st, r)),
      statHtml: statHtml(r),
      ttHtml: str(ttHtml(st, r)),
      mapHtml: str(mapHtml(st, r)),
      solHtml: solHtml(st, r),
      capText: capText(st),
      outTabs: outTabs(st),
    };
  }
  out.定数 = {
    sop0: exprHtml([], 'sop', false),
    pos1: exprHtml([], 'pos', false),
    sop1: exprHtml([[]], 'sop', false),
    pos0: exprHtml([[]], 'pos', false),
  };
  out.名前 = ['Y', 'Y1', 'Seg2', 'a&b'].map(outName);
  return out;
};

/* how */
scenes['how/HOW'] = () => HOW.map(([t, svg, note]) => ({ t, svg: str(svg), note }));

export default scenes;
