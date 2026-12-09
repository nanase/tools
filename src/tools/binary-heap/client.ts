/**
 * 二分ヒープのページの入口。操作の列を先に記録し、再生で 1 手ずつ図と音へ出す。
 * 格納とソートは別の工程で、切り替えるとその工程を初めから再生する。
 * 表示は 単独（1 行）・比較（複数の行を同時に）・一覧（1 行と計算量の表）の 3 つ。
 * 再生と枠の組み立ては lib/algo/ds-page.ts が受け持つ
 */

import { DsPage } from '@lib/algo/ds-page';
import { comma } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { bigO } from '@lib/ui/big-o';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { type Cell, drawFig, hitAt, readColors } from './fig';
import {
  ADD_MAX,
  BIG_O,
  barVals,
  countOp,
  DEFS,
  type Def,
  defOf,
  howOf,
  KEYS,
  type Method,
  type OpKey,
  opName,
  parentOf,
  runTrace,
  sortTokens,
  storeTokens,
  type Trace,
  totalOf,
  VM,
} from './model';
import { SIZE, SPEED, VOL } from './params';

initToolPage();

/** 工程。op は一覧の表から選んだ操作だけを実行している間 */
type Stage = 'store' | 'sort' | 'op';
type By = 'build' | 'str';
/** 比較の行の組み立て */
interface Spec {
  def: Def;
  name: string;
  /** その行の格納の操作 */
  storeT: OpKey[];
  pre: OpKey[];
  tokens: OpKey[];
}
interface HeapCell extends Cell {
  /** この工程を終えたときの回数（比較の回数のバーの目盛り） */
  total: number;
  totStore: number;
  totSort: number;
}

const lastCount = (t: Trace): number => {
  const z = t.frames[t.frames.length - 1];
  return z.cmp + z.mov;
};
const def = (id: string): Def => defOf(id) ?? DEFS[0];
/** 操作の表で回数を見せる要素数 */
const N_SHOW = 31;
/** 一覧の表から操作を見るときに、先に入れておく要素の割合 */
const PRE_RATE = 2 / 3;
const METHODS: readonly (readonly [Method, string])[] = [
  ['add', '1 個ずつ追加'],
  ['build', 'まとめて構築'],
];

/* ---------- 状態 ---------- */
/** 格納の操作（手で足した操作を含む） */
let storeT: OpKey[] = [];
let pre: OpKey[] = [];
let tokens: OpKey[] = [];

const page: DsPage<HeapCell, Stage, number, By> = new DsPage({
  id: 'hp',
  defs: DEFS,
  cur: 'bin',
  sel: ['bin', 'pr', 'fb', 'ar'],
  stage: 'store',
  params: [SPEED, SIZE, VOL],
  shape: true,
  lockStr: true,
  stopOnMatrix: true,
  rankHead: ['比較と移動', '比較', '移動', '要素数', '条件違反の枝', '格納の合計', 'ソートの合計', '合計'],
  cells: buildCells,
  span: (c) => [0, c.trace.frames.length - 1],
  tones: tonesAt,
  vm: () => VM,
  draw: (cv, cells, o) => drawFig(cv, cells, { ...o, step: page.step }),
  fresh: () => {
    storeT = storeTokens(methodCh.value, page.n);
    enter(page.stage === 'op' ? 'store' : page.stage);
  },
  toStage: (v) => {
    enter(v as Stage);
    page.rebuild(0);
  },
  pickOp: (k) => showOp(k as OpKey),
  runOp: () => page.rebuild(0),
  syncResults,
  syncStages,
  syncOps,
  opRows: () => {
    const d = def(page.cur);
    return KEYS.map(([k]) => [k, opName(k, isMax()), howOf(d, k), bigO(BIG_O[d.id][k]), countText(countOf(d, k))]);
  },
  canHover: () => !!page.cells[0]?.trace.def.d,
  hit: hitAt,
  describe: (idx) => {
    const c = page.cells[0],
      f = page.frameOf(c),
      d = c.trace.def.d,
      kids: number[] = [];
    for (let k = 1; k <= d; k++) if (d * idx + k < f.h.length) kids.push(d * idx + k);
    return `添字 ${idx}　親 ${idx > 0 ? parentOf(idx, d) : 'なし'}　子 ${kids.length ? kids.join('・') : 'なし'}`;
  },
  readColors,
});

