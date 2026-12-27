/**
 * リスト・キュー・スタックのページのエントリポイント。追加と取り出しの手順を先に記録し、再生で 1 手ずつ図と音へ出す。
 * 表示は 単独（1 行）・比較（複数の行を同時に）・一覧（1 行と計算量の表）の 3 つ
 */

import { type BarShape, SHAPES } from '@lib/algo/bar-shapes';
import { SortAudio, TONE_MAX } from '@lib/algo/sort-audio';
import { autoPause } from '@lib/music/auto-pause';
import { comma } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { bindStepTransport, StepClock } from '@lib/ui/step-player';
import { store, stored, storeToggle } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';
import { onThemeChange } from '@lib/ui/theme';
import { type Cell, drawFig, readColors, rowAt } from './fig';
import {
  barVals,
  baseTokens,
  canRun,
  DEFS,
  type Def,
  defOf,
  type Frame,
  type OpKey,
  type Rule,
  type RuleIn,
  type RuleOut,
  runTrace,
  type Token,
  VM,
} from './model';
import { countText, N_SHOW, opColumns, orderHtml } from './ops';
import { type Key, SIZE, SPEED, VOL } from './params';

initToolPage();

type Mode = 'one' | 'cmp' | 'list';
type Pat = 'bulk' | 'mix';

const def = (id: string): Def => defOf(id) ?? DEFS[0];
const isShape = (v: unknown): v is BarShape => SHAPES.some((s) => s[0] === v);
/** バーが入口・出口を通る速さの上限（回/秒）。これより速いと通る前に次へ進むので、直進させる */
const VIA_MAX = 30;
/** 一覧の表から操作を見るときに、先に入れておくバーの割合 */
const PRE_RATE = 2 / 3;

/* ---------- 状態 ---------- */
const root = $('#ls');
const cv = $<HTMLCanvasElement>('#ls-cv');
const audio = new SortAudio();
let cur = defOf(String(stored('cur')))?.id ?? 'stack';
let sel = loadSel(stored('sel'));
let shape: BarShape =
  storedOneOf(
    'shape',
    SHAPES.map((s) => s[0]),
  ) ?? 'ramp';
const rules: Record<string, Rule> = (stored('rules') as Record<string, Rule>) ?? {};
let n = SIZE.v;
let rate = SPEED.v;
let seed = 3;
let tokens: Token[] = [];
/** 始める前に入れておくバーの数 */
let pre = 0;
/** 手で操作したか・一覧の表から操作を選んだか（リセットできる間） */
let manual = false;
let cells: Cell[] = [];
let step = 0;
let hear = 0;
let booted = false;

let snap = true;
let animT = 0;

function loadSel(v: unknown): string[] {
  const a = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!defOf(x)) : [];
  return a.length ? DEFS.map((d) => d.id).filter((id) => a.includes(id)) : ['stack', 'queue', 'sll'];
}
/** データ構造の今の決まり。選べない場所が残っていれば、そのデータ構造の既定値に戻す */
function ruleOf(d: Def): Rule | undefined {
  if (!d.rule) return undefined;
  const r = rules[d.id] ?? d.rule;
  return d.noIn?.includes(r.in) ? { in: d.rule.in, out: r.out } : r;
}

/* ---------- 選択肢 ---------- */
const modeCh = new Choice<Mode>($('#ls-mode'), (m) => changeMode(m));
let mode: Mode = modeCh.value;
const patCh = new Choice<Pat>($('#p-pat'), () => {
  if (booted) startOver();
});
const inCh = new Choice<RuleIn>($('#ls-ri'), (v) => setRule('in', v));
const outCh = new Choice<RuleOut>($('#ls-ro'), (v) => setRule('out', v));
const pg = new ParamGroup<Key>([SPEED, SIZE, VOL], (v, k) => {
  rate = v.sp;
  audio.vol(v.vol);
  n = v.n;
  if (!booted) return;
  if (k === 'n') startOver();
});

