/**
 * ブロックプログラムのページのエントリポイント。盤にブロックを並べ、開始から流して目標の音の並びを鳴らす。
 * 盤・流れ・課題は model.ts、絵は art.ts、拍の割り振りは beat.ts、箱の吹き出しの置き場所は bubble.ts、
 * 丸いメニューの並べ方は pie.ts、音は sound.ts。
 *
 * - 編集はいつでもできる。盤の中身が実際に変わったときだけ演奏を最初の状態に戻し、実行中なら最初から鳴らし直す
 * - 実行中に箱に入ると、全体の盤はそのままに、箱のブロックのそばへ中身を吹き出しで開く（T3「切り替えない」）
 * - 箱に入る・出るの動きを挟んでも、音と音の間隔（1 拍）は変えない（beat.ts）
 * - 解いた課題・今の課題・課題ごとの盤・速さ・音の切り替えを保存する（design/pages/block-program.md）
 */

import { autoPause } from '@lib/music/auto-pause';
import { initToolPage } from '@lib/page/tool-page';
import { $ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { forget, store, stored, storeToggle } from '@lib/ui/store';
import { hintHTML, icon, REST_ICON, swCtx, swRowHTML, swTile, tile } from './art';
import { type Beat, beatStep, placeCue, planBeat, trDur as trDurOf } from './beat';
import { BH, bestBubble, type Ctx, cellInBubble, grow, impIn, type Placed, type Rect, tailSVG } from './bubble';
import {
  autoDir,
  begin,
  boxName,
  CELLS,
  COLS,
  clone,
  D,
  DIR_NAMES,
  type Doc,
  describe,
  drop,
  fresh,
  hardInitial,
  hasEnds,
  initial,
  isBox,
  isNote,
  key,
  MAX_DOC,
  type Machine,
  type Mark,
  match,
  NOTE_NAMES,
  nameOf,
  nextPos,
  num,
  OLD_IDS,
  probe,
  readDoc,
  removeBox,
  TASKS,
  type Task,
  tick,
  V,
  verdict,
  wrap,
} from './model';
import { arcAngles, boxChoices, DEL_ANGLE, delRadius, ringBoxes } from './pie';
import { BlockAudio, type EditSound } from './sound';

initToolPage();

/* ---------- 状態 ---------- */

interface Snap {
  doc: Doc;
  trail: number[];
  brush: string;
  guide: number | null;
}
interface Workspace extends Snap {
  history: Snap[];
  /** 丸いメニューを開いているマス */
  sel: number | null;
}
/** 実行中の流れ。order は全体の盤で通った順、boxAt は開いている箱のマス（深さごと） */
interface Run extends Machine {
  order: number[];
  boxAt: number[];
  beat: Beat;
  bubbleCache?: Map<string, Lay[]>;
}
interface Lay extends Placed {
  a: Rect;
  k: number;
}
/** 丸いメニュー。layer は吹き出しの深さ（実行中に吹き出しのマスから開いたとき）、back は閉じたあとの道筋 */
interface Pie {
  p: number;
  layer: string | null | undefined;
  sel?: number;
  back?: number[] | null;
}

const root = $('#bp');
const el = <T extends HTMLElement = HTMLElement>(id: string): T => $<T>(`#bp-${id}`, root);
const boardEl = el('board'),
  layersEl = el('layers'),
  cursorEl = el('cursor'),
  pieEl = el('pie'),
  dialog = el<HTMLDialogElement>('dialog'),
  speedEl = el<HTMLSelectElement>('speed');

const audio = new BlockAudio();
let index = 0;
/** むずかしいモード（開始とゴールだけの盤から始める）。盤と解いた記録はモードごとに持つ */
let hard = false;
const workspacesOf: Record<'n' | 'h', (Workspace | undefined)[]> = { n: [], h: [] };
const solvedOf: Record<'n' | 'h', Set<number>> = { n: new Set(), h: new Set() };
const mode = (): 'n' | 'h' => (hard ? 'h' : 'n');
const ws = (): (Workspace | undefined)[] => workspacesOf[mode()];
const solved = (): Set<number> => solvedOf[mode()];
/** ヒントの文を出しているか。課題を替えると隠す */
let hintOpen = false;
let w: Workspace;
let machine: Run | null = null;
let running = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let previewTimer: ReturnType<typeof setTimeout> | undefined;
let preview = -1;
let noteMessage = '';
let currentBox = 0;
let successful = false;
let celebrate = false;
let pie: Pie | null = null;
let pieFresh = false;
let shakeAt: string | null = null;

const task = (): Task => TASKS[index];
const current = (): number => w.trail[w.trail.length - 1];
const board = (): Doc[number] => w.doc[current()];
const active = (): boolean => !!machine && !machine.done && !machine.error;
const speed = (): number => Number(speedEl.value);
const reduced = (): boolean => RM.matches;
const trDur = (): number => trDurOf(speed(), reduced());
const now = (): number => performance.now();

/**
 * 欄の箱を盤の集まりに合わせる。欄で選んでいる箱がもうなければ音のブロックに戻す。
 * 欄の箱は選んでいる箱、なければ keep（盤にある箱のときだけ）、なければ箱 A
 */
function syncBox(keep = currentBox): void {
  if (isBox(w.brush) && num(w.brush) >= w.doc.length) w.brush = '1';
  currentBox = isBox(w.brush) ? num(w.brush) : keep > 0 && keep < w.doc.length ? keep : w.doc.length > 1 ? 1 : 0;
}

/** 今のモードの初めの盤 */
const startDoc = (t: Task, h = hard): Doc => (h ? hardInitial(t) : initial(t));
const startGuide = (t: Task, h = hard): number | null => (h ? null : t.guide);

function makeWorkspace(t: Task, h: boolean, doc?: Doc): Workspace {
  return {
    doc: doc ?? startDoc(t, h),
    trail: [0],
    history: [],
    sel: null,
    brush: t.brush,
    guide: doc ? null : startGuide(t, h),
  };
}

/* ---------- 保存 ---------- */

/* 課題は名前（id）で保存する。前のバージョンは 12 問の番号で保存していたので、OLD_IDS で名前に読み替える */
const idOf = (i: number): string => TASKS[i].id;
function indexOf(v: unknown, old: boolean): number {
  const id = old && typeof v === 'number' ? OLD_IDS[v] : v;
  return typeof id === 'string' ? TASKS.findIndex((t) => t.id === id) : -1;
}
const SUFFIX = { n: '', h: ':hard' } as const;

/** 解いた課題・今の課題・課題ごとの盤（初めの盤と違うものだけ）をモードごとに */
function save(): void {
  if (index) store('bp:task', idOf(index));
  else forget('bp:task');
  for (const md of ['n', 'h'] as const) {
    const sv = solvedOf[md],
      k = SUFFIX[md];
    if (sv.size) store(`bp:solved${k}`, [...sv].sort((a, b) => a - b).map(idOf));
    else forget(`bp:solved${k}`);
    const docs: Record<string, Doc> = {};
    workspacesOf[md].forEach((x, i) => {
      if (x && JSON.stringify(x.doc) !== JSON.stringify(startDoc(TASKS[i], md === 'h'))) docs[idOf(i)] = x.doc;
    });
    if (Object.keys(docs).length) store(`bp:docs${k}`, docs);
    else forget(`bp:docs${k}`);
  }
}

function restore(): void {
  for (const md of ['n', 'h'] as const) {
    const k = SUFFIX[md];
    const s = stored(`bp:solved${k}`);
    if (Array.isArray(s))
      for (const v of s) {
        const i = indexOf(v, true);
        if (i >= 0) solvedOf[md].add(i);
      }
    const docs = stored(`bp:docs${k}`);
    if (docs && typeof docs === 'object')
      for (const [key0, v] of Object.entries(docs)) {
        const i = indexOf(/^\d+$/.test(key0) ? Number(key0) : key0, true),
          doc = readDoc(v);
        if (i >= 0 && doc) workspacesOf[md][i] = makeWorkspace(TASKS[i], md === 'h', doc);
      }
  }
  const t = indexOf(stored('bp:task'), true);
  if (t >= 0) index = t;
  hard = stored('bp:hard') === true;
  const sp = stored('bp:speed');
  if (typeof sp === 'string' && [...speedEl.options].some((o) => o.value === sp)) speedEl.value = sp;
}

/* ---------- 課題と編集 ---------- */

function changeTask(i: number): void {
  halt();
  pie = null;
  if (i !== index) hintOpen = false;
  index = i;
  ws()[i] ??= makeWorkspace(task(), hard);
  w = ws()[i] as Workspace;
  w.sel = null;
  syncBox(0);
  noteMessage = '';
  draw();
  save();
}

function snapshot(): Snap {
  return { doc: clone(w.doc), trail: [...w.trail], brush: w.brush, guide: w.guide };
}

/** 盤の中身が変わったときだけ、演奏を最初に戻す。変わらなければ取り消しの記録も残さない */
function edit(fn: () => void, message = '', back: number[] | null = null, stay = false): void {
  const before = JSON.stringify(w.doc),
    guide = w.guide;
  const fromBubble = !!pie?.back && Number(pie.layer) > 0;
  if (!back && fromBubble && pie?.back) back = pie.back;
  w.history.push(snapshot());
  if (back) w.history[w.history.length - 1].trail = [...back];
  if (w.history.length > 100) w.history.shift();
  w.guide = null;
  fn();
  if (JSON.stringify(w.doc) === before) {
    w.history.pop();
    if (w.guide == null) w.guide = guide;
  } else {
    if (back) {
      w.trail = [...back];
      if (fromBubble) {
        pie = null;
        w.sel = null;
      }
    }
    save();
    /* 実行中に盤が変わったら、最初に戻してすぐ最初から鳴らし直す */
    const again = running && !stay;
    rewind(again);
    if (again) {
      noteMessage = message;
      restart();
      if (message) tell(message);
      return;
    }
  }
  noteMessage = message;
  draw();
}

function undo(): void {
  const last = w.history.pop();
  if (!last) return;
  const before = JSON.stringify(w.doc);
  pie = null;
  Object.assign(w, last);
  const changed = JSON.stringify(w.doc) !== before;
  const again = running && changed;
  if (changed) {
    rewind(again);
    save();
  }
  w.sel = null;
  syncBox();
  noteMessage = '取り消し';
  if (again) {
    restart();
    tell(noteMessage);
    return;
  }
  draw();
}

/* ---------- 演奏 ---------- */

/** 演奏と動きと音をすべて片付ける */
function halt(): void {
  finishNav();
  cancelTr();
  dropLingers();
  clearTimeout(timer);
  clearTimeout(previewTimer);
  running = false;
  machine = null;
  preview = -1;
  successful = false;
  audio.cancelPending(true);
  cueSkip = 0;
  cueEnd = 0;
  audio.hush();
  toneDue = null;
  resumeTone = null;
  stepQ = 0;
  clearTimeout(stepT);
  stepT = undefined;
  /* 前のメッセージと「最初から」も消す（最初に戻すときは rewind がこのあとで付け直す） */
  flashMsg = '';
  clearTimeout(flashT);
  rewound = false;
  clearTimeout(rewoundTimer);
}

/** 演奏を最初の状態に戻す。流れの枠線が消える動きと、状態の行の短い表示で知らせる */
let rewound = false;
let rewoundTimer: ReturnType<typeof setTimeout> | undefined;
const FADE_MS = 420;
function rewind(again = false): void {
  const had = !!machine;
  if (had) fadeCursor();
  halt();
  if (!had) return;
  rewound = true;
  clearTimeout(rewoundTimer);
  if (again)
    rewoundTimer = setTimeout(() => {
      rewound = false;
      drawStatus();
    }, 1200);
}
function fadeCursor(): void {
  if (reduced()) return;
  /* 見えている枠線を選ぶ。吹き出しの中を動いている間は、枠線のコピー（.bp-ghostcur）が見えている */
  let c: HTMLElement | undefined = cursorEl;
  if (c.hidden || c.style.visibility === 'hidden')
    c = [...root.querySelectorAll<HTMLElement>('.bp-ghostcur')]
      .filter((e) => e.isConnected && Number(getComputedStyle(e).opacity) > 0.3)
      .pop();
  if (!c?.parentNode) return;
  const tr = getComputedStyle(c).transform;
  const g = c.cloneNode(false) as HTMLElement;
  g.removeAttribute('id');
  g.className = 'bp-cursorfade';
  g.style.visibility = '';
  c.parentNode.appendChild(g);
  g.animate(
    [
      { opacity: 1, transform: tr },
      { opacity: 0, transform: `${tr === 'none' ? '' : tr} scale(.8)` },
    ],
    { duration: FADE_MS, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' },
  );
  setTimeout(() => g.remove(), FADE_MS + 80);
}

function stop(): void {
  halt();
  noteMessage = '';
  draw();
}

/** 目標の音を鳴らす。鳴っている間に押すとやめる */
function listen(): void {
  if (preview >= 0) {
    stop();
    return;
  }
  if (running) return;
  rewind();
  rewound = false;
  pie = null;
  audio.ready();
  noteMessage = '';
  preview = 0;
  const goal = task().goal;
  const beat = (): void => {
    if (preview >= goal.length) {
      preview = -1;
      draw();
      return;
    }
    audio.tone(goal[preview], speed());
    draw();
    previewTimer = setTimeout(() => {
      preview++;
      beat();
    }, speed());
  };
  beat();
}

/** 次の音までの待ち [ms]（音のあと） */
let interval = 525;

function newRun(): Run {
  const m = begin(w.doc) as Run;
  m.order = [];
  m.boxAt = [];
  interval = Math.max(75, speed() * 0.5);
  m.beat = planBeat(m, null, trDur(), speed());
  return m;
}

function prepare(): void {
  if (preview >= 0) halt();
  if (!active()) {
    halt();
    pie = null;
    machine = newRun();
    w.sel = null;
    noteMessage = '';
  }
}

/* 実行中の次の歩の予定の時刻。setTimeout の遅れを次の待ちで差し引き、拍の間隔がずれていかないようにする */
let dueAt = 0;
let fromTimer = false;
function fire(): void {
  fromTimer = true;
  advance();
}
/** base（予定の時刻）から wait 後に次の歩を進める */
function schedule(base: number, wait: number): void {
  dueAt = base + wait;
  timer = setTimeout(fire, Math.max(0, dueAt - now()));
}

/** 1 歩進める。quiet なら音を出さない、animate なら箱に入る・出るの動きを付ける */
function advance(quiet = false, animate = true): void {
  clearTimeout(timer);
  const base = fromTimer ? dueAt : now();
  fromTimer = false;
  const m = machine;
  if (!m) return;
  finishTr();
  const prev = m.mark;
  const before = m.out.length;
  tick(m);
  const mk = m.mark;
  /* 1 歩で深さが変わるのは 1 段だけ。入ると +1、出ると -1 */
  const dir = prev && mk && mk !== prev ? mk.trail.length - prev.trail.length : 0;
  let boxP: number | null = null;
  if (dir > 0 && prev) {
    m.boxAt.push(prev.p);
    boxP = prev.p;
  }
  if (dir < 0) boxP = m.boxAt.pop() ?? null;
  /* 実行中は拍の中に動きを収める（planBeat）。1 歩ずつのときは決まった長さで動かす */
  const bj = beatStep(m.beat);
  const T = dir && animate && !reduced() ? (running ? bj.L || Math.min(trDur(), speed() * 0.45) : trDur()) : 0;
  const pn = lastNoteT;
  if (m.broken && mk) {
    shakeAt = `${mk.k}:${mk.p}`;
    if (!quiet) audio.buzz();
  }
  if (mk && mk.k === 0 && !m.order.includes(mk.p)) m.order.push(mk.p);
  const grew = m.out.length > before;
  if (grew) {
    const c = m.out[m.out.length - 1];
    if (!quiet) {
      audio.tone(c, speed(), T / 1000);
      toneDue = { c, t: now() + T };
    }
    lastNoteT = now() + T;
    m.beat = planBeat(m, speed(), trDur(), speed());
    interval = m.beat.h;
  } else if (mk && !m.error && w.doc[mk.k][mk.p]?.[0] === 'Y' && !quiet) {
    audio.clack(T / 1000);
  }
  if (dir && !quiet && prev && mk) boxCue(dir, dir > 0 ? mk.trail.length - 1 : prev.trail.length - 1, T, grew, pn);
  if (m.done || m.error) {
    running = false;
    if (match(m, task())) {
      solved().add(index);
      successful = true;
      celebrate = true;
      save();
      if (!quiet) audio.fanfare(T / 1000);
    }
  }
  if (!grew && running && bj.W != null) interval = bj.W;
  const snap = T && prev ? captureBefore(prev, dir) : null;
  if (dir) endFollow(false);
  if (T) {
    hideCursor = !reduced();
    scoreHold = grew ? before : -1;
  }
  const wait = T + (grew ? interval : (bj.W ?? interval));
  swCtx.limit = running && active() ? wait : Number.POSITIVE_INFINITY;
  swCtx.ok = true;
  draw();
  swCtx.ok = false;
  if (T && prev && mk && boxP != null) animateTr(snap, mk, dir, boxP, T);
  if (running && active()) schedule(base, wait);
}

/* メッセージ。実行中・結果の表示中も、状態の行に短く出す */
let flashMsg = '';
let flashT: ReturnType<typeof setTimeout> | undefined;
function tell(msg: string): void {
  noteMessage = msg;
  if (machine) {
    flashMsg = msg;
    clearTimeout(flashT);
    flashT = setTimeout(() => {
      flashMsg = '';
      drawStatus();
    }, 1800);
  }
  draw();
}

function restart(): void {
  machine = newRun();
  running = true;
  advance();
}

/* 一時停止で取り消した音。再開したらすぐ鳴らし、そこから次の拍を数える */
let toneDue: { c: string; t: number } | null = null;
let resumeTone: string | null = null;
let stepQ = 0;
let stepT: ReturnType<typeof setTimeout> | undefined;
const toneWait = (): number => (toneDue ? toneDue.t - now() : 0);
/** 取り消した音を今鳴らす。鳴らしたら true */
function flushResume(): boolean {
  if (resumeTone == null) return false;
  const c = resumeTone;
  resumeTone = null;
  audio.tone(c, speed());
  toneDue = { c, t: now() };
  lastNoteT = now();
  return true;
}
/** 実行 → 一時停止 → 再開 */
function run(): void {
  audio.ready();
  stepQ = 0;
  clearTimeout(stepT);
  stepT = undefined;
  if (running) {
    pauseRun();
    draw();
    return;
  }
  prepare();
  running = true;
  if (flushResume()) {
    schedule(now(), interval);
    draw();
    return;
  }
  advance();
}
/** 一時停止。まだ鳴り始めていない音（箱の出入りの動きに合わせて遅らせた音と合図）を取り消す */
function pauseRun(): void {
  clearTimeout(timer);
  running = false;
  if (toneWait() > 2 && toneDue) resumeTone = toneDue.c;
  cueSkip = 0;
  cueEnd = 0;
  audio.cancelPending();
}

/** 1 歩: 前の歩の音が鳴り始めるまで待ってから進める。連打は数えて順に進める */
function step(): void {
  audio.ready();
  clearTimeout(timer);
  if (running) {
    running = false;
    draw();
  }
  flushResume();
  stepQ++;
  pumpSteps();
}
function pumpSteps(): void {
  if (stepT || !stepQ) return;
  const wait = toneWait();
  if (wait > 2) {
    stepT = setTimeout(() => {
      stepT = undefined;
      pumpSteps();
    }, wait + 40);
    return;
  }
  const q = stepQ - 1;
  prepare();
  stepQ = q;
  running = false;
  advance();
  if (stepQ)
    stepT = setTimeout(() => {
      stepT = undefined;
      pumpSteps();
    }, 90);
}

/* ---------- 描画 ---------- */

function drawBoard(): void {
  const mark = machine?.mark;
  const showing = !!mark;
  const k = mark ? mark.trail[0] : current();
  const b = w.doc[k] ?? {};
  const trail = mark ? mark.trail.slice(0, 1) : w.trail;
  const crumb = (n: number): string => (n ? `${icon('box')}箱 ${boxName(n)}` : `${icon('grid')}全体`);
  el('crumbs').innerHTML =
    trail.length === 1 && !showing
      ? `<strong>${icon('grid')}全体</strong>`
      : trail
          .map((n, i) => {
            const sep = i ? '<span class="bp-sep">›</span>' : '';
            const lab = n ? '' : ' aria-label="全体"';
            return (
              sep +
              (showing
                ? `<strong${lab}>${crumb(n)}</strong>`
                : `<button type="button" class="bp-ghost" data-act="crumb" data-i="${i}"${lab}>${crumb(n)}</button>`)
            );
          })
          .join('');
  el('crumbs').scrollLeft = el('crumbs').scrollWidth;

  const passes = mark ? (mark.trail.length > 1 ? (machine?.stack[0]?.v ?? {}) : (mark.v ?? {})) : {};
  const hop = celebrate && k === 0 ? (machine?.order ?? null) : null;
  let html = '';
  for (let i = 0; i < CELLS; i++) {
    const x = b[i];
    const live = !!mark && mark.p === i && mark.trail.length === 1;
    const opened = !!mark && mark.trail.length > 1 && machine?.boxAt[0] === i;
    const selected = !showing && w.sel === i;
    const guide = !showing && k === 0 && w.guide === i;
    let cls = shakeAt === `${k}:${i}` ? 'bp-shake' : '';
    let style = '';
    if (hop && x) {
      const o = hop.indexOf(i);
      cls += ' bp-hop';
      style = `--i:${o < 0 ? hop.length : o}`;
    }
    html += `<button type="button" class="bp-cell ${x ? 'bp-filled' : 'bp-empty'}${selected ? ' bp-selected' : ''}${guide ? ' bp-guide' : ''}${opened ? ' bp-opened' : ''}" data-pos="${i}" aria-label="${Math.floor(i / COLS) + 1} 行 ${(i % COLS) + 1} 列、${describe(x)}">${
      x ? tile(x, { used: live ? (mark?.d ?? -1) : -1, passes: passes[i] || 0, cls, style, open: opened }) : ''
    }</button>`;
  }
  boardEl.innerHTML = html;
  renderLayers();
  celebrate = false;
  el<HTMLButtonElement>('undo').disabled = !w.history.length;
  el<HTMLButtonElement>('wrap').disabled = w.doc.length >= MAX_DOC;
}

let cursorAt: { k: number; p: number; s: number; n: number } | null = null;
function drawCursor(snap = false): void {
  const mark = machine?.mark;
  if (!machine || !mark) {
    cursorEl.hidden = true;
    cursorAt = null;
    return;
  }
  const cell = cursorCell(mark);
  if (!cell) {
    cursorEl.hidden = true;
    return;
  }
  const r = relRect(cell);
  const pad = 4;
  const first = cursorEl.hidden || snap || hideCursor || cursorAt?.k !== mark.k || cursorAt?.n !== mark.trail.length;
  cursorEl.style.width = `${r.w + pad * 2}px`;
  cursorEl.style.height = `${r.h + pad * 2}px`;
  cursorEl.style.setProperty('--move', `${Math.round(Math.min(240, interval * 0.55))}ms`);
  cursorEl.style.visibility = hideCursor || following ? 'hidden' : '';
  if (first) {
    cursorEl.classList.add('bp-snap');
    cursorEl.hidden = false;
    cursorEl.style.transform = `translate(${r.x - pad}px,${r.y - pad}px)`;
    void cursorEl.offsetWidth;
    cursorEl.classList.remove('bp-snap');
  } else {
    cursorEl.style.transform = `translate(${r.x - pad}px,${r.y - pad}px)`;
  }
  if (cursorAt?.p !== mark.p || cursorAt?.s !== machine.steps) {
    cursorEl.classList.remove('bp-bump');
    void cursorEl.offsetWidth;
    cursorEl.classList.add('bp-bump');
  }
  cursorAt = { k: mark.k, p: mark.p, s: machine.steps, n: mark.trail.length };
  cursorEl.classList.remove('bp-shake');
  if (shakeAt) {
    void cursorEl.offsetWidth;
    cursorEl.classList.add('bp-shake');
  }
}

function drawScore(): void {
  const goal = task().goal;
  const out = (machine?.out ?? '').slice(0, scoreHold >= 0 ? scoreHold : undefined);
  const cols = Math.max(8, goal.length);
  const at = preview >= 0 ? preview : machine ? out.length - 1 : -1;
  const atRow = preview >= 0 ? goal[preview] : out[at];
  const score = el('score');
  score.style.setProperty('--cols', String(cols));
  score.classList.toggle('bp-won', successful);
  let html = '';
  for (let p = 5; p >= 0; p--) {
    html += `<span class="bp-lane bp-c${p}" data-n="${p}">${p ? NOTE_NAMES[p] : REST_ICON}</span>`;
    for (let i = 0; i < cols; i++) {
      const target = goal[i] === String(p);
      const played = out[i] === String(p);
      const bad = played && !target;
      const missed = target && out[i] != null && !played;
      const isNow = i === at && atRow === String(p);
      html += `<span class="bp-beat bp-c${p}${target ? ' bp-target' : ''}${played ? ' bp-played' : ''}${bad ? ' bp-bad' : ''}${missed ? ' bp-missed' : ''}${isNow ? ' bp-now' : ''}${i % 4 === 0 ? ' bp-quarter' : ''}" data-i="${i}" style="--delay:${i * 28}ms"></span>`;
    }
  }
  html += '<span></span>';
  /* 16 拍を超える長い曲は、番号を 4 拍ごとにまとめて細いマスからはみ出さないようにする */
  const span = cols > 16 ? 4 : 1;
  for (let i = 0; i < cols; i += span) {
    const n = Math.min(span, cols - i);
    const now = at >= i && at < i + n;
    html += `<span class="bp-beatno${now ? ' bp-now' : ''}${n > 1 ? ' bp-span' : ''}"${n > 1 ? ` style="grid-column:span ${n}"` : ''}>${i < goal.length ? i + 1 : ''}</span>`;
  }
  score.innerHTML = html;
  const read = (s: string): string => [...s].map((c) => nameOf(c)).join('、');
  score.setAttribute('aria-label', `目標　${read(goal)}。演奏　${out ? read(out) : 'まだ'}`);
}

const PICKS = ['1', '2', '3', '4', '5', '0', 'Y', 'box'] as const;
function drawPalette(): void {
  el('palette').innerHTML = PICKS.map((c) => {
    const box = c === 'box';
    const actual = box ? (currentBox ? key(currentBox) : 'a') : c;
    const label = box ? '箱' : nameOf(c);
    const face =
      box && !currentBox
        ? `<span class="bp-tile bp-cbox"><span class="bp-glyph">${icon('box')}</span></span>`
        : tile(fresh(actual).replace(/[>v<^]$/, (m) => (c === 'Y' ? m : '')));
    const off = box && w.doc.length <= 1 ? ' disabled' : '';
    return `<button type="button" class="bp-pick" data-pick="${c}" aria-label="${label}"${off}>${face}</button>`;
  }).join('');
}

function drawStatus(): void {
  let text = noteMessage || '実行待ち',
    cls = '';
  if (rewound && !noteMessage && !machine && preview < 0) {
    text = '最初から';
    cls = reduced() ? 'bp-rewound' : 'bp-rewound bp-pop';
  }
  const m = machine;
  const goal = task().goal;
  if (preview >= 0) {
    text = '目標を演奏中';
    cls = 'bp-running';
  } else if (m) {
    const v = verdict(m, goal);
    if (v) {
      text = v.text;
      cls = v.kind === 'success' && successful ? 'bp-success' : 'bp-error';
    } else {
      text = running ? '実行中' : '一時停止中';
      cls = 'bp-running';
      if (running && rewound) {
        text = '最初から';
        cls = reduced() ? 'bp-rewound' : 'bp-rewound bp-pop';
      }
    }
  }
  if (flashMsg && machine && preview < 0 && cls !== 'bp-error' && cls !== 'bp-success') {
    text = flashMsg;
    cls = '';
  }
  const state = el('state');
  if (state.textContent !== text) state.textContent = text;
  state.className = cls;
  const count = preview >= 0 ? preview + 1 : scoreHold >= 0 ? scoreHold : (m?.out.length ?? 0);
  el('counter').textContent = `${m?.steps ?? 0} 歩　${count} / ${goal.length}`;
  el('next').hidden = !successful;
  el('next').textContent = solved().size === TASKS.length || index === TASKS.length - 1 ? '一覧' : '次へ';
  el('run').innerHTML = running ? `${icon('pause')}一時停止` : `${icon('play')}${active() ? '再開' : '実行'}`;
  const ls = el<HTMLButtonElement>('listen');
  ls.disabled = running;
  ls.innerHTML = preview >= 0 ? `${icon('stop')}やめる` : `${icon('ear')}目標の音`;
  ls.setAttribute('aria-label', preview >= 0 ? '目標の音をやめる' : '目標の音');
}

/* ---------- 丸いメニュー ---------- */

function openPie(p: number, layer: string | null | undefined = null): void {
  w.sel = p;
  pie = { p, layer };
  pieFresh = true;
  noteMessage = '';
  draw();
}

function closePie(): void {
  if (!pie) return;
  if (pie.back && machine?.mark) w.trail = [...pie.back];
  pie = null;
  w.sel = null;
  draw();
}

/** 丸いメニューを開いているマスの要素（layer は吹き出しの深さ） */
function cellOf(p: number, layer: string | null | undefined): HTMLElement | null {
  const inBubble = !!machine?.mark && layer != null && layer !== '' && Number(layer) > 0;
  return (
    (inBubble ? layersEl.querySelector<HTMLElement>(`.bp-bubble[data-layer="${layer}"] [data-pos="${p}"]`) : null) ??
    boardEl.querySelector<HTMLElement>(`[data-pos="${p}"]`)
  );
}

let pieDrawn = '';
function drawPie(): void {
  const x = pie ? board()[pie.p] : null;
  if (!pie || !x) {
    pie = null;
    pieEl.hidden = true;
    pieEl.innerHTML = '';
    return;
  }
  const cell = cellOf(pie.p, pie.layer);
  if (!cell) return;
  const pieKey = [pie.p, pie.layer, pie.sel, x, current(), !!machine, innerWidth, innerHeight].join('|');
  if (pieKey === pieDrawn && !pieEl.hidden) return;
  pieDrawn = pieKey;
  const r = cell.getBoundingClientRect();
  const cx = r.left + r.width / 2,
    cy = r.top + r.height / 2,
    half = r.width / 2;
  const coarse = matchMedia('(pointer:coarse)').matches || document.documentElement.clientWidth <= 560;
  const size = coarse ? 46 : 42;
  const ri = half + size / 2 + 5;
  const ro = ri + size + 8;
  const c = x[0],
    p = pie.p;
  const row = Math.floor(p / COLS),
    col = p % COLS;
  const inside = (d: number): boolean => [col < COLS - 1, row < 4, col > 0, row > 0][d];
  const sel = c === 'Y' ? Math.min(pie.sel || 0, x.length - 2) : 0;
  const main = D.indexOf(x[c === 'Y' ? 1 + sel : 1]);
  let k = 0;
  const boxes: [number, number, number, number][] = [[r.left, r.top, r.right, r.bottom]];
  const item = (cls: string, act: string, i: number, ax: number, ay: number, html: string, label: string): string => {
    boxes.push([ax - size / 2, ay - size / 2, ax + size / 2, ay + size / 2]);
    return `<button type="button" class="bp-pi ${cls}" data-act="${act}" data-i="${i}" aria-label="${label}" style="left:${ax}px;top:${ay}px;--s:${size}px;--k:${k++};--fx:${cx - ax}px;--fy:${cy - ay}px">${html}</button>`;
  };
  let h = `<div class="bp-disc" style="left:${cx}px;top:${cy}px;width:${(ri + size / 2 + 7) * 2}px;height:${(ri + size / 2 + 7) * 2}px"></div>`;
  if (c !== 'Y')
    h += `<div class="bp-disc bp-outer" style="left:${cx}px;top:${cy}px;width:${(ro + size / 2 + 8) * 2}px;height:${(ro + size / 2 + 8) * 2}px"></div>`;
  h += `<button type="button" class="bp-hub" data-act="hub" aria-label="閉じる" style="left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px">${c === 'Y' ? swTile(x, { sel }) : tile(x)}</button>`;
  if (c !== 'E') {
    for (let d = 0; d < 4; d++) {
      if (!inside(d)) continue;
      h += item(
        `bp-dir${d === main ? ' on' : ''}`,
        'pdir',
        d,
        cx + V[d][0] * ri,
        cy + V[d][1] * ri,
        icon('arrow', d),
        (c === 'Y' ? `${sel + 1} つ目、` : '') + DIR_NAMES[d],
      );
    }
  }
  /* 消去はどのブロックでも左上の同じ位置 */
  if (c !== 'S' && c !== 'E') {
    const a = (DEL_ANGLE * Math.PI) / 180,
      rd = delRadius(ri);
    h += item('bp-del', 'pdel', 0, cx + rd * Math.cos(a), cy + rd * Math.sin(a), icon('trash'), '消去');
  }
  const free: [string, string, number, string, string][] = [];
  if (c === 'Y') {
    /* 矢印の行: 中心のブロックの下（入らなければ上）に置き、画面の中に収める */
    const N = x.length - 1,
      gap = 4,
      pad = 5;
    let bs = coarse ? 44 : 40,
      ps = coarse ? 40 : 36;
    const W = document.documentElement.clientWidth,
      H = innerHeight,
      Rd = ri + size / 2 + 7;
    const fixed = pad * 2 + (N + 1) * gap + 2;
    if (fixed + N * bs + ps * 2 > W - 16) {
      const f = (W - 16 - fixed) / (N * bs + ps * 2);
      bs = Math.max(30, Math.floor(bs * f));
      ps = Math.max(28, Math.floor(ps * f));
    }
    const rowW = fixed + N * bs + ps * 2,
      rowH = bs + pad * 2 + 2;
    const below = cy + Rd + 6,
      above = cy - Rd - 6 - rowH;
    const top = below + rowH <= H - 8 ? below : above >= 8 ? above : below;
    const left = Math.max(8, Math.min(W - 8 - rowW, cx - rowW / 2));
    h += `<div class="bp-swrow" style="left:${left}px;top:${top}px">${swRowHTML(x, sel, bs, ps)}</div>`;
    boxes.push([left, top, left + rowW, top + rowH]);
  }
  if (isNote(c))
    for (let s = 0; s < 6; s++)
      free.push([
        `bp-snd bp-c${s}${String(s) === c ? ' on' : ''}`,
        'psound',
        s,
        s ? NOTE_NAMES[s] : REST_ICON,
        nameOf(String(s)),
      ]);
  if (isBox(c)) {
    const cur = num(c);
    const { list, more } = ringBoxes(w.doc.length - 1, cur, current());
    for (const i of list)
      free.push([`bp-snd bp-cbox${i === cur ? ' on' : ''}`, 'pbox', i, boxName(i), `箱 ${boxName(i)}`]);
    if (more) free.push(['bp-more', 'pboxes', 0, '…', 'ほかの箱']);
    free.push(['bp-open', 'popen', 0, icon('open'), '中を見る']);
  }
  const lay = arcAngles({
    cx,
    cy,
    n: free.length,
    R0: ro,
    size,
    W: document.documentElement.clientWidth,
    H: innerHeight,
    ri,
  });
  free.forEach((f, i) => {
    const a = (lay.angles[i] * Math.PI) / 180;
    h += item(f[0], f[1], f[2], cx + lay.R * Math.cos(a), cy + lay.R * Math.sin(a), f[3], f[4]);
  });
  /* 押せる部品がすべて画面に入るよう、まとめてずらす */
  const VW = document.documentElement.clientWidth,
    VH = innerHeight,
    mg = 8;
  const bx0 = Math.min(...boxes.map((b) => b[0])),
    by0 = Math.min(...boxes.map((b) => b[1]));
  const bx1 = Math.max(...boxes.map((b) => b[2])),
    by1 = Math.max(...boxes.map((b) => b[3]));
  const dx = bx0 < mg ? mg - bx0 : bx1 > VW - mg ? Math.max(mg - bx0, VW - mg - bx1) : 0;
  const dy = by0 < mg ? mg - by0 : by1 > VH - mg ? Math.max(mg - by0, VH - mg - by1) : 0;
  pieEl.innerHTML =
    dx || dy
      ? `<div class="bp-pin" style="transform:translate(${Math.round(dx)}px,${Math.round(dy)}px)">${h}</div>`
      : h;
  pieEl.hidden = false;
  pieEl.classList.toggle('bp-enter', pieFresh);
  pieFresh = false;
}

/** 編集の手ごたえの音。曲と重ねないよう、実行中と目標の音を鳴らしている間は鳴らさない */
function editSound(kind: EditSound, d = 0): void {
  if (running || preview >= 0) return;
  audio.ready();
  audio.edit(kind, d);
}
/** 置いたときの音。音のブロックと休符はその音、ほかはブロックの種類ごとの音 */
function putSound(c: string): void {
  if (running || preview >= 0) return;
  if (isNote(c)) {
    audio.ready();
    audio.tone(c, 200);
  } else editSound(isBox(c) ? 'box' : c === 'Y' ? 'sw' : 'put');
}

function setMain(d: number): void {
  if (!pie) return;
  const p = pie.p,
    k = current();
  const x = w.doc[k][p];
  if (!x || x[0] === 'E') return;
  if (x[0] === 'Y') {
    const q = [...x.slice(1)],
      sel = Math.min(pie.sel || 0, q.length - 1);
    q[sel] = D[d];
    edit(() => {
      board()[p] = `Y${q.join('')}`;
    });
  } else
    edit(() => {
      board()[p] = x[0] + D[d];
    });
  if (w.doc[k][p] !== x) editSound('turn', d);
}

/* 矢印を選ぶ・足す・減らす。足すときは選んでいる矢印を写して、そのすぐ後ろに入れる */
function selectArrow(i: number): void {
  if (!pie) return;
  pie.sel = i;
  draw();
}
function plusArrow(): void {
  if (!pie) return;
  const p = pie.p,
    x = board()[p];
  if (x?.[0] !== 'Y' || x.length - 1 >= 4) return;
  const q = [...x.slice(1)],
    sel = Math.min(pie.sel || 0, q.length - 1);
  q.splice(sel + 1, 0, q[sel]);
  pie.sel = sel + 1;
  edit(() => {
    board()[p] = `Y${q.join('')}`;
  });
  editSound('plus');
}
function minusArrow(): void {
  if (!pie) return;
  const p = pie.p,
    x = board()[p];
  if (x?.[0] !== 'Y' || x.length - 1 <= 2) return;
  const q = [...x.slice(1)],
    sel = Math.min(pie.sel || 0, q.length - 1);
  q.splice(sel, 1);
  pie.sel = Math.min(sel, q.length - 1);
  edit(() => {
    board()[p] = `Y${q.join('')}`;
  });
  editSound('minus');
}

function setSound(s: number): void {
  if (!pie) return;
  const p = pie.p,
    x = board()[p];
  if (!x || !isNote(x[0])) return;
  const same = x[0] === String(s);
  edit(() => {
    board()[p] = String(s) + x[1];
  });
  if (same || running) return;
  audio.ready();
  audio.tone(String(s), 260);
}

/** 箱のブロックを、ほかの箱に替える */
function setBox(i: number): void {
  if (!pie) return;
  const p = pie.p,
    x = board()[p];
  if (!x || !isBox(x[0]) || num(x[0]) === i || !w.doc[i] || i === current()) return;
  edit(() => {
    board()[p] = key(i) + x[1];
  });
  putSound(key(i));
}

function draw(): void {
  finishTr();
  swCtx.speed = speed();
  swCtx.reduced = reduced();
  el('title').textContent = task().title;
  drawHint();
  el('taskpick').innerHTML = `課題 ${index + 1} / ${TASKS.length}${icon('down')}`;
  drawProgress();
  drawBoard();
  drawScore();
  drawPalette();
  drawStatus();
  drawCursor();
  drawPie();
  shakeAt = null;
}

/** 解いたマークの読み上げ（ふつう・むずかしい） */
function passText(i: number): string {
  const n = solvedOf.n.has(i),
    h = solvedOf.h.has(i);
  return n && h ? '達成、むずかしいでも達成' : h ? 'むずかしいで達成' : n ? '達成' : '';
}

/** 課題の番号の列。10 問ずつのまとまりに分け、狭い幅ではまとまりごとに折り返す */
function drawProgress(): void {
  let h = '';
  for (let g = 0; g < TASKS.length; g += 5) {
    h += '<span class="bp-pgroup">';
    for (let i = g; i < Math.min(TASKS.length, g + 5); i++) {
      const pass = passText(i);
      const cls = [
        i === index ? 'bp-current' : '',
        solvedOf.n.has(i) ? 'bp-passed' : '',
        solvedOf.h.has(i) ? 'bp-hpassed' : '',
      ]
        .filter(Boolean)
        .join(' ');
      h += `<button type="button" data-act="task" data-i="${i}" title="${TASKS[i].title}" aria-label="課題 ${i + 1}　${TASKS[i].title}${pass ? `　${pass}` : ''}"${i === index ? ' aria-current="true"' : ''}${cls ? ` class="${cls}"` : ''}>${i + 1}</button>`;
    }
    h += '</span>';
  }
  el('progress').innerHTML = h;
}

/** ヒントの文。隠している間も場所を取っておき、出し入れで高さを変えない。むずかしいモードでは出さない */
function drawHint(): void {
  const hint = el('hint'),
    btn = el<HTMLButtonElement>('hintbtn');
  const open = hintOpen && !hard;
  const html = hintHTML(task().hint);
  if (hint.dataset.html !== html) {
    hint.innerHTML = `<span class="bp-hinttext">${html}</span>`;
    hint.dataset.html = html;
  }
  hint.classList.toggle('bp-shut', !open);
  hint.setAttribute('aria-hidden', String(!open));
  btn.hidden = hard;
  btn.setAttribute('aria-pressed', String(open));
}

/** 箱の一覧で選んだ箱を、欄の箱にする */
function chooseBrush(c: string): void {
  w.brush = c;
  w.sel = null;
  if (isBox(c)) currentBox = num(c);
  noteMessage = '';
  draw();
}

/** 欄のブロックを押したときは置き方を知らせるだけ。音のブロックは音を鳴らす */
function pickInfo(c: string): void {
  if (isNote(c) && !running) {
    audio.ready();
    audio.tone(c, 250);
  }
  noteMessage = 'マスへ動かす';
  draw();
}

function placeAt(p: number): void {
  let layer: string | null | undefined = null,
    back: number[] | null = null;
  if (machine) {
    const mark = machine.mark;
    if (mark) {
      w.trail = trailFor(mark, pickLayer);
      layer = pickLayer;
      back = trailFor(mark, 0);
    }
    w.sel = null;
  }
  const x = board()[p];
  const tap = hubTap;
  hubTap = null;
  if (tap && tap.p === p && tap.k === current() && now() - tap.t < DOUBLE_MS && doublePress(p, layer, back)) return;
  if (x && x[0] !== 'E') {
    openPie(p, layer);
    if (pie) pie.back = back;
    pieTapAt = now();
  } else draw();
}

/* 2 回続けて押す（ダブルクリック・ダブルタップ）。箱は中身を表示し、開始は実行する。
   1 回目で丸いメニューが開くときは、メニューの中心（同じブロックの絵）を続けて押したら 2 回目として扱う。
   メニューが開いているときは、1 回目で閉じるので、閉じたあとに同じ所を続けて押したら 2 回目として扱う。
   メニューは画面に収まるようにずれるので、閉じたあとの 2 回目は、もとのマスではなく 1 回目に押した位置で見る */
const DOUBLE_MS = 400;
let pieTapAt = Number.NEGATIVE_INFINITY;
/** 2 回目とみなす、1 回目からのずれ [px] */
const DOUBLE_PX = 24;
let hubTap: { k: number; p: number; layer: string | null | undefined; t: number; x: number; y: number } | null = null;
/** 2 回続けて押したときの動作。動作のないブロックなら false。back は演奏にもどるときの道筋 */
function doublePress(p: number, layer: string | null | undefined, back: number[] | null = null): boolean {
  const x = board()[p];
  if (x && isBox(x[0])) {
    openBox(num(x[0]), cellOf(p, layer));
    return true;
  }
  if (x?.[0] !== 'S') return false;
  closePie();
  if (back) w.trail = [...back];
  /* 実行中は何もしない。一時停止中は再開し、止まっているときは最初から実行する */
  if (!running) run();
  return true;
}
function pressHub(x: number, y: number): void {
  if (!pie) return;
  const { p, layer } = pie,
    k = current();
  const double = now() - pieTapAt < DOUBLE_MS;
  pieTapAt = Number.NEGATIVE_INFINITY;
  if (double && doublePress(p, layer)) return;
  closePie();
  hubTap = double ? null : { k, p, layer, t: now(), x, y };
}
/** 丸いメニューを開いた直後の 2 回目か。メニューは画面に収まるようにずれるので、もとのマスの位置で見る */
function secondTap(e: MouseEvent): boolean {
  if (!pie || !e.detail || dialog.open || now() - pieTapAt >= DOUBLE_MS) return false;
  const r = cellOf(pie.p, pie.layer)?.getBoundingClientRect();
  return !!r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
}

function remove(): void {
  if (!pie) return;
  const p = pie.p;
  if (/^[SE]/.test(board()[p] || '')) return;
  const k = current(),
    back = pie.back && Number(pie.layer) > 0 ? pie.back : null;
  pie = null;
  edit(
    () => {
      delete w.doc[k][p];
      w.sel = null;
    },
    '',
    back,
  );
  editSound('erase');
}

function wrapCurrent(): void {
  if (w.doc.length >= MAX_DOC) return;
  if (machine?.mark) w.trail = trailFor(machine.mark, 0);
  if (!hasEnds(board())) {
    noteMessage = '開始とゴールが必要';
    draw();
    return;
  }
  const shot = shoot();
  edit(
    () => {
      w.brush = wrap(w.doc, current());
      currentBox = num(w.brush);
      w.sel = null;
    },
    `箱 ${boxName(w.doc.length)} ができた`,
  );
  editCue(1, w.trail.length);
  /* 今の盤が、新しくできた箱のブロックへ縮む */
  if (!machine) shrinkOut(shot, boxCell(currentBox));
}

/** 表示している盤にある箱 i のマス。prefer のマスがその箱ならそれを選ぶ */
function boxCell(i: number, prefer?: number): HTMLElement | null {
  const b = w.doc[machine?.mark ? machine.mark.trail[0] : current()] ?? {};
  const is = (p: number): boolean => !!b[p] && isBox(b[p][0]) && num(b[p][0]) === i;
  const p = prefer != null && is(prefer) ? prefer : Object.keys(b).map(Number).find(is);
  return p == null ? null : boardEl.querySelector<HTMLElement>(`[data-pos="${p}"]`);
}
/** 箱に入ったときのマス（「外の盤 > 箱」ごと）。同じ箱が並んでいても、入ったブロックへ戻る */
const enteredAt = new Map<string, number>();

/**
 * 編集で表示する盤の道筋を替える。深くなるときは箱のブロック（cell）から中身が広がり、浅くなるときは箱のブロックへ縮む。
 * 入る・出るの合図も鳴らす
 */
function moveTrail(next: number[], cell: HTMLElement | null = null): void {
  const shot = shoot(cell);
  rewind();
  pie = null;
  w.sel = null;
  noteMessage = '';
  const prev = w.trail;
  w.trail = next;
  if (next.length > prev.length) {
    if (cell) enteredAt.set(`${prev[prev.length - 1]}>${next[next.length - 1]}`, Number(cell.dataset.pos));
    editCue(1, next.length - 1);
    draw();
    growIn(shot);
  } else if (next.length < prev.length) {
    editCue(-1, prev.length - 1);
    draw();
    const inner = prev[next.length];
    shrinkOut(shot, boxCell(inner, enteredAt.get(`${next[next.length - 1]}>${inner}`)));
  } else draw();
}

/** 箱 i の中身を表示する。cell は押した箱のブロックのマス（窓から開くときは盤から探す） */
function openBox(i: number, cell: HTMLElement | null = boxCell(i)): void {
  if (!w.doc[i]) return;
  const at = w.trail.indexOf(i);
  w.brush = '1';
  currentBox = i;
  moveTrail(at >= 0 ? w.trail.slice(0, at + 1) : [...w.trail, i], cell);
}

/** 箱 i を消す。その箱のブロックはどの盤からも消え、後ろの箱の記号が詰まる。取り消しでもどせる */
function deleteBox(i: number): void {
  if (!w.doc[i]) return;
  pie = null;
  const fix = (k: number): number => (k > i ? k - 1 : k);
  const before = w.trail.length,
    prev = currentBox === i ? 0 : fix(currentBox);
  edit(
    () => {
      removeBox(w.doc, i);
      const at = w.trail.indexOf(i);
      w.trail = (at >= 0 ? w.trail.slice(0, at) : w.trail).map(fix);
      if (isBox(w.brush)) w.brush = num(w.brush) === i ? '1' : key(fix(num(w.brush)));
      syncBox(prev);
      w.sel = null;
    },
    `箱 ${boxName(i)} を消した`,
  );
  if (w.trail.length < before) editCue(-1, before - 1);
  else editSound('erase');
  if (w.doc.length > 1) showBoxes();
  else closeDialog();
}

/* ---------- 窓 ---------- */

function showDialog(title: string, html: string, wide = false): void {
  dialog.classList.toggle('bp-wide', wide);
  el('dialogtitle').textContent = title;
  el('dialogbody').innerHTML = html;
  if (!dialog.open) dialog.showModal();
}
function closeDialog(): void {
  if (dialog.open) dialog.close();
}

function showTasks(): void {
  if (running) {
    pauseRun();
    draw();
  }
  if (preview >= 0) stop();
  showDialog(
    `課題　${solved().size} / ${TASKS.length}${hard ? '　むずかしい' : ''}`,
    `<div class="bp-options">${TASKS.map((t, i) => {
      const marks =
        (solvedOf.n.has(i) ? `<span class="bp-check" role="img" aria-label="達成">${icon('check')}</span>` : '') +
        (solvedOf.h.has(i)
          ? `<span class="bp-check bp-hcheck" role="img" aria-label="むずかしいで達成">${icon('check')}</span>`
          : '');
      return `<button type="button" data-act="task" data-i="${i}" class="${i === index ? 'bp-active' : ''}"><span class="bp-num">${String(i + 1).padStart(2, '0')}</span>${t.title}${marks ? `<span class="bp-marks">${marks}</span>` : ''}</button>`;
    }).join('')}</div>`,
    true,
  );
}

function showBoxes(): void {
  let html = w.doc.length === 1 ? '<p>箱はまだない</p>' : '';
  const full = w.doc.length >= MAX_DOC ? ' disabled' : '';
  for (let i = 1; i < w.doc.length; i++) {
    html += `<div class="bp-boxrow">${icon('box')}<strong>箱 ${boxName(i)}</strong><span class="bp-num">${Object.keys(w.doc[i]).length} 個</span><button type="button" class="bp-boxdel" data-act="boxdel" data-i="${i}" aria-label="箱 ${boxName(i)} を消す">${icon('trash')}</button><button type="button" data-act="boxedit" data-i="${i}">中を見る</button><button type="button" class="bp-primary" data-act="boxpick" data-i="${i}"${i === current() ? ' disabled' : ''}>使う</button></div>`;
  }
  html += `<div class="bp-dialogbottom"><button type="button" data-act="newbox"${full}>空の箱を作る</button><button type="button" class="bp-primary" data-act="wrapdialog"${full}>箱づくり</button></div>`;
  showDialog('箱', html);
}

/** 丸いメニューに並び切らないときに、箱を選ぶ窓 */
function showBoxChoices(): void {
  const x = pie ? board()[pie.p] : undefined;
  if (!x) return;
  showDialog(
    '箱の種類',
    `<div class="bp-boxgrid">${boxChoices(w.doc.length - 1, current())
      .map((i) => {
        const on = num(x[0]) === i;
        return `<button type="button" data-act="pbox" data-i="${i}" aria-label="箱 ${boxName(i)}" aria-pressed="${on}"${on ? ' class="bp-active"' : ''}>${boxName(i)}</button>`;
      })
      .join('')}</div>`,
  );
}

function loadDocument(doc: Doc, guide: number | null, message: string): void {
  pie = null;
  edit(() => {
    w.doc = clone(doc);
    w.trail = [0];
    w.sel = null;
    w.brush = task().brush;
    w.guide = guide;
    syncBox(0);
  }, message);
}

function command(a: string, i: number): void {
  switch (a) {
    case 'tasks':
      showTasks();
      break;
    case 'task':
      closeDialog();
      changeTask(i);
      break;
    case 'next':
      if (index === TASKS.length - 1 || solved().size === TASKS.length) showTasks();
      else changeTask(index + 1);
      break;
    case 'run':
      run();
      break;
    case 'step':
      step();
      break;
    case 'listen':
      listen();
      break;
    case 'undo':
      undo();
      break;
    case 'reset':
      loadDocument(startDoc(task()), startGuide(task()), 'はじめの形');
      break;
    case 'hint':
      hintOpen = !hintOpen;
      drawHint();
      break;
    case 'answer':
      loadDocument(task().answer, null, 'お手本（取り消しでもどる）');
      break;
    case 'wrap':
      wrapCurrent();
      break;
    case 'wrapdialog':
      closeDialog();
      wrapCurrent();
      break;
    case 'hub':
      pressHub(clickAt.x, clickAt.y);
      break;
    case 'pdir':
      setMain(i);
      break;
    case 'pselect':
      selectArrow(i);
      break;
    case 'pplus':
      plusArrow();
      break;
    case 'pminus':
      minusArrow();
      break;
    case 'psound':
      setSound(i);
      break;
    case 'pdel':
      remove();
      break;
    case 'popen':
      if (pie) openBox(num(board()[pie.p][0]), cellOf(pie.p, pie.layer));
      break;
    case 'pbox':
      closeDialog();
      setBox(i);
      break;
    case 'pboxes':
      showBoxChoices();
      break;
    case 'boxedit':
      closeDialog();
      /* 演奏の途中は全体の盤を出しているので、全体から入る */
      if (machine?.mark) w.trail = trailFor(machine.mark, 0);
      openBox(i);
      break;
    case 'boxdel':
      deleteBox(i);
      break;
    case 'boxpick':
      closeDialog();
      chooseBrush(key(i));
      break;
    case 'newbox': {
      closeDialog();
      const shot = shoot();
      if (w.doc.length < MAX_DOC)
        edit(
          () => {
            w.doc.push({ 12: 'S>', 14: 'E' });
            currentBox = w.doc.length - 1;
            w.trail.push(currentBox);
            w.sel = null;
            w.brush = '1';
          },
          '',
          null,
          true,
        );
      editCue(1, w.trail.length - 1);
      growIn(shot);
      break;
    }
    case 'crumb':
      moveTrail(w.trail.slice(0, i + 1));
      break;
    case 'close':
      closeDialog();
      break;
  }
}

/* ---------- 指とマウス ---------- */

/* タップと引きずりは同じ置き方を使う。メニューの中心から指を滑らせると向きが決まる */
interface Drag {
  id: number;
  source: HTMLElement;
  from: number | null;
  c: string;
  x: string;
  srcK: number;
  startX: number;
  startY: number;
  moving: boolean;
  ghost: HTMLElement | null;
  landing: HTMLElement | null;
}
let drag: Drag | null = null;
let flick: { id: number; x: number; y: number } | null = null;
let suppress = false;
/** 最後のクリックの位置 */
let clickAt = { x: 0, y: 0 };

function clearRewound(): void {
  if (!rewound || running) return;
  rewound = false;
  clearTimeout(rewoundTimer);
  drawStatus();
}

const closestEl = (t: EventTarget | null, sel: string): HTMLElement | null =>
  t instanceof Element ? t.closest<HTMLElement>(sel) : null;

document.addEventListener('pointerdown', (e) => {
  suppress = false;
  finishNav();
  clearRewound();
  if (e.button !== 0 || !e.isPrimary || dialog.open) return;
  if (pie) {
    const hub = closestEl(e.target, '.bp-hub');
    if (hub && board()[pie.p]?.[0] !== 'E') flick = { id: e.pointerId, x: e.clientX, y: e.clientY };
    return;
  }
  const cell = closestEl(e.target, '#bp [data-pos]');
  const pick = closestEl(e.target, '#bp [data-pick]');
  if (!cell && !pick) return;
  /* 実行中・結果の表示中は、押したマスの層（吹き出しなら吹き出しの箱）から取る */
  const mk0 = machine?.mark;
  const tr0 = mk0 ? trailFor(mk0, cell?.dataset.layer) : null;
  const srcK = tr0 ? tr0[tr0.length - 1] : current();
  let from: number | null = null,
    c: string,
    x: string;
  if (cell) {
    from = Number(cell.dataset.pos);
    const v = w.doc[srcK]?.[from];
    if (!v) return;
    x = v;
    c = x[0];
  } else if (pick) {
    c = pick.dataset.pick ?? '';
    if (c === 'box') {
      if (!currentBox || currentBox >= w.doc.length) return;
      c = key(currentBox);
    }
    x = fresh(c);
  } else return;
  const source = cell ?? pick;
  if (!source) return;
  drag = {
    id: e.pointerId,
    source,
    from,
    c,
    x,
    srcK,
    startX: e.clientX,
    startY: e.clientY,
    moving: false,
    ghost: null,
    landing: null,
  };
});

function hit(x: number, y: number): HTMLElement | null {
  return closestEl(document.elementFromPoint(x, y), '#bp [data-pos]');
}

/** 落とす先のマスの盤。実行中・結果の表示中は吹き出しの箱、そうでなければ今の盤 */
function layerOf(target: HTMLElement): number {
  const mk = machine?.mark;
  const tr = mk ? trailFor(mk, target.dataset.layer) : null;
  return tr ? tr[tr.length - 1] : current();
}

/** 欄から新しく置くブロック。流れ込む元があれば、その流れを進める向きにする（model.ts の autoDir） */
function freshAt(c: string, target: HTMLElement | null): string {
  if (!target) return fresh(c);
  const k = layerOf(target),
    p = Number(target.dataset.pos);
  return w.doc[k] && !w.doc[k][p] ? fresh(c, autoDir(w.doc, k, p)) : fresh(c);
}

document.addEventListener(
  'pointermove',
  (e) => {
    if (flick) e.preventDefault();
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moving && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 7) return;
    if (!drag.moving) {
      drag.moving = true;
      editSound('lift');
      try {
        drag.source.setPointerCapture(e.pointerId);
      } catch {
        /* 捕まえられない */
      }
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'bp-dragghost';
      drag.ghost.innerHTML = tile(drag.x);
      root.appendChild(drag.ghost);
    }
    e.preventDefault();
    if (drag.ghost) {
      drag.ghost.style.left = `${e.clientX}px`;
      drag.ghost.style.top = `${e.clientY}px`;
    }
    const landing = hit(e.clientX, e.clientY);
    if (landing !== drag.landing) {
      drag.landing?.classList.remove('bp-landing');
      drag.landing = landing;
      landing?.classList.add('bp-landing');
      /* 欄から置くときは、置いたときの向きを引きずっている絵にも出す */
      if (drag.from == null && drag.ghost) drag.ghost.innerHTML = tile(freshAt(drag.c, landing));
    }
  },
  { passive: false },
);

function endFlick(e: PointerEvent): boolean {
  if (!flick || flick.id !== e.pointerId) return false;
  const dx = e.clientX - flick.x,
    dy = e.clientY - flick.y;
  flick = null;
  if (Math.hypot(dx, dy) < 18 || !pie) return false;
  const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3;
  const p = pie.p,
    row = Math.floor(p / COLS),
    col = p % COLS;
  suppress = true;
  if ([col < COLS - 1, row < 4, col > 0, row > 0][d]) setMain(d);
  return true;
}

function endDrag(e: PointerEvent, cancel: boolean): void {
  if (endFlick(e)) return;
  if (!drag || drag.id !== e.pointerId) return;
  const g = drag;
  drag = null;
  if (!g.moving) return;
  suppress = true;
  g.landing?.classList.remove('bp-landing');
  g.ghost?.remove();
  try {
    g.source.releasePointerCapture(e.pointerId);
  } catch {
    /* 放せない */
  }
  if (cancel) return;
  const target = hit(e.clientX, e.clientY);
  if (!target) {
    editSound('back');
    return;
  }
  const to = Number(target.dataset.pos);
  const mk = machine?.mark;
  const dstK = layerOf(target);
  if (g.from != null && g.srcK !== dstK) {
    tell('ほかの箱へは動かせない');
    editSound('back');
    return;
  }
  if (to === g.from) {
    editSound('put');
    return;
  }
  if (g.from == null && isBox(g.c) && num(g.c) >= w.doc.length) return;
  if (g.from == null && isBox(g.c) && num(g.c) === dstK) {
    tell('この箱には置けない');
    editSound('back');
    return;
  }
  if (g.from == null && w.doc[dstK][to]) {
    tell('空きマスへ');
    editSound('back');
    return;
  }
  edit(
    () => {
      drop(w.doc[dstK], g.from, to, g.c, g.from == null ? autoDir(w.doc, dstK, to) : 0);
      w.sel = null;
      if (g.from == null) w.brush = g.c;
    },
    '',
    mk ? trailFor(mk, 0) : null,
  );
  putSound(g.c);
}

/* 押してから離すまでに盤が描き直されると、元のボタンが作り直されてクリックが届かない。押したものを覚えておき、離したときに同じ操作をする */
let tapDown: {
  id: number;
  el: HTMLElement;
  x: number;
  y: number;
  pos: number | null;
  layer: string | undefined;
  pick: string | undefined;
} | null = null;
document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !e.isPrimary || dialog.open || pie) {
    tapDown = null;
    return;
  }
  const cell = closestEl(e.target, '#bp [data-pos]'),
    pick = closestEl(e.target, '#bp [data-pick]');
  const t = cell ?? pick;
  tapDown = t
    ? {
        id: e.pointerId,
        el: t,
        x: e.clientX,
        y: e.clientY,
        pos: cell ? Number(cell.dataset.pos) : null,
        layer: cell?.dataset.layer,
        pick: pick?.dataset.pick,
      }
    : null;
});
document.addEventListener('pointerup', (e) => endDrag(e, false));
document.addEventListener('pointerup', (e) => {
  const t = tapDown;
  tapDown = null;
  if (!t || t.id !== e.pointerId || t.el.isConnected || Math.hypot(e.clientX - t.x, e.clientY - t.y) >= 7 || pie)
    return;
  suppress = true;
  if (t.pos != null) {
    pickLayer = t.layer;
    placeAt(t.pos);
  } else if (t.pick === 'box') {
    if (w.doc.length > 1) showBoxes();
  } else if (t.pick) pickInfo(t.pick);
});
document.addEventListener('pointercancel', (e) => endDrag(e, true));

