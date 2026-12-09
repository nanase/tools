/**
 * logic-gates の計算の固定。types（型）・gates（ゲートの働き）・samples（サンプル回路の定義）・layout（配線の道筋）・sim（単位遅延の計算・真理値表・ハザード）・svg（記号・回路図・タイミングチャートの文字列）。
 * 入力の操作は決まった手順で与える。paint は DOM の SVG を書き換えるので対象外。
 * client.ts・how.ts（画面と動作原理の図）は対象外
 */
import { createHash } from 'node:crypto';
import { BACK, esc, type GateType, gateShape, gh, gw, NEG, ORT, PITCH, XT } from '../../../src/lib/logic/gate-shape';
import { GF, GNAME, isGate } from '../../../src/tools/logic-gates/gates';
import { inPin, outPin, prep, textW } from '../../../src/tools/logic-gates/layout';
import { GROUPS, SAMPLE, SAMPLES } from '../../../src/tools/logic-gates/samples';
import { hazards, makeSim, type Sim, truthTable } from '../../../src/tools/logic-gates/sim';
import {
  type ChartOpt,
  chartRows,
  chartSvg,
  circuitSvg,
  fmtBit,
  htmlLabel,
  miniGate,
  svgLabel,
  type Wave,
} from '../../../src/tools/logic-gates/svg';
import type { Bit, Sample } from '../../../src/tools/logic-gates/types';
import type { Scenes } from '../support';

const TYPES = Object.keys(GF) as GateType[];
const sha = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 10);

/** 全部品の今の値 */
const snapshot = (s: Sim): Record<string, Bit> => Object.fromEntries(s.p.c.nodes.map((n) => [n.id, s.val(n.id)]));
/** 出力の値を並べた 1 行 */
const outs = (s: Sim): string => s.p.outputs.map((n) => s.val(n.id)).join('');

/** 入力を決まった順に切り替えながら進める。工程ごとの出力の列と、落ち着くまでの段数 */
function drive(c: Sample, flips: number, ticks: number): { rows: string[]; hs: Record<string, Bit>[] } {
  const s = makeSim(c),
    ins = s.p.inputs.map((n) => n.id),
    rows: string[] = [],
    hs: Record<string, Bit>[] = [];
  for (const [id, v] of Object.entries(c.defIn ?? {})) s.inp[id] = v as Bit;
  s.settle(40);
  for (let k = 0; k < flips; k++) {
    const id = ins[(k * 3 + (k >> 2)) % ins.length];
    s.inp[id] = s.inp[id] ? 0 : 1;
    const row: string[] = [`${id}=${s.inp[id]}`];
    for (let t = 0; t < ticks; t++) {
      s.tick();
      row.push(outs(s));
      hs.push(snapshot(s));
    }
    rows.push(row.join(' '));
  }
  return { rows, hs };
}