/* ---------- 実行 ---------- */
function shownDefs(): Def[] {
  return mode === 'cmp' ? sel.map(def) : [def(cur)];
}
function buildCells(): void {
  const vals = barVals(shape, n, seed);
  cells = shownDefs().map((d) => ({
    trace: runTrace(d, { n, vals, tokens, pre, rule: ruleOf(d), seed }),
    pos: new Map(),
  }));
  if (hear >= cells.length) hear = 0;
}
const maxStep = (): number => cells.reduce((m, c) => Math.max(m, c.trace.frames.length - 1), 0);
const frameOf = (c: Cell, s = step): Frame => c.trace.frames[Math.min(s, c.trace.frames.length - 1)];

/** 記録し直す。位置は at へ移る */
function rebuild(at = 0): void {
  buildCells();
  step = Math.min(at, maxStep());
  clock.acc = 0;
  snap = true;
  syncReset();
  syncAll();
  clock.paint();
}
/** 手での操作を捨て、今の設定で初めから */
function startOver(): void {
  clock.set(false);
  tokens = baseTokens(patCh.value, n, seed);
  pre = 0;
  manual = false;
  rebuild(0);
}
function setRule(key: 'in' | 'out', v: RuleIn | RuleOut): void {
  if (!booted) return;
  for (const d of shownDefs()) {
    if (!d.rule || (key === 'in' && d.noIn?.includes(v as RuleIn))) continue;
    rules[d.id] = { ...(ruleOf(d) as Rule), [key]: v };
  }
  store('rules', rules);
  const was = clock.playing;
  clock.set(false);
  rebuild(step);
  syncRules();
  if (was) clock.set(true);
}

/* ---------- 再生 ---------- */
const clock = new StepClock({
  frame: (dt) => advance(dt),
  draw: (now) => draw(now),
  onStart: () => audio.ready(),
  onChange: () => syncStatus(),
});
const bar = bindStepTransport(clock, {
  total: () => maxStep(),
  pos: () => step,
  rate: () => rate,
  seek: (s, sound) => seekTo(s, sound),
});
/** s 手目に鳴らす音（値の列） */
function tonesAt(s: number): number[] {
  const c = cells[hear],
    t = c?.trace;
  if (!t || s >= t.frames.length) return [];
  const f = t.frames[s];
  return [...f.w, ...f.r].map((id) => t.vals[id]);
}
function advance(dt: number): void {
  const k = clock.take(rate, dt);
  if (k <= 0) return;
  const end = maxStep(),
    to = Math.min(end, step + k),
    list: number[] = [],
    stride = Math.max(1, Math.floor((to - step) / TONE_MAX));
  for (let s = step + 1; s <= to; s += stride) list.push(...tonesAt(s));
  step = to;
  audio.play(list, VM, dt, Math.min(0.22, Math.max(0.028, 1.8 / rate)));
  clock.dirty = true;
  if (step >= end) clock.set(false);
}
function seekTo(s: number, sound = false): void {
  const to = Math.max(0, Math.min(maxStep(), Math.round(s)));
  if (Math.abs(to - step) > 1) snap = true;
  step = to;
  if (sound) {
    audio.ready();
    audio.play(tonesAt(step), VM, 0.02, 0.1);
  }
  syncStatus();
  clock.paint();
}

