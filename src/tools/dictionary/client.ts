/**
 * ディクショナリのページのエントリポイント。操作の列を先に記録し、再生で 1 手ずつ図と音へ出す。
 * 工程は追加・検索・削除の 3 つで、切り替えるとその工程を初めから再生する。
 * 表示は 単独（1 つの表）・比較（複数の表を同時に）・一覧（1 つの表と計算量の表）の 3 つ。
 * 再生とパネルの組み立ては lib/algo/ds-page.ts が行う
 */

import { DsPage } from '@lib/algo/ds-page';
import { comma } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { bigO } from '@lib/ui/big-o';
import { widthQuery } from '@lib/ui/breakpoints';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { type Cell, describe, drawFig, hitAt, readColors, shapeOf } from './fig';
import {
  type Avg,
  average,
  BIG_O,
  DEFS,
  type Def,
  defOf,
  freshKey,
  HASHES,
  type HashKey,
  howOf,
  type KeySet,
  keyOk,
  loadText,
  makeKeys,
  makeOps,
  meaningOf,
  type Op,
  type OpKey,
  runTrace,
  SETS,
  STAGES,
  type Stage,
  type StageOps,
} from './model';
import { SIZE, SPEED, VOL } from './params';

initToolPage();

type By = 'str' | 'hash';

const def = (id: string): Def => defOf(id) ?? DEFS[0];
/** 手で足せるキーの数の上限 */
const addMax = (): number => 2 * page.n + 8;
/** 一覧の表の列: 操作・見出し・工程 */
const COLS: readonly (readonly [OpKey, string, Stage])[] = [
  ['find', '検索', 1],
  ['add', '追加', 0],
  ['del', '削除', 2],
];
const stageOfKey = (k: string): Stage => (COLS.find((c) => c[0] === k)?.[2] ?? 0) as Stage;

/* ---------- 状態 ---------- */
const inK = $<HTMLInputElement>('#dc-k');
const inV = $<HTMLInputElement>('#dc-v');
/** 手で足した操作を含む操作の列（単独と一覧） */
let ops: StageOps = [[], [], []];
let pressCount = 0;

/* スマートフォンの幅では 12 個から始める */
const SIZE_NOW = { ...SIZE, v: widthQuery('--max-620').matches ? 12 : SIZE.v };
const page: DsPage<Cell, Stage, string, By> = new DsPage({
  id: 'dc',
  defs: DEFS,
  cur: 'chain',
  sel: DEFS.map((d) => d.id),
  stage: 0,
  params: [SPEED, SIZE_NOW, VOL],
  shape: false,
  rankHead: ['調べた回数と移動', '調べた回数', '移動', '負荷率', '最大', ...STAGES.map((s) => `${s[1]}の合計`)],
  cells: buildCells,
  span,
  tones: (c, s) => {
    const f = page.frameOf(c, s);
    return [...f.look, ...f.put, ...f.got].slice(0, 2).map((a) => (a[1] as number) + 1);
  },
  vm: (c) => {
    if (!c) return 8;
    const f = page.frameOf(c);
    return c.trace.def.kind === 'list' ? Math.max(8, c.trace.maxE) : f.M;
  },
  draw: (cv, cells, o) => {
    if (page.mode === 'list') markRow();
    return drawFig(cv, cells, { ...o, frameOf: (c) => page.frameOf(c) });
  },
  fresh: () => {
    ops = opsOf(setCh.value);
  },
  freshDone: suggest,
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
      bigO(BIG_O[d.kind][k][0]),
      `調べた ${a[k].p.toFixed(1)}<br>移動 ${a[k].mv.toFixed(1)}`,
    ]);
  },
  buildMatrix,
  hit: hitAt,
  describe: (k) => {
    const c = page.cells[0];
    return describe(c.trace, page.frameOf(c), k) || null;
  },
  readColors,
});

/* ---------- 選択肢 ---------- */
const setCh = new Choice<KeySet>($('#p-set'), () => {
  if (page.booted) page.startOver();
});
const hashCh = new Choice<HashKey>($('#p-hash'), () => {
  if (page.booted) page.startOver();
});
const growCh = new Choice<string>($('#p-grow'), () => {
  if (page.booted) page.startOver();
});
const optOf = (hash: HashKey = hashCh.value) => ({ n: page.n, hash, grow: growCh.value === '1' });

