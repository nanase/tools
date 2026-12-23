/**
 * relay-logic の計算の固定。circuits（23 の回路の定義）・net（接点の網から図と辺を組み立てる・電流の通り道・真理値表）・parts（ランプと立体のリレーの絵）・sim（リレーを時間で進める）・svg（回路と時間の図の文字列）。
 * リレー 1 個の動き（relay.ts）は sim から通る。SVG は座標を丸めた文字列の長さとハッシュで固定する。
 * audio・sfx（音）・how（しくみの小さな図）・client は対象外
 */
import { createHash } from 'node:crypto';
import { circuitOf, DEF, DEFS, GROUPS, lbOf } from '../../../src/tools/relay-logic/circuits';
import {
  buildCircuit,
  type Circuit,
  type Contacts,
  conduct,
  IN_COL,
  IN_ROW,
  ideal,
  loadsOn,
  RELAY_BOX,
} from '../../../src/tools/relay-logic/net';
import { armature, lamp, relay } from '../../../src/tools/relay-logic/parts';
import { Sim } from '../../../src/tools/relay-logic/sim';
import {
  bladeAngle,
  type ChartRow,
  ccTip,
  chartSvg,
  circuitSvg,
  flowRuns,
  legendHtml,
  linkEnds,
} from '../../../src/tools/relay-logic/svg';
import { roundNums, type Scenes, str } from '../support';

/** 値の JSON のハッシュ（構造の変化を見つける） */
const hash = (v: unknown): string => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 10);

const build = (id: string): Circuit => circuitOf(DEF[id]);
const ids = DEFS.map((d) => d.id);
const isSeq = (id: string): boolean => DEF[id].g === 'seq';

/** 入力の全部の組み合わせ（入力の並びの先頭が上位の桁） */
function combos(id: string): Record<string, number>[] {
  const ins = DEF[id].ins,
    n = ins.length;
  return Array.from({ length: 1 << n }, (_, k) =>
    Object.fromEntries(ins.map((q, j) => [q.id, (k >> (n - 1 - j)) & 1])),
  );
}

/** 負荷の辺（添字と名前） */
const loadsOf = (G: Circuit): { i: number; lb: string }[] =>
  G.E.flatMap((e, i) => (e.k === 'load' ? [{ i, lb: e.ld.kind === 'lamp' ? e.ld.lb : e.ld.id }] : []));

/** Sim を台本どおりに進めて、各段の終わりの状態を返す。台本は [入力の id, 値, 進める ms] */
function run(id: string, script: [string, number, number][], settle = false) {
  const d = DEF[id],
    G = build(id),
    sim = new Sim(d, G),
    log: string[] = [];
  sim.log = (k, t, v) => log.push(`${k}@${Math.round(t * 1000) / 1000}=${v}`);
  const f = (v: number): number => Math.round(v * 1e4) / 1e4;
  /** 1 行の文字: 時刻・入力・リレーごとの段階と接点・コンデンサ・点いているランプ */
  const snap = (): string => {
    const rs = Object.entries(sim.R).map(
      ([k, r]) =>
        `${k}:${r.ph}${r.a ? 'a' : ''}${r.b ? 'b' : ''} x${f(r.x)}${r.exOff ? ` q${f(r.q)} ic${f(r.ic)}` : ''}`,
    );
    const lit = loadsOf(G)
      .filter(({ i }) => sim.lit.has(i))
      .map((l) => l.lb);
    return `t${f(sim.t)} in[${Object.entries(sim.inp)
      .map(([k, v]) => k + v)
      .join(' ')}] ${rs.join(' ')} lit[${lit.join(',')}]${sim.idle ? ' idle' : ''}`;
  };
  const steps: string[] = [snap()];
  let events = 0;
  const kinds: string[] = [];
  for (const [k, v, ms] of script) {
    if (k) sim.set(k, v);
    const ev = sim.advance(ms);
    events += ev.length;
    for (const e of ev) kinds.push(`${e.r.id}:${e.k}`);
    steps.push(snap());
  }
  if (settle) sim.settle(500);
  return { steps, events, kinds, final: snap(), log };
}