/* ---------- 描く ---------- */
function draw(now: number): void {
  if (!cells.length) return;
  const dt = animT ? Math.min(200, now - animT) : 16,
    tau = Math.max(30, Math.min(450 / rate, 90));
  animT = now;
  clock.moving = drawFig(cv, cells, {
    cmp: mode === 'cmp',
    via: rate <= VIA_MAX,
    hear,
    n,
    step,
    snap: snap || RM.matches,
    k: 1 - Math.exp(-dt / tau),
  });
  snap = false;
  bar.sync();
  syncResults();
  syncStatus();
  if (mode === 'one') syncOps();
}
function syncStatus(): void {
  if (!cells.length) return;
  const end = step >= maxStep(),
    txt = clock.playing ? '実行中' : end && step > 0 ? '完了' : step > 0 ? '一時停止中' : '',
    t = $('#ls-stT');
  $('#ls-led').className = `led${clock.playing ? ' on' : end && step > 0 ? ' ls-ok' : txt ? ' half' : ''}`;
  if (t.textContent !== txt) t.textContent = txt;
  $('#ls-st').hidden = !txt;
}
const avgOf = (f: Frame): string => (f.wN ? `${(f.wS / f.wN).toFixed(1)} 回` : '–');
const maxOf = (f: Frame): string => (f.wN ? `${f.wM} 回` : '–');
const keepOf = (f: Frame): string => (f.outN > 1 ? `${Math.round((f.ord / (f.outN - 1)) * 100)} %` : '–');
const lenOf = (f: Frame): number => f.items.reduce((c: number, v) => (v == null ? c : c + 1), 0);
function syncResults(): void {
  if (mode === 'cmp') {
    cells.forEach((c, i) => {
      const f = frameOf(c),
        tr = $(`#ls-rt tr[data-i="${i}"]`);
      if (!tr) return;
      const td = $$('td', tr);
      td[0].textContent = comma(f.reads + f.writes);
      td[1].textContent = String(lenOf(f));
      td[2].textContent = String(f.max);
      td[3].textContent = avgOf(f);
      td[4].textContent = maxOf(f);
      td[5].textContent = keepOf(f);
    });
    return;
  }
  const f = frameOf(cells[0]);
  $('#ls-say').textContent = f.say;
  $('#o-t').textContent = comma(f.reads + f.writes);
  $('#o-r').textContent = comma(f.reads);
  $('#o-w').textContent = comma(f.writes);
  $('#o-l').textContent = String(lenOf(f));
  $('#o-m').textContent = String(f.max);
  $('#o-a').textContent = avgOf(f);
  $('#o-x').textContent = maxOf(f);
  $('#o-k').textContent = keepOf(f);
  const all = Math.max(1, f.reads + f.writes);
  $('#o-br').style.width = `${(f.reads / all) * 100}%`;
  $('#o-bw').style.width = `${(f.writes / all) * 100}%`;
}

/* ---------- 見出しと選択の表示 ---------- */
function syncAll(): void {
  root.dataset.mode = mode;
  const d = def(cur);
  $('#hd-fig').textContent = mode === 'cmp' ? '比較' : d.name;
  cv.setAttribute('aria-label', mode === 'cmp' ? sel.map((id) => def(id).name).join('・') : d.name);
  $('#ls-an').textContent = mode === 'cmp' ? `${sel.length} / ${DEFS.length}` : '';
  for (const b of $$<HTMLButtonElement>('#ls-str [data-v]'))
    b.setAttribute('aria-pressed', String(mode === 'cmp' ? sel.includes(b.dataset.v ?? '') : b.dataset.v === cur));
  for (const b of $$<HTMLButtonElement>('#ls-shape [data-v]'))
    b.setAttribute('aria-pressed', String(b.dataset.v === shape));
  $('#ls-say').hidden = mode === 'cmp';
  for (const el of $$('#ls [data-for]')) (el as HTMLElement).hidden = el.dataset.for !== d.id;
  syncRules();
  if (mode === 'one') buildOps();
  if (mode === 'cmp') buildRank();
  syncSel();
}
function syncRules(): void {
  const can = shownDefs().filter((d) => d.rule),
    r = can[0] ? ruleOf(can[0]) : undefined,
    off = !r;
  /* 選べないデータ構造では行ごと出さない */
  $('#ls-ri').hidden = off;
  $('#ls-ro').hidden = off;
  if (!r) return;
  inCh.set(r.in);
  outCh.set(r.out);
  inCh.disable(
    'sort',
    can.every((d) => d.noIn?.includes('sort')),
  );
}
function syncReset(): void {
  /* 場所を残して隠す（style.css の [inert]） */
  $('#ls-reset').inert = !manual;
}
function syncSel(): void {
  for (const b of $$('.ls-c.sel')) b.classList.remove('sel');
  document.querySelector(`.ls-c[data-a="${cur}"][data-k="${lastKey}"]`)?.classList.add('sel');
}
let lastKey = '';