/* ---------- 実行 ---------- */
const opsOf = (set: KeySet): StageOps => makeOps(makeKeys(set, page.n, page.seed), set, page.seed);
function buildCells(): Cell[] {
  const d = def(page.cur);
  let rows: { name: string; t: Cell['trace'] }[];
  if (page.mode !== 'cmp') rows = [{ name: d.name, t: runTrace(d, ops, optOf()) }];
  else if (page.byCh.value === 'hash')
    rows = SETS.flatMap(([set, sn]) =>
      HASHES.map(([hk, hn]) => ({ name: `${sn}・${hn}`, t: runTrace(d, opsOf(set), optOf(hk)) })),
    );
  else rows = page.sel.map((id) => ({ name: def(id).name, t: runTrace(def(id), opsOf(setCh.value), optOf()) }));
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
/** 工程のボタン: 選択中・回数・次に押すボタンの表示 */
function syncStages(): void {
  const one = page.mode !== 'cmp',
    c = page.cells[0];
  for (const b of $$<HTMLButtonElement>('#dc-steps button')) {
    const s = Number(b.dataset.s) as Stage,
      v = c?.trace.totals[s];
    b.setAttribute('aria-pressed', String(page.stage === s));
    $('em', b).textContent = one && v ? `${comma(v.p + v.mv)} 回` : '';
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
        return v.p + v.mv;
      }),
    );
    cells.forEach((c, i) => {
      const f = page.frameOf(c),
        tr = $(`#dc-rt tr[data-i="${i}"]`),
        cell = $$('.ds-cell')[i],
        [, end] = span(c);
      if (!tr || !cell) return;
      const sum = f.cnt.p + f.cnt.mv,
        z = shapeOf(f, c.trace),
        list = c.trace.def.kind === 'list';
      $('em', cell).textContent = `${comma(sum)} 回`;
      cell.toggleAttribute('data-done', c.trace.starts[stage] + step >= end);
      $<HTMLElement>('.ds-cb b', cell).style.width = `${(sum / top) * 100}%`;
      const td = $$('td', tr),
        tot = c.trace.totals;
      td[0].textContent = comma(sum);
      td[1].textContent = comma(f.cnt.p);
      td[2].textContent = comma(f.cnt.mv);
      td[3].textContent = list ? '–' : z.load.toFixed(2);
      td[4].textContent = z.n ? String(z.max) : '–';
      for (const s of [0, 1, 2] as const) td[5 + s].textContent = comma(tot[s].p + tot[s].mv);
    });
    return;
  }
  const c = cells[0],
    f = page.frameOf(c),
    z = shapeOf(f, c.trace),
    d = c.trace.def,
    list = d.kind === 'list';
  $('#o-p').textContent = comma(f.cnt.p);
  $('#o-mv').textContent = comma(f.cnt.mv);
  $('#o-n').textContent = comma(z.n);
  $('#o-m').textContent = list ? '–' : comma(f.M);
  $('#o-lf').textContent = list ? '–' : z.load.toFixed(2);
  $('#o-lm').textContent = list ? '–' : growCh.value === '1' ? loadText(d) : 'なし';
  /* 負荷率のメーター。上限の目印は、拡張しないときと配列では出さない */
  const meter = $<HTMLElement>('#dc-load');
  meter.toggleAttribute('data-off', list);
  meter.style.setProperty('--v', `${Math.min(1, z.load) * 100}%`);
  meter.toggleAttribute('data-lim', !list && growCh.value === '1');
  meter.style.setProperty('--lim', `${d.load * 100}%`);
  $('#o-mean').textContent = z.n ? z.mean.toFixed(2) : '–';
  $('#o-max').textContent = z.n ? String(z.max) : '–';
  $('#o-tb').textContent = d.kind === 'open' || d.kind === 'compact' ? comma(z.tomb) : '–';
}