root.addEventListener('click', (e) => {
  if (suppress && e.detail !== 0) {
    suppress = false;
    e.preventDefault();
    return;
  }
  clickAt = { x: e.clientX, y: e.clientY };
  if (secondTap(e)) {
    pressHub(e.clientX, e.clientY);
    return;
  }
  if (hubTap && !pie && e.detail && !dialog.open && now() - hubTap.t < DOUBLE_MS) {
    if (Math.hypot(e.clientX - hubTap.x, e.clientY - hubTap.y) < DOUBLE_PX) {
      pickLayer = hubTap.layer;
      placeAt(hubTap.p);
      return;
    }
  }
  if (pie && e.target === pieEl) {
    closePie();
    return;
  }
  const button = closestEl(e.target, 'button');
  if (!button || (button as HTMLButtonElement).disabled || !root.contains(button)) return;
  if (button.dataset.act) {
    command(button.dataset.act, Number(button.dataset.i));
    return;
  }
  if (button.dataset.pos != null) {
    pickLayer = button.dataset.layer;
    placeAt(Number(button.dataset.pos));
    return;
  }
  const c = button.dataset.pick;
  if (c) {
    if (c === 'box') showBoxes();
    else pickInfo(c);
  }
});

/* 目標の音の表: 拍を押すとその拍の目標の音、左の音の名前を押すとその音を鳴らす。演奏中は鳴らさない */
el('score').addEventListener('click', (e) => {
  if (running || preview >= 0) return;
  const t = closestEl(e.target, '[data-i],[data-n]');
  if (!t) return;
  let c = t.dataset.n;
  if (t.dataset.i != null) {
    const i = Number(t.dataset.i);
    c = task().goal[i];
    if (c == null) return;
    const cell = el('score').querySelector<HTMLElement>(`.bp-c${c}[data-i="${i}"]`);
    if (cell) {
      cell.classList.remove('bp-tap');
      void cell.offsetWidth;
      cell.classList.add('bp-tap');
    }
  }
  if (c == null) return;
  audio.ready();
  audio.tone(c, 250);
});

