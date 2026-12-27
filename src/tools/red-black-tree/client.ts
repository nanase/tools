/**
 * 赤黒木のページのエントリポイント。操作の列を先に記録し、再生で 1 手ずつ図と音へ出す。
 * 工程は追加・検索・削除の 3 つで、切り替えるとその工程を初めから再生する。
 * 表示は 単独（1 つの木）・比較（複数の木を同時に）・一覧（1 つの木と計算量の表）の 3 つ。
 * 再生とパネルの組み立ては lib/algo/ds-page.ts が行う
 */

import type { BarShape } from '@lib/algo/bar-shapes';
import { SHAPES } from '@lib/algo/bar-shapes';
import { DsPage } from '@lib/algo/ds-page';
import { makeKeys, vmOf } from '@lib/algo/tree-keys';
import { comma } from '@lib/num/format';
import { mulberry32 as rng } from '@lib/num/rng';
import { initToolPage } from '@lib/page/tool-page';
import { bigO } from '@lib/ui/big-o';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { type Cell, drawFig, hitAt, readColors, shapeOf } from './fig';
import {
  type Avg,
  average,
  BIG_O,
  boundOf,
  DEFS,
  type Def,
  defOf,
  howOf,
  makeOps,
  type Op,
  type OpKey,
  runTrace,
  STAGES,
  type Stage,
  type StageOps,
} from './model';
import { SIZE, SPEED, VOL } from './params';

initToolPage();

type By = 'str' | 'shape';

const def = (id: string): Def => defOf(id) ?? DEFS[0];
/** 手で足せるキーの数の上限 */
const addMax = (): number => 2 * page.n;
const COLOR = ['黒', '赤', ''] as const;
/** 一覧の表の列: 操作・見出し・工程 */
const COLS: readonly (readonly [OpKey, string, Stage])[] = [
  ['find', '検索', 1],
  ['add', '追加', 0],
  ['del', '削除', 2],
];
const stageOfKey = (k: string): Stage => (COLS.find((c) => c[0] === k)?.[2] ?? 0) as Stage;

/* ---------- 状態 ---------- */
/** 手で足した操作を含む操作の列（単独と一覧） */
let ops: StageOps = [[], [], []];
/** 工程ごとの操作の数。手で足した操作は含まない（比較） */
let counts: readonly number[] = [0, 0, 0];
let pressCount = 0;

/* スマートフォンの幅では数字が読める 15 個から始める */
const SIZE_NOW = { ...SIZE, v: widthQuery('--max-620').matches ? 15 : SIZE.v };
const page: DsPage<Cell, Stage, number, By> = new DsPage({
  id: 'rb',
  defs: DEFS,
  cur: 'rb',
  sel: DEFS.map((d) => d.id),
  stage: 0,
  params: [SPEED, SIZE_NOW, VOL],
  shape: true,
  rankHead: ['比較と回転', '比較', '回転', '色の変更', '高さ', ...STAGES.map((s) => `${s[1]}の合計`)],
  cells: buildCells,
  span,
  tones: (c, s) => {
    const f = page.frameOf(c, s);
    return [...f.cmp, ...f.mov, ...f.got];
  },
  vm: (c) => c?.trace.vm ?? 99,
  draw: (cv, cells, o) =>
    drawFig(cv, cells, {
      ...o,
      frameOf: (c) => page.frameOf(c),
      nil: nilCh.value === '1',
      start: page.stage === 0 && page.step === 0,
    }),
  fresh: () => {
    ops = makeOps(makeKeys(page.shape, page.n, page.seed), page.seed);
    counts = ops.map((o) => o.length);
  },
  toStage: (v) => {
    page.enter(Number(v) as Stage);
    page.syncAll();
    page.clock.paint();
  },
  pickOp: (k) => page.enter(stageOfKey(k)),
  runOp: () => page.startOver(),
  syncResults,
  syncStages,
  syncOps,
  opRows: () => {
    const d = def(page.cur),
      a = avgOf(d);
    return STAGES.map(([k, t]) => [
      k,
      t,
      howOf(d, k),
      bigO(BIG_O[d.id][k]),
      `比較 ${a[k].c.toFixed(1)}<br>回転 ${a[k].rot.toFixed(1)}`,
    ]);
  },
  fillOps: (rows) => {
    for (const [k, , how, big, count] of rows) {
      const tr = $(`#rb-ops tr[data-k="${k}"]`);
      $('.rb-txt', tr).textContent = how;
      $('.ds-oo', tr).innerHTML = big;
      $('.ds-on', tr).innerHTML = count;
    }
  },
  buildMatrix,
  hit: hitAt,
  describe: (k) => {
    const c = page.cells[0],
      f = page.frameOf(c),
      v = f.N[k],
      z = shapeOf(f);
    if (!v) return null;
    const kind = c.trace.def.kind,
      extra = kind === 'avl' ? `　左右の高さの差 ${v.i}` : kind === 'aa' ? `　段 ${v.i}` : '';
    return `${k}${COLOR[v.c] ? `　${COLOR[v.c]}` : ''}　深さ ${z.depth[k]}${extra}`;
  },
  readColors,
});