/* ---------- 選択肢 ---------- */
const methodCh = new Choice<Method>($('#p-method'), () => {
  if (page.booted) page.startOver();
});
const dirCh = new Choice<'max' | 'min'>($('#p-dir'), () => {
  if (!page.booted) return;
  counts.clear();
  page.startOver();
});
const isMax = (): boolean => dirCh.value === 'max';

/* ---------- 実行 ---------- */
const END_SAY: Record<Stage, string | undefined> = {
  store: '格納 完了',
  sort: 'ソート 完了',
  op: undefined,
};
const baseOpt = (vals: number[]) => ({ vals, max: isMax(), seed: page.seed });
function specOf(d: Def, name: string, st: OpKey[], vals: number[]): Spec {
  if (page.stage === 'op') return { def: d, name, storeT: st, pre, tokens };
  return page.stage === 'sort'
    ? { def: d, name, storeT: st, pre: st, tokens: sortTokens(d, baseOpt(vals), st) }
    : { def: d, name, storeT: st, pre: [], tokens: st };
}
function specs(vals: number[]): Spec[] {
  if (page.mode !== 'cmp') {
    const d = def(page.cur);
    return [{ def: d, name: d.name, storeT, pre, tokens }];
  }
  if (page.byCh.value === 'build')
    return METHODS.map(([m, name]) => specOf(def('bin'), name, storeTokens(m, page.n), vals));
  return page.sel.map((id) => specOf(def(id), def(id).name, storeT, vals));
}
function buildCells(): HeapCell[] {
  const vals = barVals(page.shape, page.n, page.seed);
  return specs(vals).map((s) => {
    const trace = runTrace(s.def, {
      ...baseOpt(vals),
      tokens: s.tokens,
      pre: s.pre,
      endSay: END_SAY[page.stage],
    });
    return {
      trace,
      name: s.name,
      pos: new Map(),
      total: lastCount(trace),
      totStore: totalOf(s.def, { ...baseOpt(vals), tokens: s.storeT }),
      totSort: totalOf(s.def, {
        ...baseOpt(vals),
        pre: s.storeT,
        tokens: sortTokens(s.def, baseOpt(vals), s.storeT),
      }),
    };
  });
}

/** 工程に入る: 格納はいつも空から、ソートは格納の結果から始める */
function enter(s: Stage): void {
  page.stage = s;
  if (s === 'store') {
    pre = [];
    tokens = [...storeT];
  } else if (s === 'sort') {
    pre = [...storeT];
    tokens = sortTokens(def(page.cur), baseOpt(barVals(page.shape, page.n, page.seed)), storeT);
  }
}

/* ---------- 再生 ---------- */
/** s 手目に鳴らす音（値の列） */
function tonesAt(c: HeapCell, s: number): number[] {
  const t = c.trace;
  if (s >= t.frames.length) return [];
  const f = t.frames[s];
  return [...f.w, ...f.r].map((id) => t.vals[id]);
}

