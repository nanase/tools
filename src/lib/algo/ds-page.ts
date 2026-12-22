/**
 * データ構造のページ（B木・二分ヒープ・ディクショナリ・赤黒木）の client の骨組み。
 * 操作の列を先に記録し、再生で 1 手ずつ図と音へ出す。表示は 単独（1 行）・比較（複数の行を同時に）・一覧（1 行と計算量の表）の 3 つ。
 * 状態（選んだデータ構造・工程・手・聞く行・なぞっている所）と、再生の時計・再生バー・音・表示と比較の対象の選択肢を持つ。
 * 受け持つのは、再生、比較の枠と表、表示の切り替え、データ構造と形の選択、一覧の表のクリック、音、起動である。
 * 記録の作り方、図の描き方、結果の表示、操作の表の中身はページが hooks で渡す。
 * マークアップは components/DsPage.astro が持つ。B木・二分ヒープ・赤黒木は pages/b-tree.astro・binary-heap.astro・red-black-tree.astro に書く。要素の id は `<id>-st` のように根の id を前に付ける
 */

import { autoPause } from '../music/auto-pause';
import { widthQuery } from '../ui/breakpoints';
import { Choice } from '../ui/choice';
import { $, $$ } from '../ui/dom';
import { RM } from '../ui/motion';
import { ParamGroup } from '../ui/param';
import type { ParamDef } from '../ui/param-def';
import { bindStepTransport, StepClock } from '../ui/step-player';
import { store, stored, storeToggle } from '../ui/store';
import { storedOneOf } from '../ui/stored';
import { onThemeChange } from '../ui/theme';
import { type BarShape, SHAPES } from './bar-shapes';
import { SortAudio, TONE_MAX } from './sort-audio';

export type DsMode = 'one' | 'cmp' | 'list';

/** 図の 1 行。ページの fig.ts の Cell がこの形を満たす */
export interface DsCell {
  trace: { def: { id: string }; frames: readonly { say: string }[] };
  /** 枠の見出し（比較） */
  name: string;
  /** 比較の枠のキャンバス */
  cv?: HTMLCanvasElement;
}
type FrameOf<C extends DsCell> = C['trace']['frames'][number];

/** 図を描くときに骨組みが渡す値 */
export interface DsDrawOpt<H> {
  cmp: boolean;
  hover: H | null;
  say: string;
  now: number;
  rate: number;
  snap: boolean;
}

/** 操作の表の 1 行: 操作・ボタンの文字・やり方・計算量（HTML）・回数（HTML） */
export type DsOpRow = readonly [k: string, label: string, how: string, big: string, count: string];

export interface DsPageHooks<C extends DsCell, S, H> {
  /** ページの根の id（bt・hp・dc・rb） */
  id: string;
  /** データ構造の選択肢。比較で選んだものはこの順に並べる */
  defs: readonly { id: string; name: string }[];
  /** 保存した値が無いときに選ぶデータ構造と、比較で並べるもの */
  cur: string;
  sel: readonly string[];
  /** 初めの工程 */
  stage: S;
  /** 速さ・数・音量の項目（k は sp・n・vol） */
  params: readonly ParamDef[];
  /** 入力の形（#<id>-shape）を選べる */
  shape: boolean;
  /** 比較の対象がデータ構造でない間は、データ構造のボタンを押せなくし、押した状態も出さない */
  lockStr?: boolean;
  /** 一覧の表では、項目の外を押しても再生を止める */
  stopOnMatrix?: boolean;
  /** 比較の表の見出し（左端の列を除く） */
  rankHead: readonly string[];