dialog.addEventListener('click', (e) => {
  if (e.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog();
});

speedEl.addEventListener('change', () => {
  if (speedEl.value === '525') forget('bp:speed');
  else store('bp:speed', speedEl.value);
  /* 速さの変更は次の音から反映する（planBeat は次の音のときに今の速さで組み直す） */
  if (machine?.mark && !machine.beat?.gap) {
    machine.beat = planBeat(machine, null, trDur(), speed());
    interval = machine.beat.h;
  }
});

const typing = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

document.addEventListener('keydown', (e) => {
  clearRewound();
  if (dialog.open || typing(e.target)) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
    return;
  }
  if (pie) {
    const d = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].indexOf(e.key);
    if (d >= 0) {
      e.preventDefault();
      setMain(d);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      remove();
      return;
    }
    if (e.key === 'Escape') {
      closePie();
      return;
    }
  }
  if (e.key === 'Escape') {
    if (running) run();
    else if (preview >= 0) stop();
  }
});

addEventListener('resize', () => {
  finishNav();
  if (machine) {
    finishTr();
    dropLingers();
    drawBoard();
  }
  if (pie) drawPie();
  drawCursor(true);
});
addEventListener(
  'scroll',
  () => {
    if (pie) closePie();
  },
  { passive: true },
);