/* ---------- 操作のボタン ---------- */
let opsOf = '';
/** データ構造が変わったときだけ作り直す（押したボタンのフォーカスを残す） */
function buildOps(): void {
  const d = def(cur);
  if (opsOf === d.id) return;
  opsOf = d.id;
  $('#ls-note').textContent = `回数は n = ${N_SHOW}${d.ops.some((o) => o.amort) ? '　* 償却' : ''}`;
  $('#ls-ops').innerHTML = opColumns(d)
    .map(
      ([name, ops]) =>
        `<div>${ops.length ? `<h3>${name}</h3>` : ''}${ops
          .map(
            (o) =>
              `<button type="button" data-k="${o.key}"><span>${o.label}</span><i>${orderHtml(o)}</i><small>${countText(d, o)}</small></button>`,
          )
          .join('')}</div>`,
    )
    .join('');
}
function syncOps(): void {
  const c = cells[0],
    f = frameOf(c),
    len = lenOf(f);
  for (const b of $$<HTMLButtonElement>('#ls-ops button')) {
    const op = c.trace.def.ops.find((o) => o.key === b.dataset.k);
    if (op) b.disabled = !canRun(op, len, c.trace.cap);
  }
}
$('#ls-ops').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b || b.disabled) return;
  /* 今の位置までの操作に、押した操作を続ける */
  const f = frameOf(cells[0]);
  tokens = [...tokens.slice(0, f.tok), b.dataset.k as OpKey];
  manual = true;
  clock.set(false);
  const vals = barVals(shape, n, seed),
    d = def(cur),
    first = runTrace(d, { n, vals, tokens, pre, rule: ruleOf(d), seed }).frames.findIndex(
      (x) => x.tok === tokens.length,
    );
  rebuild(Math.max(0, first - 1));
  clock.set(true);
});
$('#ls-reset').addEventListener('click', startOver);

/* ---------- 比較の表 ---------- */
function buildRank(): void {
  $('#ls-rt').innerHTML =
    `<thead><tr><th class="ls-l">データ構造</th><th>読み書き</th><th>現在の要素数</th><th>最大の要素数</th><th>平均の待ち回数</th><th>最長の待ち回数</th><th>追加順の維持率</th></tr></thead><tbody>${cells
      .map(
        (c, i) =>
          `<tr data-i="${i}"><th class="ls-l" scope="row"><button type="button" class="ls-hear" aria-pressed="${i === hear}"><span class="led${i === hear ? ' on' : ''}" aria-hidden="true"></span>${c.trace.def.name}</button></th><td></td><td></td><td></td><td></td><td></td><td></td></tr>`,
      )
      .join('')}</tbody>`;
}
function setHear(i: number): void {
  hear = i;
  audio.ready();
  $$('#ls-rt tr[data-i]').forEach((tr, k) => {
    $('.ls-hear', tr).setAttribute('aria-pressed', String(k === i));
    $('.led', tr).classList.toggle('on', k === i);
  });
  clock.paint();
}
$('#ls-rt').addEventListener('click', (e) => {
  const tr = (e.target as Element).closest<HTMLElement>('tr[data-i]');
  if (tr && (e.target as Element).closest('.ls-hear')) setHear(Number(tr.dataset.i));
});
cv.addEventListener('click', (e) => {
  if (mode !== 'cmp') return;
  const b = cv.getBoundingClientRect(),
    i = rowAt(e.clientY - b.top, cells.length, b.width, true);
  if (i >= 0) setHear(i);
});