  /** 今の表示と比較の対象で、図の行を記録する */
  cells(): C[];
  /** 工程の範囲のコマの番号 */
  span(c: C): readonly [number, number];
  /** 聞く行の s 手目に鳴らす音 */
  tones(c: C, s: number): number[];
  /** 音の高さの上限。c は聞く行 */
  vm(c: C | undefined): number;
  /** 図を描く。動きが残っていれば true を返す */
  draw(cv: HTMLCanvasElement, cells: C[], o: DsDrawOpt<H>): boolean;
  /** 手での操作を捨て、今の設定で操作の列を作り直す。startOver の初めに呼ぶ */
  fresh(): void;
  /** startOver の終わりに呼ぶ */
  freshDone?(): void;
  /** 工程のボタンを押した。v は data-s。工程に入って描き直す */
  toStage(v: string): void;
  /** 一覧の表で操作を選んだ。k は data-k。その操作の工程に入る */
  pickOp(k: string): void;
  /** 一覧の表で選んだ操作を、初めから記録する */
  runOp(): void;
  syncResults(): void;
  syncStages(): void;
  /** 操作の表のボタンを、押せるかに合わせる（単独と一覧） */
  syncOps(): void;
  /** syncAll のうち、ページだけの表示。データ構造の選択の後、操作の表の前に呼ぶ */
  syncMore?(): void;
  /** 操作の表の行を返す */
  opRows(): DsOpRow[];
  /** 操作の表の行を .astro に書いておくページが、opRows の値を行へ入れる。無ければ行を作り直す */
  fillOps?(rows: readonly DsOpRow[]): void;
  /** 一覧の表を組み立てる。無ければ .astro が持つ表を使う */
  buildMatrix?(): void;
  /** 単独と一覧のときに、図をなぞれるかを返す */
  canHover?(): boolean;
  /** 図の上の点 (x, y) で指しているものを返す。何も無ければ null */
  hit(x: number, y: number): H | null;
  /** なぞっているものの説明。null なら工程の説明のまま */
  describe(k: H): string | null;
  /** テーマの色を読み直す */
  readColors(): void;
  /** 起動のとき、初めて記録する前に呼ぶ */
  boot?(): void;
}

const isShape = (v: unknown): v is BarShape => SHAPES.some((s) => s[0] === v);
const figTop = () => $('.a-fig').scrollIntoView({ block: 'start', behavior: RM.matches ? 'auto' : 'smooth' });

export class DsPage<C extends DsCell, S, H, B extends string> {
  private readonly root: HTMLElement;
  private readonly cv: HTMLCanvasElement;
  private readonly audio = new SortAudio();
  cur: string;
  sel: string[];
  shape: BarShape;
  /** 数と速さ。ParamGroup が生成のときに入れる */
  n = 0;
  rate = 0;
  seed = 3;
  stage: S;
  /** 手で操作したか（リセットできる間） */
  manual = false;
  cells: C[] = [];
  step = 0;
  /** 音を聞く行 */
  private hear = 0;
  private hover: H | null = null;
  /** なぞっているときに図へ出す文 */
  private hoverText: string | null = null;
  /** 一覧の表で選んだ項目の操作 */
  private lastKey = '';
  booted = false;
  /** 次の描画で、動きを飛ばして今の位置に置く */
  private snap = true;
  private readonly modeCh: Choice<DsMode>;
  mode: DsMode;
  /** 比較の対象。どのページもデータ構造（str）を選べる */
  readonly byCh: Choice<B | 'str'>;
  private readonly pg: ParamGroup<'sp' | 'n' | 'vol'>;
  readonly clock: StepClock;
  private readonly bar: { sync(): void };
  private readonly ids: string[];