/* ---------- 選択肢 ---------- */
const nilCh = new Choice<string>($('#p-nil'), () => page.clock.paint());

/* ---------- 実行 ---------- */
function traceOf(d: Def, s: BarShape, list?: StageOps) {
  return runTrace(d, list ?? makeOps(makeKeys(s, page.n, page.seed), page.seed));
}
function buildCells(): Cell[] {
  const d = def(page.cur),
    { shape } = page;
  let rows: { name: string; t: Cell['trace'] }[];
  if (page.mode !== 'cmp') rows = [{ name: d.name, t: traceOf(d, shape, ops) }];
  else if (page.byCh.value === 'shape') rows = SHAPES.map(([s, name]) => ({ name, t: traceOf(d, s) }));
  else rows = page.sel.map((id) => ({ name: def(id).name, t: traceOf(def(id), shape) }));
  return rows.map((r) => ({ trace: r.t, name: r.name, pos: new Map() }));
}
/** 工程の範囲のコマの番号 */
function span(c: Cell): readonly [number, number] {
  const t = c.trace,
    { stage } = page,
    a = t.starts[stage];
  return [a, stage < 2 ? t.starts[(stage + 1) as Stage] - 1 : t.frames.length - 1];
}

/* ---------- 描く ---------- */
/** 工程のボタン: 選択中・個数・次に押すボタンの表示。工程の回数は同じ行の下の段に出す */
function syncStages(): void {
  const one = page.mode !== 'cmp',
    c = page.cells[0];
  for (const b of $$<HTMLButtonElement>('#rb-steps button[data-s]')) {
    const s = Number(b.dataset.s) as Stage,
      v = c?.trace.totals[s];
    b.setAttribute('aria-pressed', String(page.stage === s));
    $('i', b).textContent = `${one ? ops[s].length : counts[s]} 個`;
    $(`#rb-ops tr[data-k="${STAGES[s][0]}"] em`).textContent = one && v ? `合計 ${comma(v.c + v.rot)} 回` : '';
    b.classList.toggle('next', s === page.stage + 1 && page.step >= page.maxStep());
  }
}
function syncResults(): void {
  const { cells, stage, step } = page;
  if (page.mode === 'cmp') {
    const top = Math.max(
      1,
      ...cells.map((c) => {
        const v = c.trace.totals[stage];
        return v.c + v.rot;
      }),
    );
    cells.forEach((c, i) => {
      const f = page.frameOf(c),
        tr = $(`#rb-rt tr[data-i="${i}"]`),
        cell = $$('.ds-cell')[i],
        [, end] = span(c);
      if (!tr || !cell) return;
      const sum = f.cnt.c + f.cnt.rot,
        z = shapeOf(f);
      $('em', cell).textContent = `${comma(sum)} 回`;
      cell.toggleAttribute('data-done', c.trace.starts[stage] + step >= end);
      $<HTMLElement>('.ds-cb b', cell).style.width = `${(sum / top) * 100}%`;
      const td = $$('td', tr),
        tot = c.trace.totals;
      td[0].textContent = comma(sum);
      td[1].textContent = comma(f.cnt.c);
      td[2].textContent = comma(f.cnt.rot);
      td[3].textContent = c.trace.def.fam ? comma(f.cnt.pt) : '–';
      td[4].textContent = z.n ? String(z.h) : '–';
      for (const s of [0, 1, 2] as const) td[5 + s].textContent = comma(tot[s].c + tot[s].rot);
    });
    return;
  }
  const c = cells[0],
    f = page.frameOf(c),
    z = shapeOf(f),
    d = c.trace.def;
  $('#o-t').textContent = comma(f.cnt.c + f.cnt.rot);
  $('#o-c').textContent = comma(f.cnt.c);
  $('#o-r').textContent = comma(f.cnt.rot);
  $('#o-p').textContent = d.fam ? comma(f.cnt.pt) : '–';
  $('#o-h').textContent = z.n ? String(z.h) : '–';
  $('#o-b').textContent = z.n ? (d.kind === 'bst' ? String(z.n) : boundOf(d.kind, z.n).toFixed(1)) : '–';
  $('#o-lo').textContent = z.n ? String(Math.ceil(Math.log2(z.n + 1))) : '–';
  $('#o-bh').textContent = d.fam && z.n ? String(z.bh) : '–';
  $('#o-n').textContent = comma(z.n);
}

