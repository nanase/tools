import { METHODS, type MethodId, RULES, SAMPLES } from '../../../src/tools/expression-parsing/defs';
import { type Cell, drawFig, framesOf, readColors } from '../../../src/tools/expression-parsing/fig';
import { build } from '../../../src/tools/expression-parsing/model';
import { canvas, type Scenes } from '../support';

const rule = (id: string) => RULES.find((r) => r.id === id) ?? RULES[0];

/** 長さ len の工程の、始め・半ば・終わりのコマ */
const stepsOf = (len: number): number[] => [0, Math.floor((len - 1) / 2), len - 1];

function stages(src: string, ruleId: string, method: MethodId) {
  const trace = build(src, rule(ruleId), method),
    cell: Cell = { trace, name: '', pos: new Map() },
    cv = canvas(700, 480);
  const moving: boolean[] = [];
  for (const stage of ['lex', 'parse', 'calc'] as const) {
    const len = stage === 'lex' ? trace.lex.length : framesOf(trace, stage).length;
    for (const step of stepsOf(len))
      moving.push(drawFig(cv, [cell], { cmp: false, stage, step, now: 0, rate: 2, snap: true }));
  }
  /* 位置を引き継いだまま次の手へ進め、動いている最中を描く */
  const mid = drawFig(cv, [cell], { cmp: false, stage: 'parse', step: 2, now: 0, rate: 2, snap: false });
  return { frames: [trace.lex.length, trace.parse.length, trace.calc.length], ans: trace.ans, mid, moving };
}

/** 6 つの方式と、順位の決まり・エラーの式を、字句・構文・計算の始め・半ば・終わりで描く。比較の枠（cmp）も */
export default (): Scenes => {
  readColors();
  const out: Scenes = {};
  for (const m of METHODS) out[m.id] = () => stages(SAMPLES[0][0], 'std', m.id);
  for (const r of RULES.slice(1, 4)) out[`rule-${r.id}`] = () => stages(SAMPLES[4][0], r.id, 'sy');
  out.err = () => stages(SAMPLES[8][0], 'std', 'sr');
  out.err2 = () => stages(SAMPLES[9][0], 'std', 'rd');
  out.cmp = () => {
    const cells: Cell[] = RULES.slice(0, 4).map((r) => ({
      trace: build(SAMPLES[0][0], r, 'sy'),
      name: r.name,
      cv: canvas(340, 260),
      pos: new Map(),
    }));
    return [3, 8].map((step) =>
      drawFig(canvas(700, 400), cells, { cmp: true, stage: 'parse', step, now: 0, rate: 2, snap: true }),
    );
  };
  return out;
};