  constructor(private readonly h: DsPageHooks<C, S, H>) {
    const id = h.id;
    this.root = $(`#${id}`);
    this.cv = $<HTMLCanvasElement>(`#${id}-cv`);
    this.ids = h.defs.map((d) => d.id);
    const sc = String(stored('cur'));
    this.cur = this.ids.includes(sc) ? sc : h.cur;
    this.sel = this.loadSel(stored('sel'));
    this.shape =
      (h.shape &&
        storedOneOf(
          'shape',
          SHAPES.map((s) => s[0]),
        )) ||
      'rand';
    this.stage = h.stage;

    /* ---------- 選択肢 ---------- */
    this.modeCh = new Choice<DsMode>($(`#${id}-mode`), (m) => this.changeMode(m));
    this.mode = this.modeCh.value;
    this.byCh = new Choice<B | 'str'>($('#p-by'), () => {
      if (this.booted) this.startOver();
    });
    this.pg = new ParamGroup<'sp' | 'n' | 'vol'>(h.params, (v, k) => {
      this.rate = v.sp;
      this.audio.vol(v.vol);
      this.n = v.n;
      if (!this.booted) return;
      if (k === 'n') this.startOver();
    });

    /* ---------- 再生 ---------- */
    this.clock = new StepClock({
      frame: (dt) => this.advance(dt),
      draw: (now) => this.draw(now),
      onStart: () => this.audio.ready(),
      onChange: () => this.syncStatus(),
    });
    this.bar = bindStepTransport(this.clock, {
      total: () => this.maxStep(),
      pos: () => this.step,
      rate: () => this.rate,
      seek: (s, sound) => this.seekTo(s, sound),
    });

    $(`#${id}-reset`).addEventListener('click', () => this.startOver());
    $(`#${id}-reset2`).addEventListener('click', () => this.startOver());
    $(`#${id}-steps`).addEventListener('click', (e) => {
      const v = (e.target as Element).closest<HTMLElement>('button')?.dataset.s;
      if (v == null) return;
      this.clock.set(false);
      this.lastKey = '';
      h.toStage(v);
      this.clock.set(true);
    });
    $(`#${id}-rt`).addEventListener('click', (e) => {
      const tr = (e.target as Element).closest<HTMLElement>('tr[data-i]');
      if (tr && (e.target as Element).closest('.ds-hear')) this.setHear(Number(tr.dataset.i));
    });

    /* ---------- なぞる ---------- */
    const pointAt = (e: PointerEvent): void => {
      if (this.mode === 'cmp' || (h.canHover && !h.canHover())) return;
      const b = this.cv.getBoundingClientRect();
      this.showHover(h.hit(e.clientX - b.left, e.clientY - b.top));
    };
    this.cv.addEventListener('pointermove', pointAt);
    this.cv.addEventListener('pointerdown', pointAt);
    this.cv.addEventListener('pointerleave', () => this.showHover(null));

    /* ---------- データ構造・形・新しいデータ ---------- */
    $(`#${id}-str`).addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('[data-v]'),
        v = b?.dataset.v;
      if (!v || b?.disabled) return;
      if (this.strCmp()) {
        if (this.sel.includes(v)) {
          if (this.sel.length > 1) this.sel = this.sel.filter((x) => x !== v);
        } else this.sel = this.ids.filter((x) => this.sel.includes(x) || x === v);
        store('sel', this.sel);
      } else {
        this.cur = v;
        store('cur', this.cur);
      }
      this.lastKey = '';
      this.startOver();
    });
    if (h.shape)
      $(`#${id}-shape`).addEventListener('click', (e) => {
        const k = (e.target as Element).closest<HTMLElement>('[data-v]')?.dataset.v;
        if (!isShape(k)) return;
        this.shape = k;
        store('shape', k);
        this.startOver();
      });
    $(`#${id}-new`).addEventListener('click', () => {
      this.seed += 7;
      this.startOver();
    });

    /* ---------- 一覧の表 ---------- */
    $(`#${id}-mx`).addEventListener('click', (e) => {
      const t = e.target as Element,
        cell = t.closest<HTMLElement>('.ds-c'),
        row = t.closest<HTMLElement>('.ds-mr'),
        col = t.closest<HTMLElement>('.ds-mh');
      if (!cell && !row && !col && !h.stopOnMatrix) return;
      this.clock.set(false);
      if (cell) {
        this.cur = cell.dataset.a as string;
        this.lastKey = cell.dataset.k as string;
        store('cur', this.cur);
        h.pickOp(this.lastKey);
        h.runOp();
        if (widthQuery('--not-pc').matches) figTop();
        this.clock.set(true);
      } else if (row) {
        this.cur = row.dataset.a as string;
        store('cur', this.cur);
        this.lastKey = '';
        this.mode = 'one';
        this.modeCh.choose('one');
        this.startOver();
        figTop();
      } else if (col) {
        this.sel = [...this.ids];
        store('sel', this.sel);
        h.pickOp(col.dataset.k as string);
        this.byCh.choose('str');
        this.mode = 'cmp';
        this.modeCh.choose('cmp');
        this.hear = 0;
        h.runOp();
        figTop();
        this.clock.set(true);
      }
    });

    /* ---------- 音 ---------- */
    const snd = $(`#${id}-snd`);
    snd.addEventListener('click', () => {
      this.audio.on = !this.audio.on;
      snd.setAttribute('aria-pressed', String(this.audio.on));
    });
    storeToggle(snd);
    autoPause(this.audio, {
      pause: () => this.clock.set(false),
      hidden: () => this.clock.set(false),
    });

    /* ---------- 色と大きさ ---------- */
    h.readColors();
    onThemeChange(() => {
      h.readColors();
      this.clock.paint();
    });
    new ResizeObserver(() => {
      this.snap = true;
      this.clock.paint();
    }).observe(this.root);
  }

  /** 保存した値を戻したあと（マイクロタスク）に組み立てる。ページの選択肢を作り終えてから呼ぶ */
  boot(): void {
    queueMicrotask(() => {
      this.booted = true;
      this.mode = this.modeCh.value;
      const v = this.pg.values();
      this.rate = v.sp;
      this.n = v.n;
      this.audio.vol(v.vol);
      this.h.boot?.();
      this.startOver();
    });
  }

  private loadSel(v: unknown): string[] {
    const a = Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && this.ids.includes(x)) : [];
    return a.length ? this.ids.filter((id) => a.includes(id)) : [...this.h.sel];
  }
  private defOf(id: string): { id: string; name: string } {
    return this.h.defs.find((d) => d.id === id) ?? this.h.defs[0];
  }
  /** 比較の対象がデータ構造 */
  strCmp(): boolean {
    return this.mode === 'cmp' && this.byCh.value === 'str';
  }

  /* ---------- 記録 ---------- */
  buildCells(): void {
    this.cells = this.h.cells();
    if (this.hear >= this.cells.length) this.hear = 0;
  }
  maxStep(): number {
    return this.cells.reduce((m, c) => {
      const [a, b] = this.h.span(c);
      return Math.max(m, b - a);
    }, 0);
  }
  frameOf(c: C, s = this.step): FrameOf<C> {
    const [a, b] = this.h.span(c);
    return c.trace.frames[Math.min(b, a + s)];
  }
  /** 記録し直す。位置は at へ移る */
  rebuild(at = 0): void {
    this.buildCells();
    this.step = Math.min(at, this.maxStep());
    this.clock.acc = 0;
    this.snap = true;
    this.hover = null;
    this.hoverText = null;
    this.syncReset();
    this.syncAll();
    this.clock.paint();
  }
  /** 手での操作を捨て、今の設定で初めから。工程はそのまま */
  startOver(): void {
    this.clock.set(false);
    this.h.fresh();
    this.manual = false;
    this.rebuild(0);
    this.h.freshDone?.();
  }
  /** 工程に入る。手は初めへ戻す */
  enter(s: S): void {
    this.stage = s;
    this.step = 0;
    this.clock.acc = 0;
    this.snap = true;
    this.hover = null;
    this.hoverText = null;
  }

  /* ---------- 再生 ---------- */
  private tonesAt(s: number): number[] {
    const c = this.cells[this.hear];
    return c ? this.h.tones(c, s) : [];
  }
  private advance(dt: number): void {
    const k = this.clock.take(this.rate, dt);
    if (k <= 0) return;
    const end = this.maxStep(),
      to = Math.min(end, this.step + k),
      list: number[] = [],
      stride = Math.max(1, Math.floor((to - this.step) / TONE_MAX));
    for (let s = this.step + 1; s <= to; s += stride) list.push(...this.tonesAt(s));
    this.step = to;
    this.audio.play(list, this.h.vm(this.cells[this.hear]), dt, Math.min(0.22, Math.max(0.028, 1.8 / this.rate)));
    this.clock.dirty = true;
    if (this.step >= end) this.clock.set(false);
  }
  private seekTo(s: number, sound = false): void {
    const to = Math.max(0, Math.min(this.maxStep(), Math.round(s)));
    if (Math.abs(to - this.step) > 1) this.snap = true;
    this.step = to;
    if (sound) {
      this.audio.ready();
      this.audio.play(this.tonesAt(this.step), this.h.vm(this.cells[this.hear]), 0.02, 0.1);
    }
    this.syncStatus();
    this.clock.paint();
  }

  /* ---------- 描く ---------- */
  private draw(now: number): void {
    if (!this.cells.length) return;
    const cmp = this.mode === 'cmp',
      say = this.hoverText ?? (cmp ? '' : this.frameOf(this.cells[0]).say);
    this.clock.moving = this.h.draw(this.cv, this.cells, {
      cmp,
      hover: this.hover,
      say,
      now,
      rate: this.rate,
      snap: this.snap || RM.matches,
    });
    this.snap = false;
    $(`#${this.h.id}-say`).textContent = say;
    this.bar.sync();
    this.h.syncResults();
    this.syncStatus();
    this.h.syncStages();
    if (!cmp) this.h.syncOps();
  }
  private syncStatus(): void {
    if (!this.cells.length) return;
    const id = this.h.id,
      playing = this.clock.playing,
      end = this.step >= this.maxStep(),
      txt = playing ? '実行中' : end && this.step > 0 ? '完了' : this.step > 0 ? '一時停止中' : '',
      t = $(`#${id}-stT`);
    $(`#${id}-led`).className = `led${playing ? ' on' : end && this.step > 0 ? ' ds-ok' : txt ? ' half' : ''}`;
    if (t.textContent !== txt) t.textContent = txt;
    $(`#${id}-st`).hidden = !txt;
  }

  /* ---------- 見出しと選択の表示 ---------- */
  syncAll(): void {
    const id = this.h.id,
      mode = this.mode;
    this.root.dataset.mode = mode;
    const d = this.defOf(this.cur);
    $('#hd-fig').textContent = mode === 'cmp' ? '比較' : d.name;
    this.cv.setAttribute('aria-label', mode === 'cmp' ? this.cells.map((c) => c.name).join('・') : d.name);
    const strCmp = this.strCmp();
    $(`#${id}-an`).textContent = strCmp ? `${this.sel.length} / ${this.ids.length}` : '';
    for (const b of $$<HTMLButtonElement>(`#${id}-str [data-v]`)) {
      const v = b.dataset.v ?? '';
      if (this.h.lockStr) {
        b.setAttribute('aria-pressed', String(mode === 'cmp' ? strCmp && this.sel.includes(v) : v === this.cur));
        b.disabled = mode === 'cmp' && !strCmp;
      } else b.setAttribute('aria-pressed', String(strCmp ? this.sel.includes(v) : v === this.cur));
    }
    if (this.h.shape)
      for (const b of $$<HTMLButtonElement>(`#${id}-shape [data-v]`))
        b.setAttribute('aria-pressed', String(b.dataset.v === this.shape));
    $(`#${id}-byw`).hidden = mode !== 'cmp';
    for (const el of $$(`#${id} [data-for]`)) (el as HTMLElement).hidden = el.dataset.for !== d.id;
    this.h.syncMore?.();
    if (mode !== 'cmp') this.buildOps();
    if (mode === 'list') this.h.buildMatrix?.();
    if (mode === 'cmp') {
      this.buildRank();
      this.buildRace();
    }
    this.syncSel();
    this.h.syncStages();
  }
  private syncReset(): void {
    const id = this.h.id;
    $(`#${id}-reset`).hidden = !this.manual;
    $(`#${id}-reset2`).hidden = !(this.manual && this.mode === 'cmp');
  }
  private syncSel(): void {
    for (const b of $$('.ds-c.sel')) b.classList.remove('sel');
    document.querySelector(`.ds-c[data-a="${this.cur}"][data-k="${this.lastKey}"]`)?.classList.add('sel');
  }
  private buildOps(): void {
    const rows = this.h.opRows();
    if (this.h.fillOps) {
      this.h.fillOps(rows);
      return;
    }
    $(`#${this.h.id}-ops`).innerHTML = rows
      .map(
        ([k, label, how, big, count]) =>
          `<tr data-k="${k}"><td class="ds-ob"><button type="button">${label}</button></td><td class="ds-how">${how}</td><td class="ds-oo">${big}</td><td class="ds-on">${count}</td></tr>`,
      )
      .join('');
  }

  /* ---------- 比較の枠と表 ---------- */
  private buildRace(): void {
    const host = $(`#${this.h.id}-race`),
      m = this.cells.length;
    host.style.setProperty('--cols', String(m <= 1 ? 1 : m <= 4 ? 2 : 3));
    host.textContent = '';
    this.cells.forEach((c, i) => {
      const b = document.createElement('button'),
        head = document.createElement('div'),
        led = document.createElement('span'),
        name = document.createElement('span'),
        done = document.createElement('span'),
        em = document.createElement('em'),
        bar = document.createElement('i'),
        cvs = document.createElement('canvas');
      b.type = 'button';
      b.className = 'ds-cell';
      b.setAttribute('aria-pressed', String(i === this.hear));
      b.title = '音を聞く';
      head.className = 'ds-ch';
      led.className = `led${i === this.hear ? ' on' : ''}`;
      led.setAttribute('aria-hidden', 'true');
      name.className = 'ds-cn';
      name.textContent = c.name;
      em.textContent = '0 回';
      done.className = 'ds-dn';
      done.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5l2.8 2.8L10 3.5"/></svg>完了';
      head.append(led, name, done, em);
      bar.className = 'ds-cb';
      bar.append(document.createElement('b'));
      b.append(head, bar, cvs);
      b.addEventListener('click', () => this.setHear(i));
      c.cv = cvs;
      host.append(b);
    });
  }
  private buildRank(): void {
    const head = this.h.rankHead;
    $(`#${this.h.id}-rt`).innerHTML =
      `<thead><tr><th class="l"></th>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${this.cells
        .map(
          (c, i) =>
            `<tr data-i="${i}"><th class="l" scope="row"><button type="button" class="ds-hear" aria-pressed="${i === this.hear}"><span class="led${i === this.hear ? ' on' : ''}" aria-hidden="true"></span>${c.name}</button></th>${'<td></td>'.repeat(head.length)}</tr>`,
        )
        .join('')}</tbody>`;
  }
  private setHear(i: number): void {
    this.hear = i;
    this.audio.ready();
    $$(`#${this.h.id}-rt tr[data-i]`).forEach((tr, k) => {
      $('.ds-hear', tr).setAttribute('aria-pressed', String(k === i));
      $('.led', tr).classList.toggle('on', k === i);
    });
    $$('.ds-cell').forEach((c, k) => {
      c.setAttribute('aria-pressed', String(k === i));
      $('.led', c).classList.toggle('on', k === i);
    });
    this.clock.paint();
  }

  /* ---------- なぞる ---------- */
  private showHover(k: H | null): void {
    if (k === this.hover) return;
    this.hover = k;
    this.hoverText = k == null ? null : this.h.describe(k);
    this.clock.paint();
  }

  /* ---------- 表示の切り替え ---------- */
  private changeMode(m: DsMode): void {
    if (!this.booted) return;
    const c = this.cells[this.hear];
    if (this.strCmp() && c) this.cur = c.trace.def.id;
    this.mode = m;
    if (m === 'cmp' && !this.sel.includes(this.cur))
      this.sel = this.ids.filter((id) => this.sel.includes(id) || id === this.cur);
    this.hear = m === 'cmp' && this.byCh.value === 'str' ? Math.max(0, this.sel.indexOf(this.cur)) : 0;
    store('cur', this.cur);
    store('sel', this.sel);
    this.lastKey = '';
    this.startOver();
    if (m === 'list' && widthQuery('--not-pc').matches)
      $('.a-mat').scrollIntoView({ block: 'start', behavior: RM.matches ? 'auto' : 'smooth' });
  }
}
