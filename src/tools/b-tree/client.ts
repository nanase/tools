/**
 * B木のページのエントリポイント。操作の列を先に記録し、再生で 1 手ずつ図と音へ出す。
 * 工程は追加・検索・範囲・削除の 4 つで、切り替えるとその工程を初めから再生する。
 * 表示は 単独（1 行）・比較（複数の行を同時に）・一覧（1 行と計算量の表）の 3 つ。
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
import { type Avg, average, ENTRY, FILL, inspect, levelsFor, type Shape } from './analysis';
import { BIG_O, DEFS, type Def, type DelMode, defOf, howOf, type Method, type OpKey, STAGES, type Stage } from './defs';
import { type Cell, drawFig, hitAt, readColors } from './fig';
import { makeOps, type Op, type StageOps } from './ops';
import { SIZE, SPEED, VOL } from './params';
import { runTrace } from './run';
import type { Frame } from './trace';

initToolPage();

type By = 'str' | 'm' | 'shape';

const def = (id: string): Def => defOf(id) ?? DEFS[0];
const canBulk = (d: Def): boolean => d.kind === 'b' || d.kind === 'bp';
const canFree = (d: Def): boolean => d.kind === 'bp';
/** 比較の対象が次数のときに並べる次数 */
const CMP_M = [3, 4, 8, 16] as const;
/** 手で足せるキーの数の上限 */
const addMax = (): number => 2 * page.n;
/** 一覧の表の列: 操作・見出し・工程 */
const COLS: readonly (readonly [OpKey, string, Stage])[] = [
  ['find', '検索', 1],
  ['add', '追加', 0],
  ['range', '範囲検索', 2],
];
const stageOfKey = (k: string): Stage => (COLS.find((c) => c[0] === k)?.[2] ?? 0) as Stage;

/* ---------- 状態 ---------- */
/** 手で足した操作を含む操作の列（単独と一覧） */
let ops: StageOps = [[], [], [], []];
let pressCount = 0;