const scenes: Scenes = {
  /* circuits: ゲートと寸法 */
  'circuits/GF 全ゲート': () =>
    Object.fromEntries(
      TYPES.map((t) => {
        const n = t === 'not' ? 1 : 3,
          rows: string[] = [];
        for (let k = 0; k < 1 << n; k++) {
          const a = Array.from({ length: n }, (_, i) => ((k >> (n - 1 - i)) & 1) as Bit);
          rows.push(`${a.join('')}->${GF[t](a)}`);
        }
        return [t, rows.join(' ')];
      }),
    ),
  'circuits/GF 2 入力': () =>
    Object.fromEntries(
      TYPES.filter((t) => t !== 'not').map((t) => [
        t,
        (
          [
            [0, 0],
            [0, 1],
            [1, 0],
            [1, 1],
          ] as Bit[][]
        ).map((a) => GF[t](a)),
      ]),
    ),
  'circuits/寸法 gh gw textW': () => ({
    gh: [0, 1, 2, 3, 4, 5].map(gh),
    gw: TYPES.map((t) => [t, gw(t), !!NEG[t], !!ORT[t], !!XT[t], isGate(t)]),
    nodeTypes: ['in', 'out', 'j'].map((t) => isGate(t as GateType)),
    textW: ['', 'A', 'Cout 桁上げ', '¬Q'].map((s) => [textW(s), textW(s, 10)]),
    consts: { PITCH, BACK },
    names: GNAME,
  }),
  'circuits/SAMPLES 一覧': () => ({
    groups: GROUPS,
    samples: SAMPLES.map((c) => [
      c.id,
      c.g,
      c.name,
      c.nodes.length,
      sha(JSON.stringify([c.sub, c.expr, c.uses, c.hint, c.init, c.defIn])),
      [!!c.extra, !!c.osc, c.edge ?? '-', c.seq ? c.seq.rows.length : 0].join(' '),
    ]),
    same: SAMPLES.every((c) => SAMPLE[c.id] === c),
  }),

  /* circuits: 下ごしらえ */
  'circuits/prep 全サンプル': () =>
    Object.fromEntries(
      SAMPLES.map((c) => {
        const p = prep(c);
        return [
          c.id,
          `box ${p.box.join(',')} depth ${p.depth} gates ${p.gateCount} io ${p.inputs.length}/${p.outputs.length} segs ${p.segs.length} ${sha(p.segs.map((g) => `${g.s}:${g.d}`).join('|'))} dots ${p.dots.length} ${sha(p.dots.map((d) => `${d.s}:${d.x},${d.y}`).join('|'))}`,
        ];
      }),
    ),
  'circuits/prep 配線の道筋': () => {
    const p = prep(SAMPLE.ha),
      q = prep(SAMPLE.sr);
    return { ha: { segs: p.segs, dots: p.dots, box: p.box }, sr: { segs: q.segs, dots: q.dots, box: q.box } };
  },
  'circuits/outPin inPin': () =>
    ['ha', 'sr', 'fa'].map((id) => {
      const c = SAMPLE[id];
      return {
        id,
        pins: c.nodes.map((n) => ({ n: n.id, out: outPin(n), ins: n.ins.map((_, i) => inPin(n, i)) })),
      };
    }),
  'circuits/prep 同じ結果を返す': () => {
    const a = prep(SAMPLE.fa),
      b = prep(SAMPLE.fa);
    return { same: a === b, gates: a.gates.map((g) => g.id) };
  },

  /* circuits: 計算 */
  'circuits/truthTable 基本ゲートと組み合わせ回路': () =>
    Object.fromEntries(
      SAMPLES.filter((c) => c.g !== 'seq' && !c.osc).map((c) => {
        const t = truthTable(c);
        return [
          c.id,
          {
            ins: t.ins,
            outs: t.outs,
            rows: t.rows.map(
              (r) =>
                `${t.ins.map((i) => r[i]).join('')}->${t.outs.map((o) => r[o]).join('')}${c.extra ? ` ${c.extra(r)}` : ''}`,
            ),
          },
        ];
      }),
    ),
  'circuits/makeSim 入力を順に切り替える': () => Object.fromEntries(SAMPLES.map((c) => [c.id, drive(c, 10, 3).rows])),
  'circuits/makeSim 初期状態と settle': () =>
    Object.fromEntries(
      SAMPLES.map((c) => {
        const s = makeSim(c),
          init = snapshot(s),
          n = s.settle(),
          after = snapshot(s);
        return [
          c.id,
          `init ${sha(JSON.stringify(init))} settle ${n} out ${outs(s)} after ${sha(JSON.stringify(after))}`,
        ];
      }),
    ),
  'circuits/makeSim 発振': () => {
    const c = SAMPLE.ring,
      s = makeSim(c),
      ins = s.p.inputs.map((n) => n.id);
    for (const id of ins) s.inp[id] = 1;
    const ticks: number[] = [];
    for (let k = 0; k < 14; k++) ticks.push(s.tick());
    return { ins, ticks, outs: outs(s), settle: makeSim(c).settle(8) };
  },
  'circuits/makeSim SR ラッチの保持と禁止': () => {
    const c = SAMPLE.sr,
      s = makeSim(c),
      log: string[] = [],
      step = (lb: string, S: Bit, R: Bit) => {
        s.inp.S = S;
        s.inp.R = R;
        const n = s.settle();
        log.push(`${lb}: S=${S} R=${R} settle=${n} Q¬Q=${outs(s)}`);
      };
    step('初め', 0, 0);
    step('セット', 1, 0);
    step('保持', 0, 0);
    step('リセット', 0, 1);
    step('保持', 0, 0);
    step('禁止', 1, 1);
    step('禁止から戻す', 0, 0);
    return log;
  },
  'circuits/makeSim 順序回路の手順': () => {
    /* 入力の組を順に与え、そのつど落ち着くまで進めて Q と ¬Q を読む */
    const scripts: Record<string, Record<string, Bit>[]> = {
      srn: [{}, { '¬S': 0 }, { '¬S': 1 }, { '¬R': 0 }, { '¬R': 1 }, { '¬S': 0, '¬R': 0 }, { '¬S': 1, '¬R': 1 }],
      gsr: [{ E: 1, S: 1 }, { S: 0 }, { E: 0, R: 1 }, { E: 1 }, { R: 0 }, { E: 0 }],
      dl: [{ D: 1, E: 1 }, { E: 0 }, { D: 0 }, { E: 1 }, { D: 1 }, { E: 0 }],
      dff: [{ D: 1 }, { CLK: 1 }, { D: 0 }, { CLK: 0 }, { CLK: 1 }, { CLK: 0 }, { D: 1 }, { CLK: 1 }, { CLK: 0 }],
      jk: [
        { J: 1 },
        { CLK: 1 },
        { CLK: 0 },
        { K: 1 },
        { CLK: 1 },
        { CLK: 0 },
        { J: 0 },
        { CLK: 1 },
        { CLK: 0 },
        { CLK: 1 },
      ],
      tff: [{ T: 1 }, { CLK: 1 }, { CLK: 0 }, { CLK: 1 }, { CLK: 0 }, { T: 0 }, { CLK: 1 }, { CLK: 0 }],
    };
    return Object.fromEntries(
      Object.entries(scripts).map(([id, steps]) => {
        const c = SAMPLE[id],
          s = makeSim(c);
        for (const [k, v] of Object.entries(c.defIn ?? {})) s.inp[k] = v as Bit;
        return [
          id,
          steps.map((st) => {
            Object.assign(s.inp, st);
            const n = s.settle();
            return `${JSON.stringify(st)} settle=${n} Q¬Q=${outs(s)}`;
          }),
        ];
      }),
    );
  },
  'circuits/hazards': () => {
    const c = SAMPLE.haz,
      s = makeSim(c),
      hs: Record<string, Bit>[] = [];
    s.inp.B = 1;
    s.inp.C = 1;
    s.inp.A = 1;
    for (let k = 0; k < 4; k++) {
      s.tick();
      hs.push(snapshot(s));
    }
    s.inp.A = 0;
    for (let k = 0; k < 8; k++) {
      s.tick();
      hs.push(snapshot(s));
    }
    return {
      y: hs.map((h) => h.Y).join(''),
      haz: hazards(hs, ['Y']),
      none: hazards(hs, ['A']),
      empty: hazards([], ['Y']),
      short: hazards(hs.slice(0, 2), ['Y']),
      other: hazards(drive(SAMPLE.ring, 6, 4).hs, ['Y']),
    };
  },

  /* svg: 文字列 */
  'svg/esc fmtBit htmlLabel svgLabel': () => ({
    esc: ['a&b', '<x>', 'ok', '&amp;'].map(esc),
    fmt: ([0, 1] as Bit[]).flatMap((v) => [fmtBit(v, '01'), fmtBit(v, 'LH')]),
    html: ['A', '¬Q', 'S 和', 'a<b'].map(htmlLabel),
    svg: [
      svgLabel('A', 1, 2),
      svgLabel('¬Q', 3, 4, 'end'),
      svgLabel('Cout 桁上げ', 5, 6, 'start', 'x'),
      svgLabel('a&b', 0, 0),
    ],
  }),
  'svg/gateShape 全ゲート': () =>
    Object.fromEntries(
      (['mil', 'jis'] as const).map((st) => [
        st,
        Object.fromEntries(
          TYPES.map((t) => [
            t,
            [gateShape(t, t === 'not' ? 1 : 2, st), sha([1, 3, 5].map((n) => gateShape(t, n, st)).join())],
          ]),
        ),
      ]),
    ),
  'svg/miniGate': () => [
    miniGate('and', 1, 2),
    miniGate('xnor', 3, 4, 'jis'),
    miniGate('not', 5, 6, 'mil', 1),
    miniGate('or', 7, 8, 'mil', 3),
  ],
  'svg/circuitSvg 小さい回路': () => Object.fromEntries(['not', 'ha'].map((id) => [id, circuitSvg(SAMPLE[id], 'mil')])),
  'svg/circuitSvg 全サンプル': () =>
    Object.fromEntries(
      SAMPLES.map((c) => {
        const m = circuitSvg(c, 'mil'),
          j = circuitSvg(c, 'jis');
        return [c.id, `${m.length} ${sha(m)} ${j.length} ${sha(j)}`];
      }),
    ),
  'svg/chartRows': () =>
    Object.fromEntries(
      SAMPLES.filter((c) => ['haz', 'dff'].includes(c.id)).map((c) => [
        c.id,
        { plain: chartRows(c, false), mid: chartRows(c, true) },
      ]),
    ),
  'svg/chartSvg 波形': () => {
    const c = SAMPLE.haz,
      { hs } = drive(c, 8, 3),
      rows = chartRows(c, true),
      base: ChartOpt = { w: 360, nt: '01', wave: 'sq', sel: null, hov: null };
    const out: Record<string, unknown> = {};
    for (const w of ['sq', 'tr', 'fill', 'num'] as Wave[]) {
      const r = chartSvg(rows, hs.slice(-24), { ...base, wave: w });
      out[w] = { geo: r.geo, len: r.svg.length, sha: sha(r.svg) };
    }
    const full = chartSvg(rows, hs.slice(-12), { ...base, w: 200, nt: 'LH', wave: 'num', sel: 3, hov: 5 });
    return { out, full: full.svg, geo: full.geo };
  },
  'svg/chartSvg 小さい記録': () => {
    const c = SAMPLE.ha,
      { hs } = drive(c, 3, 1),
      r = chartSvg(chartRows(c, false), hs, { w: 100, nt: '01', wave: 'fill', sel: 1, hov: 1 });
    return { n: hs.length, geo: r.geo, svg: r.svg };
  },
};

export default scenes;