/* ---------- 操作のパネル ---------- */
const avgs = new Map<string, Avg>();
function avgOf(d: Def): Avg {
  const key = `${d.id}:${hashCh.value}:${growCh.value}`;
  let v = avgs.get(key);
  if (!v) {
    v = average(d, hashCh.value, growCh.value === '1');
    avgs.set(key, v);
  }
  return v;
}
/** 入力のキー。英小文字と数字だけにそろえる */
const keyNow = (): string => inK.value.trim().toLowerCase();
function syncOps(): void {
  const z = shapeOf(page.frameOf(page.cells[0]), page.cells[0].trace),
    k = keyNow(),
    ok = keyOk(k);
  inK.setAttribute('aria-invalid', String(!!k && !ok));
  for (const tr of $$('#dc-ops tr[data-k]')) {
    const t = tr.dataset.k as OpKey;
    $<HTMLButtonElement>('button', tr).disabled =
      !ok || (t === 'add' ? z.n >= addMax() || z.at.has(k) : t === 'del' ? !z.n : false);
  }
}
/** 入力欄に表にない新しいキーを入れる */
function suggest(): void {
  if (!page.cells.length || page.mode === 'cmp') return;
  const t = page.cells[0].trace,
    z = shapeOf(t.frames[t.frames.length - 1], t),
    k = freshKey(setCh.value, [...z.at.keys(), ...t.keys], page.seed * 31 + ++pressCount * 17);
  if (!k) return;
  inK.value = k;
  inV.value = meaningOf(k);
  syncOps();
}
inK.addEventListener('input', () => {
  const k = keyNow();
  if (keyOk(k)) inV.value = page.cells[0]?.trace.vals.get(k) ?? meaningOf(k);
  syncOps();
});
$('#dc-ops').addEventListener('click', (e) => {
  const t = e.target as Element,
    b = t.closest<HTMLButtonElement>('button'),
    tr = t.closest<HTMLElement>('tr[data-k]');
  if (!b || !tr || b.disabled) return;
  const k = tr.dataset.k as OpKey,
    key = keyNow(),
    f = page.frameOf(page.cells[0]);
  if (!keyOk(key)) return;
  const v = inV.value.trim().slice(0, 12),
    op: Op = k === 'add' && v && v !== meaningOf(key) ? { t: k, k: key, v } : { t: k, k: key },
    { stage, step } = page;
  /* 今の位置までの操作に、押した操作を続ける */
  const list = ops.map((a) => [...a]) as unknown as [Op[], Op[], Op[]];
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
  if (k === 'add') suggest();
});

/* ---------- 一覧の表 ---------- */
/** 図に出しているデータ構造の行にマークを付ける */
function markRow(): void {
  for (const b of $$('#dc-mx .ds-mr')) b.closest('tr')?.classList.toggle('dc-now', b.dataset.a === page.cur);
}
function buildMatrix(): void {
  const head = `<thead><tr><th></th>${COLS.map(([k, t]) => `<th scope="col"><button type="button" class="ds-mh" data-k="${k}" title="データ構造を比較">${t}</button></th>`).join('')}<th scope="col">負荷率の<br>上限</th><th scope="col">挿入順</th><th scope="col" title="英単語 24 個を 8 通り試した検索 1 回の平均">検索の<br>調べた回数</th></tr></thead>`,
    body = DEFS.map((d) => {
      const o = BIG_O[d.kind];
      return `<tr><th scope="row"><button type="button" class="ds-mr" data-a="${d.id}">${d.name}</button></th>${COLS.map(([k]) => `<td><button type="button" class="ds-c${o[k][0] === 'O(n)' ? ' on' : ''}" data-a="${d.id}" data-k="${k}" title="${d.name}: ${k}">${bigO(o[k][0])}<small>最悪 ${bigO(o[k][1])}</small></button></td>`).join('')}<td class="ds-st">${loadText(d)}</td><td class="ds-st">${o.ord}</td><td class="ds-st">${avgOf(d).find.p.toFixed(1)}</td></tr>`;
    }).join('');
  $('#dc-mx').innerHTML = `${head}<tbody>${body}</tbody>`;
}

page.boot();