const scenes: Scenes = {
  'circuits/定義と札': () => ({
    groups: GROUPS,
    defs: DEFS.map(
      (d) =>
        `${d.id} ${d.g} ${d.name}／${d.sub} ins[${d.ins.map((q) => `${q.id}/${q.lb}/${q.kind}/${q.rn ?? ''}/${q.col ?? ''}`).join(' ')}] rungs${d.rungs.length} loads[${d.rungs.flatMap((r) => r.loads.map((l) => (l.kind === 'lamp' ? `lamp:${l.lb}` : `${l.kind}:${l.id}`))).join(' ')}] speed${d.speed ?? '-'} delay${d.delay ?? '-'} init${JSON.stringify(d.init ?? {})} net${hash(d.rungs)}`,
    ),
  }),
  'circuits/lbOf': () => [lbOf(DEF.stairs, 'F1'), lbOf(DEF.stairs, 'F2'), lbOf(DEF.and, 'A'), lbOf(DEF.and, '?')],
  'circuits/hint': () => {
    const hints = (id: string, cases: Record<string, number>[]) => {
      const s = new Sim(DEF[id], build(id));
      return cases.map((inp) => {
        for (const [k, v] of Object.entries(inp)) s.set(k, v);
        s.advance(60);
        return { inp, hint: DEF[id].hint?.(s.inp, s.R) };
      });
    };
    return {
      rst: hints('rst', [{ SET: 1 }, { SET: 0 }, { SET: 1, RST: 1 }, { SET: 0, RST: 0 }]),
      setp: hints('setp', [
        { SET: 1, RST: 1 },
        { SET: 0, RST: 0 },
      ]),
      il: hints('il', [{ FW: 1 }, { FW: 0, RV: 1 }, { RV: 0, STP: 1 }]),
      buzz: hints('buzz', [{ RUN: 1 }, { RUN: 0 }]),
      tff: hints('tff', [{ PB: 1 }, { PB: 0 }]),
      offd: hints('offd', [{ PB: 1 }, { PB: 0 }]),
    };
  },

  'net/buildCircuit 全回路の形': () =>
    Object.fromEntries(
      ids.map((id) => {
        const G = build(id);
        return [
          id,
          `E${G.E.length}:${hash(G.E)} D${G.D.length}:${hash(G.D)} W${G.W} H${G.H} top${G.top} cols${G.cols} ${G.src}→${G.sink} bat${G.bat} J${G.J.length} O${G.O.length} L${G.L.length}:${hash([G.J, G.O, G.L])}`,
        ];
      }),
    ),
  'net/buildCircuit 入力なし・段なしの境目': () => {
    const G = buildCircuit(DEF.and.rungs, 0, false);
    return { W: G.W, H: G.H, top: G.top, cols: G.cols, E: G.E.length };
  },
  'net/定数': () => ({ IN_COL, IN_ROW, RELAY_BOX }),
  'net/loadsOn 真理値表 基本と組み合わせ': () =>
    Object.fromEntries(
      ids
        .filter((id) => !isSeq(id))
        .map((id) => {
          const G = build(id),
            lds = loadsOf(G);
          return [
            id,
            combos(id).map((v) => {
              const on = loadsOn(G, ideal(v));
              return `${Object.values(v).join('')}:${lds.map((l) => +on.has(l.i)).join('')}`;
            }),
          ];
        }),
    ),
  'net/loadsOn 順序回路の段の入力に理想の接点': () =>
    Object.fromEntries(
      ids.filter(isSeq).map((id) => {
        const G = build(id),
          lds = loadsOf(G);
        return [
          id,
          combos(id).map((v) => {
            const on = loadsOn(G, ideal(v));
            return `${Object.values(v).join('')}:${lds.map((l) => +on.has(l.i)).join('')}`;
          }),
        ];
      }),
    ),
  'net/conduct 通る辺と向き': () => {
    const pick: [string, Record<string, number>][] = [
      ['and', { A: 1, B: 1 }],
      ['and', { A: 1, B: 0 }],
      ['xor', { A: 1, B: 0 }],
      ['xor', { A: 1, B: 1 }],
      ['full', { A: 1, B: 1, C: 0 }],
      ['mux', { D0: 0, D1: 1, S: 1 }],
      ['deco', { A: 1, B: 0 }],
      ['stairs', { F1: 0, F2: 1 }],
      ['eq', { A1: 1, A0: 0, B1: 1, B0: 0 }],
    ];
    return pick.map(([id, v]) => {
      const on = conduct(build(id), ideal(v));
      return {
        id,
        v,
        n: on.size,
        fwd: [...on].filter(([, d]) => d === 1).map(([i]) => i),
        back: [...on].filter(([, d]) => d === -1).map(([i]) => i),
      };
    });
  },
  'net/conduct 電池につながらない': () => [...conduct(build('and'), ideal({ A: 0, B: 0 }))],
  'net/ideal': () => {
    const c: Contacts = ideal({ A: 1, B: 0 });
    return [c('A'), c('B'), c('Z')];
  },

  'sim/基本回路を全部の入力で': () =>
    Object.fromEntries(
      ids
        .filter((id) => !isSeq(id))
        .map((id) => {
          const d = DEF[id];
          const r = run(
            id,
            d.ins.flatMap((q): [string, number, number][] => [
              [q.id, 1, 30],
              [q.id, 0, 30],
              [q.id, 1, 30],
            ]),
            true,
          );
          return [id, { final: r.final, events: r.events, log: r.log.length }];
        }),
    ),
  'sim/AND の細かい動き': () =>
    run('and', [
      ['A', 1, 3],
      ['B', 1, 3],
      ['', 0, 3],
      ['', 0, 3],
      ['', 0, 20],
      ['A', 0, 20],
    ]),
  'sim/XOR のリレーの音の出来事': () =>
    run('xor', [
      ['A', 1, 20],
      ['B', 1, 20],
      ['A', 0, 20],
      ['B', 0, 20],
    ]),
  'sim/自己保持 リセット優先': () =>
    run('rst', [
      ['SET', 1, 30],
      ['SET', 0, 30],
      ['RST', 1, 30],
      ['RST', 0, 30],
      ['SET', 1, 30],
      ['RST', 1, 30],
      ['SET', 0, 30],
      ['RST', 0, 30],
    ]),
  'sim/自己保持 セット優先': () =>
    run('setp', [
      ['SET', 1, 30],
      ['SET', 0, 30],
      ['RST', 1, 30],
      ['RST', 0, 30],
      ['SET', 1, 30],
      ['RST', 1, 30],
      ['SET', 0, 30],
    ]),
  'sim/インターロック': () =>
    run('il', [
      ['FW', 1, 30],
      ['FW', 0, 30],
      ['RV', 1, 30],
      ['RV', 0, 30],
      ['STP', 1, 30],
      ['STP', 0, 30],
      ['FW', 1, 30],
      ['FW', 0, 5],
      ['RV', 1, 30],
    ]),
  'sim/T フリップフロップ 4 回押す': () =>
    run('tff', [
      ['PB', 1, 30],
      ['PB', 0, 30],
      ['PB', 1, 30],
      ['PB', 0, 30],
      ['PB', 1, 30],
      ['PB', 0, 30],
      ['PB', 1, 30],
      ['PB', 0, 30],
    ]),
  'sim/ブザーの発振': () => {
    const r = run('buzz', [
      ['', 0, 400],
      ['RUN', 0, 100],
      ['RUN', 1, 100],
    ]);
    return {
      steps: r.steps,
      events: r.events,
      kinds: r.kinds.slice(0, 16),
      n: r.kinds.length,
      log: r.log.slice(0, 16),
      nLog: r.log.length,
    };
  },
  'sim/遅れて切れる回路': () =>
    run('offd', [
      ['PB', 1, 100],
      ['PB', 1, 400],
      ['PB', 0, 200],
      ['PB', 0, 800],
      ['PB', 0, 800],
      ['PB', 1, 50],
      ['PB', 0, 10],
      ['PB', 1, 30],
    ]),
  'sim/settle と idle': () => {
    const s = new Sim(DEF.and, build('and'));
    const a = s.idle;
    s.set('A', 1);
    s.set('B', 1);
    const b = s.idle;
    s.settle(5);
    const c = { t: s.t, idle: s.idle };
    s.settle(500);
    return { a, b, c, d: { t: s.t, idle: s.idle, lit: s.lit.size } };
  },
  'sim/set 同じ値と初期値': () => {
    const s = new Sim(DEF.and, build('and'));
    const log: string[] = [];
    s.log = (k, t, v) => log.push(`${k}@${t}=${v}`);
    s.set('A', 1);
    s.set('A', 1);
    s.set('B', 0);
    return { inp: s.inp, log };
  },

  'svg/circuitSvg 全回路': () =>
    Object.fromEntries(ids.map((id) => [id, str(roundNums(circuitSvg(DEF[id], build(id))))])),
  'svg/circuitSvg 1 回路の先頭': () => roundNums(circuitSvg(DEF.rst, build('rst'))).slice(0, 700),
  'svg/flowRuns': () =>
    Object.fromEntries(
      ['and', 'xor', 'deco', 'rst', 'offd'].map((id) => {
        const r = flowRuns(build(id));
        return [
          id,
          {
            n: r.length,
            caps: r.filter((x) => x.cap).length,
            coils: r.filter((x) => x.coil).length,
            all: str(JSON.stringify(r)),
          },
        ];
      }),
    ),
  'svg/legendHtml': () => Object.fromEntries(ids.map((id) => [id, str(legendHtml(DEF[id], build(id)))])),
  'parts/lamp relay armature': () => ({
    lamp: lamp(10, 20),
    relay: str(relay(5, 7, 'R1')),
    arm: [0, 0.25, 0.5, 1].map((x) => str(armature(x))),
  }),
  'svg/linkEnds': () => {
    const out: unknown[] = [];
    for (const id of ids) {
      const G = build(id);
      for (const [i, j] of G.L.slice(0, 2))
        out.push({
          id,
          e: linkEnds(G.D[i], G.D[j], () => ({ a: false, b: true, x: 0 })),
          on: linkEnds(G.D[i], G.D[j], () => ({ a: true, b: false, x: 1 })),
        });
    }
    return out;
  },
  'svg/ccTip bladeAngle': () => {
    const d = { com: [0, 0] as [number, number], st: [44, 0] as [number, number], cr: [44, 18] as [number, number] };
    return {
      tip: [
        [true, false, 1],
        [false, true, 0],
        [false, false, 0.5],
        [false, false, 0],
        [false, false, 1],
      ].map(([a, b, x]) => ccTip(d, a as boolean, b as boolean, x as number)),
      blade: (['a', 'b'] as const).flatMap((t) =>
        [true, false].flatMap((c) => [0, 0.3, 1].map((x) => ({ t, c, x, ang: bladeAngle(t, c, x) }))),
      ),
    };
  },
  'svg/chartSvg': () => {
    const rows: ChartRow[] = [
      {
        lb: 'A',
        k: 'in',
        ev: [
          [100, 1],
          [2500, 0],
          [4200, 1],
          [9000, 0],
        ],
      },
      {
        lb: 'R1',
        k: 'rel',
        ev: [
          [108, 1],
          [2508, 0],
          [4208, 1],
        ],
      },
      {
        lb: 'ランプ',
        k: 'out',
        ev: [
          [110, 1],
          [2510, 1],
          [4210, 0],
        ],
      },
      { lb: '空', k: 'out', ev: [] },
    ];
    return {
      a: roundNums(chartSvg(rows, 10000, 10000, 480)),
      b: str(roundNums(chartSvg(rows, 5000, 8000, 100))),
      c: str(roundNums(chartSvg([], 0, 4000, 300))),
    };
  },
};

export default scenes;
