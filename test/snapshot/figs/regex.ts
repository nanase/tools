import { type FigData, narrate, paint, readColors, type View } from '../../../src/tools/regex/fig';
import {
  type Analysis,
  analyze,
  ENGINES,
  type EngineId,
  isErr,
  PRESETS,
  type Run,
} from '../../../src/tools/regex/model';
import { canvas, type Scenes } from '../support';

const VIEWS: View[] = ['state', 'line', 'table'];

const analysis = (pat: string, text: string): Analysis => {
  const a = analyze(pat, text);
  if (isErr(a)) throw new Error(a.err);
  return a;
};

/** コマの番号を、始め・半ば・終わりから選ぶ */
const framesOf = (r: Run): number[] => [0, Math.floor((r.fr.length - 1) / 2), r.fr.length - 1];

/** 1 つの実行を、3 つの描き方で、始め・半ば・終わりのコマで描く。コマごとの一言も返す */
function paintAll(a: Analysis, text: string, id: EngineId, mini = false, views = VIEWS) {
  const run = a.runs[id],
    say: string[] = [];
  for (const view of views) {
    const cv = canvas(mini ? 300 : 700, mini ? 160 : 300);
    for (const i of run.unsup ? [0] : framesOf(run))
      paint(cv, view, { re: a.re, text, run, i, mini } satisfies FigData);
  }
  if (!run.unsup) for (const i of framesOf(run)) say.push(narrate(a.re, text, run.fr[i], run.alpha));
  return { frames: run.fr.length, steps: run.steps, unsup: run.unsup ?? null, say };
}

/** 5 つの方式を 3 つの描き方で描く。プリセットのパターン、対応していない方式、小さな図（mini） */
export default (): Scenes => {
  readColors();
  const out: Scenes = {};
  const date = PRESETS[1],
    pick = (name: string) => PRESETS.find((p) => p.name === name) ?? PRESETS[0];
  for (const e of ENGINES) out[e.id] = () => paintAll(analysis(date.pat, date.text), date.text, e.id);
  for (const name of ['最長一致', '選択', 'メールアドレス', '状態の増加']) {
    const p = pick(name);
    out[`preset-${p.name}`] = () => paintAll(analysis(p.pat, p.text), p.text, 'bt', false, ['state', 'table']);
  }
  /* 後方参照は NFA・DFA で扱えない */
  const ref = pick('単語の重複');
  out.ref = () => ({
    bt: paintAll(analysis(ref.pat, ref.text), ref.text, 'bt', false, ['line']),
    nfa: paintAll(analysis(ref.pat, ref.text), ref.text, 'nfa', false, ['state']),
  });
  /* 打ち切りまで進む破滅的バックトラック。コマは間引かれて記録される */
  const bad = pick('破滅的バックトラック');
  out.catastrophic = () => paintAll(analysis(bad.pat, bad.text), bad.text, 'bt', false, ['table']);
  out.mini = () => {
    const a = analysis(date.pat, date.text);
    return ENGINES.map((e) => paintAll(a, date.text, e.id, true, ['state']).say.length);
  };
  return out;
};