/* ---------- 描く ---------- */
/** 工程のボタン: 選択中・回数・次に押すボタンの印 */
function syncStages(): void {
  const one = page.mode !== 'cmp',
    c = page.cells[0],
    tree = !one || c?.trace.def.kind !== 'array';
  for (const b of $$<HTMLButtonElement>('#hp-steps button')) {
    const s = b.dataset.s as Stage;
    b.setAttribute('aria-pressed', String(page.stage === s));
    $('em', b).textContent = one && c ? `${comma(s === 'store' ? c.totStore : c.totSort)} 回` : '';
    $('span', b).textContent =
      s === 'store'
        ? one && tree
          ? '全部を木に入れる'
          : '全部を入れる'
        : one && tree
          ? '根から順に取り出す'
          : '順に取り出す';
    b.classList.toggle('next', s === 'sort' && page.stage === 'store' && page.step >= page.maxStep());
  }
}
const maxTotal = (): number => Math.max(1, ...page.cells.map((c) => c.total));
function syncResults(): void {
  const { cells, step } = page;
  if (page.mode === 'cmp') {
    cells.forEach((c, i) => {
      const f = page.frameOf(c),
        tr = $(`#hp-rt tr[data-i="${i}"]`),
        cell = $$('.ds-cell')[i];
      if (!tr || !cell) return;
      $('em', cell).textContent = `${comma(f.cmp + f.mov)} 回`;
      cell.toggleAttribute('data-done', step >= c.trace.frames.length - 1);
      $<HTMLElement>('.ds-cb b', cell).style.width = `${((f.cmp + f.mov) / maxTotal()) * 100}%`;
      const td = $$('td', tr);
      td[0].textContent = comma(f.cmp + f.mov);
      td[1].textContent = comma(f.cmp);
      td[2].textContent = comma(f.mov);
      td[3].textContent = String(f.h.length);
      td[4].textContent = c.trace.def.kind === 'array' ? '–' : String(f.bad);
      td[5].textContent = comma(c.totStore);
      td[6].textContent = comma(c.totSort);
      td[7].textContent = comma(c.totStore + c.totSort);
    });
    return;
  }
  const c = cells[0],
    f = page.frameOf(c),
    t = c.trace,
    d = t.def;
  $('#o-t').textContent = comma(f.cmp + f.mov);
  $('#o-c').textContent = comma(f.cmp);
  $('#o-m').textContent = comma(f.mov);
  $('#o-l').textContent = String(f.h.length);
  $('#o-v').textContent = d.kind === 'array' ? '–' : String(f.depth);
  $('#o-b').textContent = d.kind === 'array' ? '–' : String(f.bad);
  const vals = f.h.map((id) => t.vals[id]);
  $('#o-pkL').textContent = isMax() ? '最大値' : '最小値';
  $('#o-pk').textContent = vals.length ? String(isMax() ? Math.max(...vals) : Math.min(...vals)) : '–';
  $('#o-s1').textContent = comma(c.totStore);
  $('#o-s2').textContent = comma(c.totSort);
  $('#o-s').textContent = comma(c.totStore + c.totSort);
}

/* ---------- 操作の枠 ---------- */
const counts = new Map<string, number>();
function countOf(d: Def, k: OpKey): number {
  const key = `${d.id}:${k}`;
  let c = counts.get(key);
  if (c === undefined) {
    c = countOp(d, k, N_SHOW, isMax());
    counts.set(key, c);
  }
  return c;
}
const countText = (v: number): string => `${Number.isInteger(v) ? v : v.toFixed(1)} 回`;
function syncOps(): void {
  const c = page.cells[0],
    f = page.frameOf(c),
    empty = !f.h.length,
    waiting = f.next < c.trace.n;
  for (const tr of $$('#hp-ops tr[data-k]')) {
    const k = tr.dataset.k as OpKey;
    $<HTMLButtonElement>('button', tr).disabled =
      k === 'build' ? !waiting : k === 'add' ? f.h.length >= ADD_MAX : empty;
  }
}
$('#hp-ops').addEventListener('click', (e) => {
  const t = e.target as Element,
    b = t.closest<HTMLButtonElement>('button'),
    tr = t.closest<HTMLElement>('tr[data-k]');
  if (!b || !tr || b.disabled) return;
  /* 今の位置までの操作に、押した操作を続ける */
  const f = page.frameOf(page.cells[0]);
  tokens = [...tokens.slice(0, f.tok), tr.dataset.k as OpKey];
  if (page.stage === 'store') storeT = [...tokens];
  page.manual = true;
  page.clock.set(false);
  const first = runTrace(def(page.cur), {
    ...baseOpt(barVals(page.shape, page.n, page.seed)),
    tokens,
    pre,
  }).frames.findIndex((x) => x.tok === tokens.length);
  page.rebuild(Math.max(0, first - 1));
  page.clock.set(true);
});

/* ---------- 一覧の表 ---------- */
function showOp(key: OpKey): void {
  page.stage = 'op';
  tokens = [key];
  pre = key === 'build' ? [] : Array(Math.floor(page.n * PRE_RATE)).fill('add');
  page.manual = true;
}

page.boot();