/* スマートフォンの幅では数字が読める 15 個から始める */
const SIZE_NOW = { ...SIZE, v: widthQuery('--max-620').matches ? 15 : SIZE.v };
const page: DsPage<Cell, Stage, number, By> = new DsPage({
  id: 'bt',
  defs: DEFS,
  cur: 'b',
  sel: ['b', 'bp', 'bs', 'bst'],
  stage: 0,
  params: [SPEED, SIZE_NOW, VOL],
  shape: true,
  rankHead: ['読み書き', '読み込み', '書き込み', '段数', '充填率', ...STAGES.map((s) => `${s[1]}の合計`)],
  cells: buildCells,
  span,
  tones: tonesAt,
  vm: (c) => c?.trace.vm ?? 99,
  draw: (cv, cells, o) => drawFig(cv, cells, { ...o, frameOf: (c) => page.frameOf(c) }),
  fresh: () => {
    ops = makeOps(makeKeys(page.shape, page.n, page.seed), page.seed, methodOf(def(page.cur)));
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
  syncMore: syncRows,
  opRows: () => {
    const d = def(page.cur),
      a = avgOf(d);
    return STAGES.map(([k, t]) => [k, t, howOf(d, k), bigO(BIG_O[d.id][k]), countText(a[k])]);
  },
  buildMatrix,
  hit: hitAt,
  describe: (id) => {
    const c = page.cells[0],
      f = page.frameOf(c),
      v = f.N[id];
    if (!v) return null;
    const cap = id === f.root ? c.trace.rootK : c.trace.maxK;
    return `ページ ${v.pg}　キー ${v.k.length} / ${cap}${v.leaf ? '' : `　枝 ${v.c.filter((x) => x >= 0).length}`}`;
  },
  readColors,
  boot: () => buildLevels(),
});

/* ---------- 選択肢 ---------- */
const mCh = new Choice<string>($('#p-m'), () => {
  if (page.booted) page.startOver();
});
const methodCh = new Choice<Method>($('#p-method'), () => {
  if (page.booted) page.startOver();
});
const delCh = new Choice<DelMode>($('#p-del'), () => {
  if (page.booted) page.startOver();
});
const rowsCh = new Choice<string>($('#p-rows'), () => buildLevels());
const pageCh = new Choice<string>($('#p-page'), () => buildLevels());
const mVal = (): number => Number(mCh.value);

/* ---------- 実行 ---------- */
function methodOf(d: Def): Method {
  return canBulk(d) ? methodCh.value : 'add';
}
function traceOf(d: Def, m: number, s: BarShape, list?: StageOps) {
  const { n, seed } = page,
    keys = makeKeys(s, n, seed);
  return runTrace(d, m, list ?? makeOps(keys, seed, methodOf(d)), {
    free: delCh.value === 'empty',
    vm: vmOf(n),
  });
}
function buildCells(): Cell[] {
  const d = def(page.cur),
    { shape } = page;
  let rows: { name: string; t: Cell['trace'] }[];
  if (page.mode !== 'cmp') rows = [{ name: d.name, t: traceOf(d, mVal(), shape, ops) }];
  else if (page.byCh.value === 'm') rows = CMP_M.map((m) => ({ name: `次数 ${m}`, t: traceOf(d, m, shape) }));
  else if (page.byCh.value === 'shape') rows = SHAPES.map(([s, name]) => ({ name, t: traceOf(d, mVal(), s) }));
  else rows = page.sel.map((id) => ({ name: def(id).name, t: traceOf(def(id), mVal(), shape) }));
  shapes = new WeakMap();
  return rows.map((r) => ({ trace: r.t, name: r.name, pos: new Map() }));
}
/** 工程の範囲のコマの番号 */
function span(c: Cell): readonly [number, number] {
  const t = c.trace,
    { stage } = page,
    a = t.starts[stage];
  return [a, stage < 3 ? t.starts[(stage + 1) as Stage] - 1 : t.frames.length - 1];
}
let shapes = new WeakMap<Frame, Shape>();
function shapeOf(c: Cell, f: Frame): Shape {
  let v = shapes.get(f);
  if (!v) {
    v = inspect(c.trace, f);
    shapes.set(f, v);
  }
  return v;
}

/* ---------- 再生 ---------- */
/** s 手目に鳴らす音（キーの列） */
function tonesAt(c: Cell, s: number): number[] {
  const f = page.frameOf(c, s),
    out = [...f.hot, ...f.got];
  if (f.cell) {
    const v = f.N[f.cell[0]]?.k[f.cell[1]];
    if (v != null) out.push(v);
  }
  return out;
}

/* ---------- 描く ---------- */
/** 工程のボタン: 選択中・回数・次に押すボタンの表示 */
function syncStages(): void {
  const one = page.mode !== 'cmp',
    c = page.cells[0];
  for (const b of $$<HTMLButtonElement>('#bt-steps button')) {
    const s = Number(b.dataset.s) as Stage,
      v = c?.trace.totals[s];
    b.setAttribute('aria-pressed', String(page.stage === s));
    $('em', b).textContent = one && v ? `${comma(v.r + v.w)} 回` : '';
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
        return v.r + v.w;
      }),
    );
    cells.forEach((c, i) => {
      const f = page.frameOf(c),
        tr = $(`#bt-rt tr[data-i="${i}"]`),
        cell = $$('.ds-cell')[i],
        [, end] = span(c);
      if (!tr || !cell) return;
      const sum = f.cnt.r + f.cnt.w,
        z = shapeOf(c, f);
      $('em', cell).textContent = `${comma(sum)} 回`;
      cell.toggleAttribute('data-done', c.trace.starts[stage] + step >= end);
      $<HTMLElement>('.ds-cb b', cell).style.width = `${(sum / top) * 100}%`;
      const td = $$('td', tr),
        tot = c.trace.totals;
      td[0].textContent = comma(sum);
      td[1].textContent = comma(f.cnt.r);
      td[2].textContent = comma(f.cnt.w);
      td[3].textContent = String(z.depth);
      td[4].textContent = `${Math.round(z.fill * 100)} %`;
      for (const s of [0, 1, 2, 3] as const) td[5 + s].textContent = comma(tot[s].r + tot[s].w);
    });
    return;
  }
  const c = cells[0],
    f = page.frameOf(c),
    z = shapeOf(c, f);
  $('#o-t').textContent = comma(f.cnt.r + f.cnt.w);
  $('#o-r').textContent = comma(f.cnt.r);
  $('#o-w').textContent = comma(f.cnt.w);
  $('#o-c').textContent = comma(f.cnt.c);
  $('#o-s').textContent = comma(f.cnt.s);
  $('#o-m').textContent = comma(f.cnt.m);
  $('#o-d').textContent = z.depth ? String(z.depth) : '–';
  $('#o-n').textContent = comma(z.nodes);
  $('#o-k').textContent = comma(new Set(z.keys).size);
  $('#o-f').textContent = z.nodes ? `${Math.round(z.fill * 100)} %` : '–';
}

/* ---------- 選択の表示 ---------- */
/** 今のデータ構造で使えない行を無効にし、次数の補足を出す */
function syncRows(): void {
  const d = def(page.cur),
    strCmp = page.strCmp(),
    cmpM = page.mode === 'cmp' && page.byCh.value === 'm',
    m = mVal();
  mCh.setOff((!strCmp && d.kind === 'bst') || cmpM);
  mCh.note(
    d.kind === 'bst' && !strCmp
      ? '二分探索木は 1 ノードに 1 個'
      : d.kind === 'td' && m % 2 && !strCmp
        ? `トップダウン分割は次数 ${m + 1} で実行`
        : m === 3
          ? '2-3 木と同じ'
          : m === 4
            ? '2-3-4 木と同じ'
            : '',
  );
  methodCh.setOff(!strCmp && !canBulk(d), 'B木と B+木だけ');
  if (strCmp) methodCh.note('B木と B+木だけに適用');
  delCh.setOff(!strCmp && !canFree(d), 'B+木だけ');
  if (strCmp) delCh.note('「空になれば解放」は B+木だけに適用');
}