/* ---------- 編集で箱の中身を表示する・外へ戻るときの動き ----------
   盤の見た目をコピーしておき、入るときはコピーの上で新しい盤を箱のブロックから広げ、出るときはコピーを箱のブロックへ縮める。
   動いている間に押したら、すぐ最後の形にする */

const GROW_MS = 480,
  SHRINK_MS = 540;
interface Shot {
  view: HTMLElement;
  /** 押した箱のブロックの位置 */
  from: Rect | null;
}
let nav: { anims: Animation[]; view: HTMLElement } | null = null;
/** 今の盤のコピーを作る。動きを減らす設定では null */
function shoot(cell: HTMLElement | null = null): Shot | null {
  finishNav();
  if (reduced()) return null;
  const view = document.createElement('div');
  view.className = 'bp-shot';
  view.inert = true;
  view.setAttribute('aria-hidden', 'true');
  view.append(boardEl.cloneNode(true), layersEl.cloneNode(true));
  for (const e of view.children) e.removeAttribute('id');
  for (const e of view.querySelectorAll('.bp-hop,.bp-shake,.bp-selected'))
    e.classList.remove('bp-hop', 'bp-shake', 'bp-selected');
  return { view, from: cell ? relRect(cell) : null };
}
function finishNav(): void {
  const n = nav;
  nav = null;
  if (!n) return;
  for (const a of n.anims) a.cancel();
  n.view.remove();
}
function startNav(view: HTMLElement, anims: Animation[]): void {
  const n = { view, anims };
  nav = n;
  Promise.all(anims.map((a) => a.finished))
    .then(() => {
      if (nav === n) finishNav();
    })
    .catch(() => {});
}
/** 盤 B を枠線 C に重ねる変形。C がなければ盤の中央で少し小さくする */
function fitTo(B: Rect, C: Rect | null): string {
  if (!C) return 'scale(.6)';
  const dx = C.x + C.w / 2 - (B.x + B.w / 2),
    dy = C.y + C.h / 2 - (B.y + B.h / 2);
  return `translate(${dx}px,${dy}px) scale(${C.w / B.w},${C.h / B.h})`;
}
/** 箱のブロックから中身の盤が広がる */
function growIn(shot: Shot | null): void {
  if (!shot) return;
  const small = fitTo(relRect(boardEl), shot.from);
  wrapEl().insertBefore(shot.view, boardEl);
  startNav(shot.view, [
    boardEl.animate(
      [
        { transform: small, opacity: 0 },
        { opacity: 1, offset: 0.25 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: GROW_MS, easing: EASE, fill: 'backwards' },
    ),
    shot.view.animate([{ opacity: 1 }, { opacity: 0.3 }], { duration: GROW_MS, easing: 'linear', fill: 'both' }),
  ]);
}
/** 中身の盤が箱のブロック（cell）へ縮み、外の盤が見える。縮んだ先に短い残光を残す */
function shrinkOut(shot: Shot | null, cell: HTMLElement | null): void {
  if (!shot) return;
  const t = cell ? relRect(cell) : null;
  shot.view.classList.add('bp-over');
  wrapEl().appendChild(shot.view);
  startNav(shot.view, [
    shot.view.animate(
      [
        { transform: 'none', opacity: 1 },
        { opacity: 1, offset: 0.7 },
        { transform: fitTo(relRect(boardEl), t), opacity: 0 },
      ],
      { duration: SHRINK_MS, easing: EASE, fill: 'both' },
    ),
    boardEl.animate([{ opacity: 0.3 }, { opacity: 1 }], { duration: SHRINK_MS, easing: 'linear' }),
  ]);
  if (t) afterglow(t, SHRINK_MS * 0.6, 520);
}

/* ---------- 箱に入る・出るときの動き ---------- */

const EASE = 'cubic-bezier(.45,0,.2,1)';
interface Tr {
  anims: Animation[];
  cleanup: () => void;
}
let tr: Tr | null = null;
let hideCursor = false;
let scoreHold = -1;
let pickLayer: string | null | undefined = null;
const wrapEl = (): HTMLElement => el('boardwrap');
function relRect(e: Element): Rect {
  const a = e.getBoundingClientRect(),
    b = wrapEl().getBoundingClientRect();
  return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
}
/** 止めたあとに触ったマスが属する盤までの道筋 */
function trailFor(mk: Mark, layer: string | number | null | undefined): number[] {
  return mk.trail.slice(0, (layer == null || layer === '' ? 0 : Number(layer)) + 1);
}
/** 流れの枠線のコピー。frames は [時刻 0〜1, 枠線] */
function ghost(frames: [number, Rect][], T: number): [HTMLElement, Animation] {
  const g = document.createElement('div');
  g.className = 'bp-ghostcur';
  wrapEl().appendChild(g);
  const pad = 4;
  const kf = frames.map(([o, r]) => ({
    offset: o,
    transform: `translate(${r.x - pad}px,${r.y - pad}px)`,
    width: `${r.w + pad * 2}px`,
    height: `${r.h + pad * 2}px`,
    easing: EASE,
  }));
  return [g, g.animate(kf, { duration: T, fill: 'both' })];
}
function startTr(anims: Animation[], cleanup: () => void): void {
  const t: Tr = { anims, cleanup };
  tr = t;
  Promise.all(anims.map((a) => a.finished))
    .then(() => {
      if (tr === t) endTr();
    })
    .catch(() => {});
}
function endTr(): void {
  const t = tr;
  tr = null;
  if (!t) return;
  t.cleanup();
  hideCursor = false;
  cursorEl.style.visibility = following ? 'hidden' : '';
  if (scoreHold >= 0) {
    scoreHold = -1;
    drawScore();
  }
  if (machine?.mark) {
    cursorEl.classList.remove('bp-bump');
    void cursorEl.offsetWidth;
    cursorEl.classList.add('bp-bump');
  }
}
function finishTr(): void {
  if (!tr) return;
  for (const a of tr.anims)
    try {
      a.finish();
    } catch {
      /* 終わっている */
    }
  endTr();
}
function cancelTr(): void {
  if (!tr) return;
  for (const a of tr.anims)
    try {
      a.cancel();
    } catch {
      /* 終わっている */
    }
  endTr();
}
interface AnimCtx {
  snap: Before | null;
  mk: Mark;
  boxP: number;
  T: number;
  add: (a: Animation) => Animation;
  trash: (() => void)[];
}
function animateTr(snap: Before | null, mk: Mark, dir: number, boxP: number, T: number): void {
  const anims: Animation[] = [],
    trash: (() => void)[] = [];
  const add = (a: Animation): Animation => {
    anims.push(a);
    return a;
  };
  const ctx: AnimCtx = { snap, mk, boxP, T, add, trash };
  if (dir > 0) enterAnim(ctx);
  else exitAnim(ctx);
  if (!anims.length) {
    hideCursor = false;
    cursorEl.style.visibility = '';
    scoreHold = -1;
    drawScore();
    for (const f of trash) f();
    return;
  }
  startTr(anims, () => {
    for (const a of anims)
      try {
        a.cancel();
      } catch {
        /* 終わっている */
      }
    for (const f of trash) f();
  });
}

/* T3 切り替えない: 盤はそのまま。箱のブロックのそばに中身の小さな盤を吹き出しで開く */
function layerEl(i: number): HTMLElement | null {
  return i === 0 ? boardEl : layersEl.querySelector<HTMLElement>(`.bp-bubble[data-layer="${i}"]`);
}
function cursorCell(mark: Mark): HTMLElement | null {
  return layerEl(mark.trail.length - 1)?.querySelector<HTMLElement>(`[data-pos="${mark.p}"]`) ?? null;
}
function layout(m: Run, mk: Mark): Lay[] {
  const B = relRect(boardEl);
  const cells = [...boardEl.children].map(relRect);
  const cacheKey = [mk.trail.join(), m.boxAt.join(), Math.round(B.w), Math.round(B.h)].join('|');
  m.bubbleCache ??= new Map();
  const hitC = m.bubbleCache.get(cacheKey);
  if (hitC) return hitC;
  const top = w.doc[mk.trail[0]];
  const open = m.boxAt[0];
  const nx = nextPos(top, open);
  const isImp = (i: number): boolean => !!top[i] && (top[i][0] === 'E' || i === nx);
  const ctx: Ctx = {
    bd: { x0: B.x, y0: B.y, x1: B.x + B.w, y1: B.y + B.h },
    bc: Math.round(cells[0].w * 0.64),
    step: cells[COLS].y - cells[0].y,
    /* 外の盤のゴールは、開いている箱のブロックと同じ重さで避ける */
    keep: [grow(cells[open], 4), ...cells.filter((_, i) => top[i]?.[0] === 'E')],
    imp: cells.filter((_, i) => isImp(i)),
    filled: cells.filter((_, i) => top[i] && i !== open && !isImp(i)),
    bubbles: [],
    chain: [mk.trail[0]],
  };
  let a = cells[open];
  const out: Lay[] = [];
  for (let i = 1; i < mk.trail.length; i++) {
    const k = mk.trail[i];
    /* 分かれ目のある箱は、矢印の列が読める大きさにする（小さい画面だけ） */
    const hasY = Object.values(w.doc[k] ?? {}).some((v) => v[0] === 'Y');
    const bigY = hasY && cells[0].w * 0.64 < 42;
    ctx.bc = Math.round(cells[0].w * (bigY ? 0.8 : 0.64));
    const res = bestBubble(w.doc, a, k, ctx, 2, i >= 2 || bigY);
    out.push({ ...res, a, k });
    if (i < mk.trail.length - 1) {
      a = cellInBubble(res.R, res.S, m.boxAt[i]);
      ctx.keep = [...ctx.keep, grow(a, 4)];
      ctx.imp = [...ctx.imp, ...impIn(w.doc[k] ?? {}, res.R, res.S, m.boxAt[i])];
      ctx.bubbles = [...ctx.bubbles, res.R];
      ctx.heads = [...(ctx.heads ?? []), { x: res.R.x, y: res.R.y, w: res.R.w, h: BH }];
      ctx.chain = [...ctx.chain, k];
    }
  }
  m.bubbleCache.set(cacheKey, out);
  return out;
}
function renderLayers(): void {
  const m = machine,
    mk = m?.mark;
  if (!m || !mk || mk.trail.length <= 1 || m.boxAt.length < mk.trail.length - 1) {
    layersEl.innerHTML = '';
    return;
  }
  const n = mk.trail.length;
  let h = '';
  layout(m, mk).forEach(({ c, S, R, a, k }, j) => {
    const i = j + 1,
      top = i === n - 1;
    const b = w.doc[k] ?? {};
    const passes = top ? (mk.v ?? {}) : (m.stack[i]?.v ?? {});
    const opened = top ? -1 : m.boxAt[i];
    const tl = tailSVG(c.side, a, R, S);
    const path = mk.trail
      .slice(1, i + 1)
      .map((kk) => `箱 ${boxName(kk)}`)
      .join(' › ');
    let cellsH = '';
    for (let r = S.r0; r < S.r0 + S.rows; r++)
      for (let q = S.c0; q < S.c0 + S.cols; q++) {
        const p = r * COLS + q,
          x = b[p],
          op = opened === p;
        cellsH += `<button type="button" class="bp-cell ${x ? 'bp-filled' : 'bp-empty'}${op ? ' bp-opened' : ''}" data-pos="${p}" data-layer="${i}" aria-label="箱 ${boxName(k)}、${r + 1} 行 ${q + 1} 列、${describe(x)}">${
          x
            ? tile(x, {
                used: top && mk.p === p ? (mk.d ?? -1) : -1,
                passes: passes[p] || 0,
                cls: shakeAt === `${k}:${p}` ? 'bp-shake' : '',
                open: op,
              })
            : ''
        }</button>`;
      }
    h += `<div class="bp-bubble bp-${c.side}${top ? ' bp-top' : ''}" data-layer="${i}" style="left:${R.x}px;top:${R.y}px;width:${S.W}px;height:${S.H}px;--bc:${S.bc}px;z-index:${10 + i}" data-tip="${tl.tip.join(',')}"><div class="bp-bhead">${icon('box')}${path}</div><div class="bp-bgrid" style="grid-template-columns:repeat(${S.cols},var(--bc));grid-template-rows:repeat(${S.rows},var(--bc))">${cellsH}</div>${tl.svg}</div>`;
  });
  layersEl.innerHTML = h;
  reattachOpening();
}
/** しっぽの先（吹き出しの外枠からの座標） */
const tailTip = (e: HTMLElement): number[] => (e.dataset.tip ?? '0,0').split(',').map(Number);
/** 流れの枠線が今見えている位置。動いている途中なら途中の位置 */
function cursorNow(fallback: Rect): Rect {
  if (following) return { ...following.cur };
  if (cursorEl.hidden || cursorEl.style.visibility === 'hidden') return fallback;
  const r = relRect(cursorEl);
  return { x: r.x + 4, y: r.y + 4, w: r.w - 8, h: r.h - 8 };
}
interface Before {
  E: Rect;
  el?: HTMLElement;
}
function captureBefore(prev: Mark, dir: number): Before | null {
  const n = prev.trail.length;
  const layer = layerEl(n - 1);
  const cell = layer?.querySelector(`[data-pos="${prev.p}"]`);
  if (!layer || !cell) return null;
  const at = relRect(cell);
  if (dir > 0) return { E: cursorNow(at) };
  return { el: layer.cloneNode(true) as HTMLElement, E: cursorNow(at) };
}
const mix = (a: Rect, b: Rect, p: number): Rect => ({
  x: a.x + (b.x - a.x) * p,
  y: a.y + (b.y - a.y) * p,
  w: a.w + (b.w - a.w) * p,
  h: a.h + (b.h - a.h) * p,
});
const easeIO = (p: number): number => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

/* 開く動き。拍の中の動き（T）より長くてよく、次の歩にまたがって開く。速さ 1 倍で約 0.39 秒、閉じる動きは約 0.5 秒 */
const openDur = (): number => Math.round(Math.min(480, Math.max(200, speed() * 0.75)));
const exitDur = (): number => Math.round(Math.min(600, Math.max(220, speed() * 0.95)));
const OPEN_KF: Keyframe[] = [
  { transform: 'scale(.12)', opacity: 0 },
  { transform: 'scale(1.03)', opacity: 1, offset: 0.75 },
  { transform: 'none', opacity: 1 },
];
let opening: { layer: number; origin: string; start: number; D: number; anim: Animation | null } | null = null;
/** 開いている間、流れの枠線のコピーが吹き出しの中のマスを追う */
let following: { gh: HTMLElement; t: Rect; T: number; cur: Rect; last: number | null; raf: number } | null = null;
const timelineNow = (): number => Number(document.timeline.currentTime ?? 0);
function attachOpening(e: HTMLElement): void {
  if (!opening) return;
  try {
    opening.anim?.cancel();
  } catch {
    /* 終わっている */
  }
  e.style.transformOrigin = opening.origin;
  const a = e.animate(OPEN_KF, { duration: opening.D, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'both' });
  a.startTime = opening.start;
  opening.anim = a;
}
/** 盤を描き直すと吹き出しの要素が作り直されるので、同じ時刻から動きをつなぐ */
function reattachOpening(): void {
  if (!opening) return;
  const e = layerEl(opening.layer);
  if (!e) {
    endFollow();
    return;
  }
  attachOpening(e);
}
function placeGhost(g: HTMLElement, r: Rect): void {
  g.style.transform = `translate(${r.x - 4}px,${r.y - 4}px)`;
  g.style.width = `${r.w + 8}px`;
  g.style.height = `${r.h + 8}px`;
}
function followFrame(): void {
  const f = following;
  if (!f) return;
  const cell = machine?.mark && cursorCell(machine.mark);
  if (!cell) {
    endFollow();
    return;
  }
  const time = opening ? timelineNow() - opening.start : Number.POSITIVE_INFINITY;
  const live = relRect(cell);
  const t = now();
  if (time < f.T) {
    /* 箱のブロックで待ち、開いていく吹き出しの中の開始のブロックへ移る */
    const a = 0.45,
      p = time < a * f.T ? 0 : easeIO(Math.min(1, (time - a * f.T) / ((1 - a) * f.T)));
    f.cur = mix(f.t, live, p);
  } else if (f.last == null) f.cur = live;
  else f.cur = mix(f.cur, live, 1 - Math.exp(-(t - f.last) / 35));
  f.last = t;
  placeGhost(f.gh, f.cur);
  if (time >= Math.max(f.T, opening ? opening.D : 0) + 40) endFollow();
  else f.raf = requestAnimationFrame(followFrame);
}
function endFollow(redraw = true): void {
  if (opening) {
    try {
      opening.anim?.cancel();
    } catch {
      /* 終わっている */
    }
    const e = layerEl(opening.layer);
    if (e) e.style.transformOrigin = '';
    opening = null;
  }
  if (!following) return;
  cancelAnimationFrame(following.raf);
  following.gh.remove();
  following = null;
  cursorEl.style.visibility = hideCursor ? 'hidden' : '';
  if (redraw && machine?.mark) drawCursor(true);
}
function enterAnim({ snap, mk, boxP, T, add }: AnimCtx): void {
  const n = mk.trail.length;
  const e = layerEl(n - 1),
    src = layerEl(n - 2)?.querySelector(`[data-pos="${boxP}"]`);
  /* 動きを減らす設定では、動かさずにその場で切り替える */
  if (reduced() || !e || !src) return;
  const tileR = relRect(src);
  /* 閉じている途中の吹き出しは見出しを隠して薄くし、早送りで閉じ切る */
  for (const l of lingers) hurryLinger(l);
  const [ox, oy] = tailTip(e);
  opening = {
    layer: n - 1,
    origin: `${ox}px ${oy}px`,
    start: timelineNow(),
    D: Math.max(openDur(), T * 0.8),
    anim: null,
  };
  attachOpening(e);
  const g = document.createElement('div');
  g.className = 'bp-ghostcur';
  wrapEl().appendChild(g);
  const from = snap?.E ?? tileR;
  following = { gh: g, t: from, T, cur: from, last: null, raf: 0 };
  placeGhost(g, following.cur);
  /* 拍の中の区切り（T）は流れの枠線のコピーの見えない動きで数える */
  add(g.animate([{ opacity: 1 }, { opacity: 1 }], { duration: T, fill: 'both' }));
  followFrame();
}

/* 閉じる動き。流れの枠線の動き（拍の中）と切り離し、次の歩にまたがって閉じる */
interface Linger {
  el: HTMLElement;
  anim: Animation;
  hurried: boolean;
}
let lingers: Linger[] = [];
function lingerHost(): HTMLElement {
  let h = root.querySelector<HTMLElement>('.bp-linger');
  if (!h) {
    h = document.createElement('div');
    h.className = 'bp-linger';
    h.setAttribute('aria-hidden', 'true');
    wrapEl().appendChild(h);
  }
  return h;
}
function dropLingers(): void {
  endFollow();
  for (const l of lingers) {
    try {
      l.anim.cancel();
    } catch {
      /* 終わっている */
    }
    l.el.remove();
  }
  lingers = [];
  cueEnd = 0;
  cueSkip = 0;
  lastNoteT = null;
}
const HURRY = 3;
function hurryLinger(l: Linger): void {
  if (l.hurried) return;
  l.hurried = true;
  l.el.classList.add('bp-hurry');
  l.anim.updatePlaybackRate(HURRY);
}
function addLinger(e: HTMLElement, anim: Animation, total: number): void {
  const l: Linger = { el: e, anim, hurried: false };
  lingers.push(l);
  const done = (): void => {
    e.remove();
    lingers = lingers.filter((x) => x !== l);
  };
  anim.finished.then(done).catch(() => {});
  /* 動きの終わりの通知が来ないときも、閉じ終わる時刻に片付ける */
  setTimeout(() => {
    if (!lingers.includes(l)) return;
    try {
      anim.finish();
    } catch {
      /* 終わっている */
    }
    done();
  }, total + 120);
}
/** 枠線 t のまわりに、delay 後から duration の間だけ残光を出す */
function afterglow(t: Rect, delay: number, duration: number): void {
  const glow = document.createElement('div');
  glow.className = 'bp-afterglow';
  glow.style.cssText = `left:${t.x - 4}px;top:${t.y - 4}px;width:${t.w + 8}px;height:${t.h + 8}px`;
  lingerHost().appendChild(glow);
  const a = glow.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.12 }, { opacity: 0 }], {
    delay,
    duration,
    easing: 'ease-out',
    fill: 'both',
  });
  addLinger(glow, a, delay + duration);
}
function exitAnim({ snap, mk, boxP, T, add, trash }: AnimCtx): void {
  const n = mk.trail.length;
  const cell = layerEl(n - 1)?.querySelector<HTMLElement>(`[data-pos="${boxP}"]`);
  const nextCell = cursorCell(mk);
  if (!cell || !nextCell) return;
  cell.classList.add('bp-opened');
  trash.push(() => cell.classList.remove('bp-opened'));
  const t = relRect(cell);
  const N = relRect(nextCell);
  /* 動きを減らす設定では、動かさずにその場で切り替える */
  if (reduced() || !snap?.el) return;
  const old = snap.el;
  old.classList.remove('bp-top');
  old.classList.add('bp-closing');
  for (const b of old.querySelectorAll('button')) b.tabIndex = -1;
  lingerHost().appendChild(old);
  const [ox, oy] = tailTip(old);
  old.style.transformOrigin = `${ox}px ${oy}px`;
  /* 流れの枠線が箱のブロックに着くころから閉じ始め、拍の外へはみ出さずに次の歩へ重ねて続ける */
  const Dx = exitDur();
  const a = old.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: 'scale(.62)', opacity: 0.92, offset: 0.45 },
      { transform: 'scale(.12)', opacity: 0 },
    ],
    { delay: T * 0.5, duration: Dx, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'both' },
  );
  addLinger(old, a, T * 0.5 + Dx);
  /* ゴール → 箱のブロック（動きの 50%）→ 少し待つ → 次のブロック（38%） */
  const [gh, ga] = ghost(
    [
      [0, snap.E],
      [0.5, t],
      [0.62, t],
      [1, N],
    ],
    T,
  );
  /* 通った箱のブロックに短い残光を残し、どこから出たかを追えるようにする */
  afterglow(t, T * 0.5, Math.max(360, exitDur()));
  add(ga);
  trash.push(() => gh.remove());
}