/* ---------- 表示の切り替え ---------- */
function changeMode(m: Mode): void {
  if (!booted) return;
  if (mode === 'cmp' && cells[hear]) cur = cells[hear].trace.def.id;
  mode = m;
  if (m === 'cmp' && !sel.includes(cur)) sel = DEFS.map((d) => d.id).filter((id) => sel.includes(id) || id === cur);
  if (m === 'cmp') hear = Math.max(0, sel.indexOf(cur));
  store('cur', cur);
  store('sel', sel);
  startOver();
}
$('#ls-str').addEventListener('click', (e) => {
  const id = (e.target as Element).closest<HTMLElement>('[data-v]')?.dataset.v;
  if (!id) return;
  if (mode === 'cmp') {
    if (sel.includes(id)) {
      if (sel.length > 1) sel = sel.filter((x) => x !== id);
    } else sel = DEFS.map((d) => d.id).filter((x) => sel.includes(x) || x === id);
    store('sel', sel);
  } else {
    cur = id;
    store('cur', cur);
  }
  lastKey = '';
  const was = clock.playing && !manual;
  startOver();
  if (was) clock.set(true);
});
$('#ls-shape').addEventListener('click', (e) => {
  const k = (e.target as Element).closest<HTMLElement>('[data-v]')?.dataset.v;
  if (!isShape(k)) return;
  shape = k;
  store('shape', k);
  const was = clock.playing;
  clock.set(false);
  rebuild(0);
  if (was) clock.set(true);
});
$('#ls-new').addEventListener('click', () => {
  const was = clock.playing;
  seed += 7;
  startOver();
  if (was) clock.set(true);
});

/* ---------- 一覧の表 ---------- */
/** 図を画面の上端へ送る */
const figTop = () => $('.a-fig').scrollIntoView({ block: 'start', behavior: RM.matches ? 'auto' : 'smooth' });
function showOp(key: OpKey): void {
  tokens = [key];
  pre = Math.floor(n * PRE_RATE);
  manual = true;
}
function toCompare(): void {
  mode = 'cmp';
  modeCh.choose('cmp');
  hear = 0;
  store('sel', sel);
  rebuild(0);
  figTop();
  clock.set(true);
}
$('#ls-mx').addEventListener('click', (e) => {
  const t = e.target as Element,
    cell = t.closest<HTMLElement>('.ls-c'),
    row = t.closest<HTMLElement>('.ls-mr'),
    col = t.closest<HTMLElement>('.ls-mh');
  clock.set(false);
  if (cell) {
    cur = cell.dataset.a as string;
    lastKey = cell.dataset.k as string;
    store('cur', cur);
    showOp(cell.dataset.k as OpKey);
    rebuild(0);
    /* 表は図の下にあるので、図の上が画面の外に出ていたら戻す */
    if (cv.getBoundingClientRect().top < 0) figTop();
    clock.set(true);
  } else if (row) {
    cur = row.dataset.a as string;
    store('cur', cur);
    lastKey = '';
    mode = 'one';
    modeCh.choose('one');
    startOver();
    figTop();
  } else if (col) {
    const k = col.dataset.k as OpKey;
    sel = DEFS.filter((d) => d.ops.some((o) => o.key === k)).map((d) => d.id);
    showOp(k);
    toCompare();
  }
});

/* ---------- 再生の操作 ---------- */

/* ---------- 音 ---------- */
$('#ls-snd').addEventListener('click', () => {
  audio.on = !audio.on;
  $('#ls-snd').setAttribute('aria-pressed', String(audio.on));
});
storeToggle($('#ls-snd'));

autoPause(audio, {
  pause: () => clock.set(false),
  hidden: () => clock.set(false),
});

/* ---------- 起動 ---------- */
readColors();
const recolor = () => {
  readColors();
  clock.paint();
};
onThemeChange(recolor);
new ResizeObserver(() => {
  snap = true;
  clock.paint();
}).observe(root);
/* 保存した値を戻したあと（マイクロタスク）に組み立てる */
queueMicrotask(() => {
  booted = true;
  mode = modeCh.value;
  const v = pg.values();
  rate = v.sp;
  n = v.n;
  audio.vol(v.vol);
  startOver();
});