/* ---------- 操作のパネル ---------- */
const avgs = new Map<string, Avg>();
function avgOf(d: Def): Avg {
  const key = `${d.id}:${mVal()}`;
  let v = avgs.get(key);
  if (!v) {
    v = average(d, mVal());
    avgs.set(key, v);
  }
  return v;
}
const countText = (v: number): string => `${v.toFixed(1)} 回`;
function syncOps(): void {
  const c = page.cells[0],
    f = page.frameOf(c),
    size = new Set(shapeOf(c, f).keys).size;
  for (const tr of $$('#bt-ops tr[data-k]')) {
    const k = tr.dataset.k as OpKey;
    $<HTMLButtonElement>('button', tr).disabled = k === 'add' ? size >= addMax() : size === 0;
  }
}
/** 今の木に対する新しい操作 */
function newOp(k: OpKey, have: readonly number[]): Op | null {
  const r = rng(page.seed * 31 + ++pressCount * 17 + 5),
    pick = () => have[Math.floor(r() * have.length)],
    vm = vmOf(page.n);
  if (k === 'add') {
    const used = new Set(have),
      free: number[] = [];
    for (let v = 1; v <= vm; v++) if (!used.has(v)) free.push(v);
    return free.length ? { t: 'add', k: free[Math.floor(r() * free.length)] } : null;
  }
  if (!have.length) return null;
  if (k === 'find') return { t: 'find', k: pick() };
  if (k === 'del') return { t: 'del', k: pick() };
  const s = [...have].sort((a, b) => a - b),
    a = Math.floor(r() * s.length);
  return { t: 'range', lo: s[a], hi: s[Math.min(s.length - 1, a + 2 + Math.floor(r() * 8))] };
}
$('#bt-ops').addEventListener('click', (e) => {
  const t = e.target as Element,
    b = t.closest<HTMLButtonElement>('button'),
    tr = t.closest<HTMLElement>('tr[data-k]');
  if (!b || !tr || b.disabled) return;
  /* 今の位置までの操作に、押した操作を続ける */
  const k = tr.dataset.k as OpKey,
    c = page.cells[0],
    f = page.frameOf(c),
    op = newOp(k, [...new Set(shapeOf(c, f).keys)]);
  if (!op) return;
  const list = ops.map((a) => [...a]) as unknown as [Op[], Op[], Op[], Op[]],
    { stage } = page;
  /* 別の種類の操作も今の工程に続ける。木の続きから動かすため */
  list[stage] = [...list[stage].slice(0, f.tok), op];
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
  const head = `<thead><tr><th></th>${COLS.map(([k, t]) => `<th scope="col"><button type="button" class="ds-mh" data-k="${k}" title="データ構造を比較">${t}</button></th>`).join('')}<th scope="col" title="1 回の追加で書くページの数。キー 31 個の実測">書く<br>ページ</th><th scope="col" title="ノードの枠に入っているキーの割合。キー 31 個の実測">充填率</th><th scope="col" title="キー 31 個の実測">段数</th></tr></thead>`,
    body = DEFS.map((d) => {
      const a = avgOf(d);
      return `<tr><th scope="row"><button type="button" class="ds-mr" data-a="${d.id}">${d.name}</button></th>${COLS.map(([k]) => `<td><button type="button" class="ds-c${BIG_O[d.id][k] === 'O(n)' ? ' on' : ''}" data-a="${d.id}" data-k="${k}" title="${d.name}: ${k}">${bigO(BIG_O[d.id][k])}</button></td>`).join('')}<td class="ds-st">${a.wr.toFixed(1)}</td><td class="ds-st">${Math.round(a.fill * 100)} %</td><td class="ds-st">${a.depth.toFixed(1)}</td></tr>`;
    }).join('');
  $('#bt-mx').innerHTML = `${head}<tbody>${body}</tbody>`;
}

/* ---------- データベースの段数 ---------- */
function buildLevels(): void {
  const v = levelsFor(Number(rowsCh.value), Number(pageCh.value)),
    bar = (t: string, x: number, on: boolean) =>
      `<div class="bt-lvr${on ? ' on' : ''}"><span>${t}</span><span class="bt-lvb"><b style="width:${(x / v.bin) * 100}%"></b></span><em>${x} 段</em></div>`;
  $('#bt-lv').innerHTML =
    bar('二分探索木', v.bin, false) +
    bar(`B+木 次数 ${v.fan}`, v.bt, true) +
    `<p class="bt-lvn">キーとポインタで ${ENTRY} バイト・充填率 ${Math.round(FILL * 100)} %</p>`;
}

page.boot();