/* ---------- 箱に入る・出るの合図 ----------
   入ると上がる、出ると下がる。深さ 1 は ド5・ソ5、深さ 2 は ミ5・ラ5（4 度上）。ド4〜ラ4 の曲の音の強い倍音（1・4 倍）と重ならない高さ */
let lastNoteT: number | null = null,
  cueEnd = 0,
  cueSkip = 0;
const CUE_LO = [523.25, 659.26],
  CUE_HI = [783.99, 880];
/** この歩のあと、次に音が出るまでの時間（最初の音の前に使う） */
function etaNote(m: Run): number {
  const b = m.beat;
  const p = probe(m);
  if (!p.mark) return interval;
  const before = p.out.length;
  let depth = p.mark.trail.length,
    t = b?.Ws?.[b.i] ?? interval,
    n = 0;
  while (!p.done && !p.error && p.out.length === before && n < 16) {
    tick(p);
    n++;
    const j = b ? b.i + n : 0;
    if (p.mark && p.mark.trail.length !== depth) t += b?.Ls?.[j] ?? trDur();
    depth = p.mark?.trail.length ?? depth;
    if (p.out.length === before) t += b?.Ws?.[j] ?? interval;
  }
  return t;
}
function boxCue(dir: number, depth: number, T: number, grew: boolean, pn: number | null): void {
  const m = machine;
  if (!m) return;
  if (dir > 0 && cueSkip > 0) {
    cueSkip--;
    return;
  }
  cueSkip = 0;
  const t0 = now();
  const d = Math.min(2, Math.max(1, depth)) - 1;
  const b = m.beat;
  /* 実行中に出たあと同じ拍の中で入るときは、下がって上がる 1 つの合図にまとめ、その拍の入る音は鳴らさない */
  const rest = running && !grew && b?.dirs ? b.dirs.slice(b.i) : [];
  const nEnter = dir < 0 ? rest.filter((x) => x > 0).length : 0;
  const merge = nEnter > 0;
  const d2 = Math.min(2, Math.max(1, depth - 1 + nEnter)) - 1;
  const gap = running ? b?.gap || speed() : speed();
  const fast = running && gap < 262;
  let fs = merge ? [CUE_HI[d], CUE_LO[d], CUE_HI[d2]] : dir > 0 ? [CUE_LO[d], CUE_HI[d]] : [CUE_HI[d], CUE_LO[d]];
  const one = merge ? CUE_HI[d2] : dir > 0 ? CUE_HI[d] : CUE_LO[d];
  const sp0 = running ? Math.max(40, Math.min(70, gap * 0.13)) : 70;
  /* 入る音は動きの始まり、出る音は流れの枠線が箱のブロックに着くころ。まとめた合図は最後の上がる音を入る動きの始まりに合わせる */
  let want = t0 + (dir < 0 ? T * 0.5 : 0);
  if (merge && !fast) {
    const k = rest.indexOf(1);
    let at = t0 + T;
    for (let j = 0; j <= k; j++) {
      at += b.Ws[b.i + j] || 0;
      if (j < k) at += b.Ls[b.i + j + 1] || 0;
    }
    want = Math.max(want, at - 2 * sp0);
  }
  /* 曲の音: 直前に鳴った音 P、これから鳴る音 N（この歩の音か次の拍の音） */
  const a = Math.min(100, gap * 0.3);
  let wins: [number, number][];
  if (running) {
    let P: number | null = null,
      N = t0 + T;
    if (grew) P = pn;
    else if (pn != null) {
      N = pn + gap;
      while (N <= t0) N += gap;
      P = N - gap;
    }
    if (!grew && pn == null) {
      /* 最初の音の前は、最初の音が鳴る時刻を先読みする */
      N = t0 + T + etaNote(m);
      wins = [
        [t0, N - 20],
        [N + a, N + gap - 20],
      ];
    } else
      wins = [
        [P == null ? t0 : P + a, N - 20],
        [N + a, N + gap - 20],
      ];
  } else {
    /* 1 歩ずつ: この歩の音（あれば）の前、だめならその後 */
    const lo = pn != null ? Math.max(t0, pn + a) : t0;
    wins = grew
      ? [
          [lo, t0 + T - 20],
          [t0 + T + a, Number.POSITIVE_INFINITY],
        ]
      : [[lo, Number.POSITIVE_INFINITY]];
  }
  const pl = placeCue(fast ? 1 : fs.length, want, t0, wins, sp0);
  if (!pl) return;
  if (pl.k === 1) fs = [one];
  let { start } = pl;
  if (start < cueEnd + 15 && running) start = cueEnd + 15;
  cueEnd = start + (fs.length - 1) * pl.sp + pl.len;
  if (merge) cueSkip = nEnter;
  audio.cue(fs, (start - t0) / 1000, pl.sp / 1000, pl.len / 1000, dir);
}