/* ---------- 操作のパネル ---------- */
const avgs = new Map<string, Avg>();
function avgOf(d: Def): Avg {
  let v = avgs.get(d.id);
  if (!v) {
    v = average(d);
    avgs.set(d.id, v);
  }
  return v;
}
function syncOps(): void {
  const size = shapeOf(page.frameOf(page.cells[0])).n;
  for (const tr of $$('#rb-ops tr[data-k]')) {
    const k = tr.dataset.k as OpKey;
    $<HTMLButtonElement>('.rb-one', tr).disabled = k === 'add' ? size >= addMax() : size === 0;
  }
}
/** 今の木に対する新しい操作 */
function newOp(k: OpKey, have: readonly number[]): Op | null {
  const r = rng(page.seed * 31 + ++pressCount * 17 + 5),
    vm = vmOf(page.n);
  if (k === 'add') {
    const used = new Set(have),
      free: number[] = [];
    for (let v = 1; v <= vm; v++) if (!used.has(v)) free.push(v);
    return free.length ? { t: 'add', k: free[Math.floor(r() * free.length)] } : null;
  }
  if (!have.length) return null;
  return { t: k, k: have[Math.floor(r() * have.length)] };
}
$('#rb-ops').addEventListener('click', (e) => {
  const t = e.target as Element,
    b = t.closest<HTMLButtonElement>('.rb-one'),
    tr = t.closest<HTMLElement>('tr[data-k]');
  if (!b || !tr || b.disabled) return;
  /* 今の位置までの操作に、押した操作を続ける */
  const k = tr.dataset.k as OpKey,
    f = page.frameOf(page.cells[0]),
    op = newOp(k, shapeOf(f).order);
  if (!op) return;
  const list = ops.map((a) => [...a]) as unknown as [Op[], Op[], Op[]],
    { stage, step } = page;
  /* 別の種類の操作も今の工程に続ける。木の続きから動かすため */
  list[stage] = [...list[stage].slice(0, f.tok < 0 && step > 0 ? list[stage].length : f.tok + 1), op];
  ops = list;
  page.manual = true;
  page.clock.set(false);
  page.buildCells();
  const t2 = page.cells[0].trace,
    [a] = span(page.cells[0]),
    first = t2.frames.findIndex((x, i) => i >= a && x.tok === list[stage].length - 1);
  page.rebuild(Math.max(0, first - a));
  page.clock.set(true);
});

/* ---------- 一覧の表 ---------- */
function buildMatrix(): void {
  const head = `<thead><tr><th></th>${COLS.map(([k, t]) => `<th scope="col"><button type="button" class="ds-mh" data-k="${k}" title="データ構造を比較">${t}</button></th>`).join('')}<th scope="col">高さの<br>上限</th><th scope="col" title="1 回の追加・削除での回転の数">回転</th><th scope="col" title="キー 31 個を 8 通り入れた平均">高さ</th></tr></thead>`,
    body = DEFS.map((d) => {
      const o = BIG_O[d.id];
      return `<tr><th scope="row"><button type="button" class="ds-mr" data-a="${d.id}">${d.name}</button></th>${COLS.map(([k]) => `<td><button type="button" class="ds-c${o[k] === 'O(n)' ? ' on' : ''}" data-a="${d.id}" data-k="${k}" title="${d.name}: ${k}">${bigO(o[k])}</button></td>`).join('')}<td class="ds-st">${bigO(o.h)}</td><td class="ds-st">${bigO(o.rot)}</td><td class="ds-st">${avgOf(d).h.toFixed(1)}</td></tr>`;
    }).join('');
  $('#rb-mx').innerHTML = `${head}<tbody>${body}</tbody>`;
}

page.boot();