/** 編集のときの箱の合図（箱づくり・中身の表示・全体へ戻る）。演奏のときと同じ音。実行中に鳴らし直すときは曲と重ねない */
function editCue(dir: number, depth: number): void {
  if (running || !audio.on) return;
  audio.ready();
  const d = Math.min(2, Math.max(1, depth)) - 1;
  const fs = dir > 0 ? [CUE_LO[d], CUE_HI[d]] : [CUE_HI[d], CUE_LO[d]];
  /* 1 歩ずつのときの合図と同じ間隔（70 ms）と長さ */
  audio.cue(fs, 0, 0.07, (70 * 1.3 + 30) / 1000, dir);
}

/* ---------- 音の切り替え ---------- */

const sndBtn = el<HTMLButtonElement>('snd');
sndBtn.addEventListener('click', () => {
  audio.on = !audio.on;
  if (audio.on) audio.ready();
  else audio.hush();
  sndBtn.setAttribute('aria-pressed', String(audio.on));
});
storeToggle(sndBtn);
/* 動かし始めたあとに鳴らせるよう、ページのどこかを押したら音を用意する */
root.addEventListener('pointerdown', () => audio.ready());
/* 隠れたら止める（タイマが間引かれて拍が崩れるため）。スマートフォンでは音も止める */
const hide = (): void => {
  if (running) {
    pauseRun();
    audio.hush();
    draw();
  }
  if (preview >= 0) stop();
};
autoPause(audio, { pause: hide, hidden: hide });

/* ---------- むずかしいモード ---------- */

const hardBtn = el<HTMLButtonElement>('hard');
hardBtn.addEventListener('click', () => {
  hard = !hard;
  hardBtn.setAttribute('aria-pressed', String(hard));
  if (hard) store('bp:hard', true);
  else forget('bp:hard');
  changeTask(index);
});

/* ---------- 起動 ---------- */
restore();
hardBtn.setAttribute('aria-pressed', String(hard));
changeTask(index);
