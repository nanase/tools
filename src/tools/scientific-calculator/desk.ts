/** 式の編集の操作。部品のドラッグ・押す操作・キーボードを受け、選んでいる式の行（Line）を書き換える */

import { RM } from '@lib/ui/motion';
import { toast } from '@lib/ui/toast';
import type { Doc, Held, Piece, Site } from './edit';
import * as D from './edit';
import { copy, findRow, fn, type Item, isOp, isPost, type Row, row, setRow } from './rows';
import { exact, heldOf, lookup, type Tile, tile } from './tiles';
import { box, math, rowHtml, spot, trim } from './view';

interface Line {
  id: string;
  d: Doc;
  /** 式を描く要素 */
  el: HTMLElement;
  /** 計算できない所の部品か列の id */
  bad?: number;
}
interface Hooks {
  /** 式が変わった。値を計算し直して描く */
  change(): void;
  /** はめる前の見本。null なら見本をやめる */
  preview(line: Line, root: Row | null): void;
  /** Enter か = */
  enter(line: Line): void;
  /** 確定した式の続きに演算を打ったときに使う、前の答え */
  ans(): Item[];
  /** data-ref の部品 */
  ref(k: string): Piece | null;
  label(k: string): string | undefined;
  /** 取り消しで戻す、式の行のほかの状態 */
  save(): unknown;
  load(s: unknown): void;
  /** 貼り付けた文字を部品にする */
  paste(s: string): Item[] | null;
  /** 名前を打ったときの候補に足す部品 */
  words(w: string): Tile[];
  /** % のキー */
  percent(): void;
  /** 式を描いて位置を合わせた直後。動きを始める前に呼ぶ */
  drawn(): void;
}
const SLOP = 6,
  LIFT = 54,
  REACH = 60,
  PAST = 200;

interface Mark extends Site {
  line: Line;
  x: number;
  y: number;
  w: number;
  h: number;
  hole: boolean;
}

export class Desk {
  lines = new Map<string, Line>();
  on = '';
  /** 確定した直後。次に打つと新しい式になる */
  fresh = false;
  /** 打ちかけの名前 */
  word = '';
  private pickAt = 0;
  /** Tab で移ったか。押したボタンに残ったフォーカスでは、Enter を式に渡す */
  private tabbed = false;
  /** 入れたばかりの関数の、空いた欄。続けて打った「(」は、関数の括弧とみなす */
  private opened = 0;
  /** ÷ や ^ で開いた欄。次の演算を打つと外に出る */
  private quick = new Set<number>();
  /** 「exp(」のように、括弧を打って開いた指数の欄。「)」を打つまで中に留まる */
  private held = new Set<number>();
  /** 「log1」「log10」と打った直後の、log の欄。続けて「(」を打てば、10 は底として読む */
  private ten = 0;
  private past: { lines: [string, Doc][]; on: string; extra: unknown }[] = [];
  private future: typeof this.past = [];
  private layer = document.createElement('div');
  private pop = document.createElement('div');
  private caret = document.createElement('i');
  private selBox = document.createElement('i');

  constructor(
    private root: HTMLElement,
    private hooks: Hooks,
  ) {
    this.layer.className = 'sci-layer';
    this.layer.setAttribute('aria-hidden', 'true');
    this.pop.className = 'sci-pop';
    this.pop.hidden = true;
    this.caret.className = 'sci-caret';
    this.selBox.className = 'sci-sel';
    root.append(this.layer, this.pop);
    this.bindDrag();
    this.bindKeys();
    this.pop.addEventListener('pointerdown', (e) => e.preventDefault());
    this.pop.addEventListener('click', (e) => {
      const k = (e.target as Element).closest<HTMLElement>('[data-w]')?.dataset.w;
      if (k) this.pick(Number(k));
    });
    let w = innerWidth;
    addEventListener('resize', () => {
      if (innerWidth === w) return;
      w = innerWidth;
      this.draw();
    });
    addEventListener('scroll', () => this.place(), { passive: true });
    void document.fonts?.ready.then(() => this.draw());
  }

  get line(): Line {
    const l = this.lines.get(this.on) ?? this.lines.values().next().value;
    if (!l) throw new Error('式の行がない');
    return l;
  }
  add(id: string, el: HTMLElement, items: readonly Item[] = []): Line {
    const l: Line = { id, el, d: D.doc(items) };
    this.lines.set(id, l);
    if (!this.on) this.on = id;
    return l;
  }
  select(id: string, end = true): void {
    if (this.on !== id) this.accept();
    this.on = id;
    this.quick.clear();
    this.fresh = false;
    if (end)
      this.line.d = { ...this.line.d, pos: { row: this.line.d.root.id, at: this.line.d.root.i.length }, sel: null };
  }

  /* ---------- 取り消し ---------- */
  keep(): void {
    this.past.push(this.snap());
    if (this.past.length > PAST) this.past.shift();
    this.future = [];
  }
  private snap() {
    return {
      lines: [...this.lines.values()].map((l): [string, Doc] => [l.id, l.d]),
      on: this.on,
      extra: this.hooks.save(),
    };
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  private back(from: typeof this.past, to: typeof this.past): void {
    const s = from.pop();
    if (!s) return;
    to.push(this.snap());
    this.word = '';
    this.quick.clear();
    this.fresh = false;
    this.hooks.load(s.extra);
    for (const [id, d] of s.lines) {
      const l = this.lines.get(id);
      if (l) l.d = d;
    }
    this.on = this.lines.has(s.on) ? s.on : this.line.id;
    this.changed();
  }
  undo(): void {
    this.back(this.past, this.future);
  }
  redo(): void {
    this.back(this.future, this.past);
  }

  /* ---------- 書き換える ---------- */
  changed(): void {
    this.hooks.change();
    this.draw(true);
  }
  /** 式を d にする。中身が変わらなければカーソルだけを動かす */
  set(d: Doc): void {
    const l = this.line;
    if (d.root === l.d.root) {
      l.d = d;
      this.draw();
      return;
    }
    this.keep();
    l.d = d;
    this.fresh = false;
    this.changed();
  }
  /** 確定した直後なら、続きを打つための式に替える */
  private begin(more: boolean): void {
    if (!this.fresh) return;
    this.keep();
    this.fresh = false;
    this.quick.clear();
    this.line.d = D.doc(more ? this.hooks.ans() : []);
  }
  private out(): void {
    for (;;) {
      const d = this.line.d,
        r = findRow(d.root, d.pos.row),
        n = d.pos.at;
      if (!r || d.sel || !this.quick.has(r.id) || n !== r.i.length || !n || isOp(r.i[n - 1])) return;
      this.quick.delete(r.id);
      this.line.d = D.leave(d);
    }
  }
  /** 部品を押すか打つ。type なら、^ の欄から次の演算で外に出る */
  tap(t: Tile): void {
    const isO = t.c === 'op',
      post = t.c === 'post';
    this.accept();
    this.begin(isO || post || t.k === 'div');
    if (isO || t.k === 'div') this.out();
    if (t.k === 'div') {
      const d = D.divide(this.line.d);
      this.set(d);
      this.quick.add(d.pos.row);
      return;
    }
    const near = t.k === 'npr' || t.k === 'ncr' || t.k === 'mod' || t.k === 'frac' ? D.around(this.line.d, t) : null,
      d = near ?? D.insert(this.line.d, t);
    this.set(d);
    /* 指数と、P・C などの 2 つ目の欄は、次の演算で外に出る */
    if (near || t.k === 'pow' || t.k === 'x10' || t.k === 'ex' || t.k === 'tenx') this.quick.add(d.pos.row);
    this.opened = t.w && t.wrap !== undefined ? d.pos.row : 0;
  }
  put(p: Piece): void {
    this.accept();
    this.begin(false);
    this.set(D.insert(this.line.d, p));
  }
  /** 式を p だけに替える */
  private restart(p: Piece): void {
    if (this.on !== 'main') this.select('main');
    this.word = '';
    this.fresh = false;
    this.set(D.doc(p.make()));
  }
  label(k: string): string | undefined {
    return this.hooks.label(k);
  }
  /** 今の行の式の全体に、後ろから計算を続ける。足し算と引き算の式は括弧で包む */
  tail(x: readonly Item[]): void {
    this.accept();
    this.begin(true);
    const i = this.line.d.root.i;
    if (!i.length) return;
    this.set(D.doc([...(i.some((q) => q.t === 'op' && q.c !== '*') ? [fn('par', row(i))] : i), ...x]));
  }
  act(k: string): void {
    switch (k) {
      case 'back':
        if (this.word) {
          this.word = this.word.slice(0, -1);
          this.draw();
          return;
        }
        this.fresh = false;
        this.set(D.backspace(this.line.d));
        return;
      case 'del':
        this.fresh = false;
        this.set(D.del(this.line.d));
        return;
      case 'clear':
        this.word = '';
        this.fresh = false;
        this.quick.clear();
        if (this.line.d.root.i.length) this.set(D.doc());
        else this.draw();
        return;
      case 'left':
      case 'right':
        this.accept();
        this.fresh = false;
        this.quick.clear();
        this.set(D.move(this.line.d, k === 'left' ? -1 : 1));
        return;
      case 'close':
        this.accept();
        this.set(D.close(this.line.d, this.held));
        return;
      case 'undo':
        this.undo();
        return;
      case 'redo':
        this.redo();
        return;
      case 'enter':
        this.accept();
        this.out();
        this.quick.clear();
        this.draw();
        this.hooks.enter(this.line);
    }
  }

  /* ---------- 名前を打つ ---------- */
  private cands(): Tile[] {
    return [...(this.hooks.words(this.word) ?? []), ...lookup(this.word)].slice(0, 6);
  }
  private pick(n: number): void {
    const t = this.cands()[n];
    this.word = '';
    if (t) this.tap(t);
    else this.draw();
  }
  /** 打ちかけの名前を部品にする */
  private accept(): void {
    if (!this.word) return;
    const w = this.word,
      t = this.hooks.words(w).find((q) => q.w?.includes(w)) ?? exact(w);
    this.word = '';
    if (t) {
      this.tap(t);
      return;
    }
    /* 当てはまる名前がなければ、1 文字ずつの文字として入れる */
    for (const c of w) {
      const q = this.hooks.words(c).find((z) => z.w?.includes(c)) ?? exact(c);
      if (q) this.tap(q);
      else toast(`「${w}」という関数や変数はありません。`);
    }
  }
  private letter(c: string): void {
    const w = this.word + c;
    this.word = w;
    this.pickAt = 0;
    let q = this.cands();
    if (!q.length) {
      /* 「2pisin」のように続けて打った名前は、読めるところで区切る */
      this.word = w.slice(0, -1);
      this.accept();
      this.word = c;
      q = this.cands();
      if (!q.length) {
        this.word = '';
        if (c === 'x') this.tap(tile('*'));
        else toast(`「${c}」で始まる関数はありません。`);
      }
    }
    if (q.length === 1 && q[0].w?.includes(this.word)) this.pick(0);
    else this.draw();
  }

  private bindKeys(): void {
    addEventListener(
      'keydown',
      (e) => {
        const t = e.target as Element;
        if (t.closest('input,textarea,select,[contenteditable],dialog,[role="dialog"],[role="menu"]')) return;
        /* 表示設定の値では、キーを値の操作に使う */
        if (t.closest('[role="slider"]:not([data-own])')) return;
        /* 図の上では、矢印のキーを図の操作に使う */
        if (t.closest('[data-own]') && /^(Arrow|Home|End)/.test(e.key)) return;
        const cmd = e.ctrlKey || e.metaKey;
        if (cmd && !e.altKey && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) this.redo();
          else this.undo();
          return;
        }
        if (cmd && e.key.toLowerCase() === 'y') {
          e.preventDefault();
          this.redo();
          return;
        }
        if (cmd || e.altKey || e.isComposing) return;
        /* ボタンにいるときの Enter と空白は、そのボタンを押す */
        const btn = this.tabbed && !!t.closest('button,a,summary');
        if (e.key === 'Tab') this.tabbed = true;
        if ((e.key === 'Enter' || e.key === ' ') && btn) return;
        if (this.key(e.key, e.shiftKey)) {
          /* 「/」でメニューを開くサイトの操作より先に受け取る */
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
    addEventListener('paste', (e) => {
      if ((e.target as Element).closest?.('input,textarea')) return;
      const s = e.clipboardData?.getData('text') ?? '';
      if (s && this.paste(s)) e.preventDefault();
    });
  }
  paste(s: string): boolean {
    const i = this.hooks.paste(s.trim());
    if (!i) return false;
    this.put({ make: () => copy(i) });
    return true;
  }
  /** 「log10(100)」と「log10 100」の 10 を、底として読み直す */
  private base10(k: string): void {
    const id = this.ten,
      d = this.line.d,
      s = findRow(d.root, id)
        ?.i.map((x) => (x.t === 'd' ? x.c : '?'))
        .join('');
    this.ten = 0;
    if (!id || (s !== '1' && s !== '10')) return;
    const out = d.pos.row !== id;
    if ((s === '1' && k === '0') || (s === '10' && k === ' ' && !out)) this.ten = id;
    else if (s === '10' && (k === '(' || (out && /^[\d.]$/.test(k)))) {
      this.set({ root: setRow(d.root, id, []), pos: { row: id, at: 0 }, sel: null });
      this.opened = id;
    }
  }
  /** 1 つのキー。受け取ったら true */
  key(k: string, shift = false): boolean {
    this.base10(k);
    const d = this.line.d,
      r = findRow(d.root, d.pos.row) ?? d.root,
      prev = r.i[d.pos.at - 1];
    /* 「1.5e3」は 1.5×10³ と読む */
    if (this.word === 'e' && prev?.t === 'd' && /^[\d+-]$/.test(k)) {
      this.word = '';
      this.tap(tile('x10'));
      if (k !== '+') this.tap(tile(k));
      return true;
    }
    if (k === '1' && this.word === 'log') {
      this.tap(tile(k));
      this.ten = this.line.d.pos.row;
    } else if (/^\d$/.test(k) && this.word && lookup(this.word + k).length) this.letter(k);
    else if (/^[\d.]$/.test(k)) this.tap(tile(k));
    else if (k === '-' && !this.word && D.negate(d)) this.set(D.negate(d) as Doc);
    else if (k === '*' && !this.word && prev?.t === 'op' && prev.c === '*') {
      /* 「**」は累乗 */
      this.act('back');
      this.tap(tile('pow'));
    } else if ((k === 'C' || k === 'P') && !this.word && prev?.t === 'd') this.tap(tile(k === 'C' ? 'ncr' : 'npr'));
    else if (k === '+' || k === '-' || k === '*') this.tap(tile(k));
    else if (k === '×') this.tap(tile('*'));
    else if (k === '/' || k === '÷') this.tap(tile('div'));
    else if (k === '^') {
      this.accept();
      if (this.opened && this.opened === this.line.d.pos.row && !findRow(this.line.d.root, this.opened)?.i.length)
        toast('関数の累乗は sin(30)^2 のように入力してください。');
      else this.tap(tile('pow'));
    } else if (k === '!') this.tap(tile('fact'));
    else if (k === '(') {
      this.accept();
      const p = this.line.d;
      if (this.opened === p.pos.row && !findRow(p.root, p.pos.row)?.i.length) {
        this.opened = 0;
        this.quick.delete(p.pos.row);
        this.held.add(p.pos.row);
        this.draw();
      } else this.tap(tile('par'));
    } else if (k === ')') this.act('close');
    else if (k === ',') {
      this.accept();
      const e = this.line.d,
        o = D.paren(e.root, e.pos.row, this.held);
      if (o?.x.f === 'log') toast('底を指定する対数は logb(2,8) のように入力してください。');
      else if (o && o.x.a.length === 2 && o.k === 0) this.set(D.close(e, this.held));
      /* 1,000 の区切りは読み飛ばす */
    } else if (k === '|') {
      this.accept();
      const e = this.line.d,
        o = D.paren(e.root, e.pos.row, this.held),
        q = findRow(e.root, e.pos.row)?.i ?? [];
      if (o?.x.f === 'abs' && q.length && !isOp(q[q.length - 1])) this.act('close');
      else this.tap(tile('abs'));
    } else if (k === '%') this.hooks.percent();
    else if (/^[&$#@;:<>{}[\]~\\"'_]$/.test(k)) toast(`「${k}」は使えません。`);
    else if (k === '=' || k === 'Enter') {
      if (this.word && k === 'Enter' && this.cands().length) this.pick(this.pickAt);
      else this.act('enter');
    } else if (k === 'Tab' && this.word && this.cands().length) this.pick(this.pickAt);
    else if (k === 'Backspace') this.act('back');
    else if (k === 'Delete') this.act('del');
    else if (k === 'Escape') {
      if (this.word) {
        this.word = '';
        this.draw();
      } else this.act('clear');
    } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const dir = k === 'ArrowLeft' ? -1 : 1;
      if (shift) {
        this.accept();
        this.fresh = false;
        this.set(D.extend(this.line.d, dir));
      } else this.act(dir < 0 ? 'left' : 'right');
    } else if (k === 'ArrowUp' || k === 'ArrowDown') {
      const dir = k === 'ArrowUp' ? -1 : 1;
      if (this.word) {
        const n = this.cands().length;
        this.pickAt = (this.pickAt + dir + n) % n;
        this.draw();
        return true;
      }
      const v = D.vertical(d, dir);
      if (v !== d) {
        this.quick.clear();
        this.set(v);
      } else return false;
    } else if (k === 'Home' || k === 'End') {
      this.accept();
      this.quick.clear();
      this.set({
        ...this.line.d,
        pos: { row: d.root.id, at: k === 'Home' ? 0 : this.line.d.root.i.length },
        sel: null,
      });
    } else if (k === 'E') this.tap(tile('x10'));
    else if (k === ' ') {
      if (!this.word) {
        /* 空白で、開いた欄から外に出る */
        if (!r.i.length || isOp(prev)) return true;
        this.quick.clear();
        this.set(D.leave(d));
      } else this.accept();
    } else if (k === 'π' || k === '√') this.tap(tile(k === 'π' ? 'k:pi' : 'sqrt'));
    else if (/^[a-zA-Z]$/.test(k)) this.letter(k);
    else return false;
    return true;
  }

  /* ---------- 描く ---------- */
  draw(move = false): void {
    const old = move ? this.rects(this.line.el) : null;
    for (const l of this.lines.values()) {
      const me = l.id === this.on;
      l.el.innerHTML = rowHtml(l.d.root, { live: true, label: this.hooks.label });
      if (l.bad)
        (l.el.querySelector(`[data-i="${l.bad}"]`) ?? l.el.querySelector(`[data-r="${l.bad}"]`))?.classList.add(
          'sci-bad',
        );
      if (l.el.offsetParent === null) continue;
      trim(l.el);
      this.shrink(l.el);
      if (me) l.el.append(this.selBox, this.caret);
    }
    this.place();
    this.hooks.drawn();
    if (old && !this.still) this.glide(old);
  }
  /** 動かさずに書き換えるか。図のドラッグで数を変えている間に立てる */
  still = false;
  private rects(el: HTMLElement): Map<string, DOMRect> {
    return new Map(
      [...el.querySelectorAll<HTMLElement>('[data-i]')].map((x) => [x.dataset.i as string, x.getBoundingClientRect()]),
    );
  }
  /** 前からある部品を元の位置から滑らせ、入れた部品をふくらませる */
  private glide(old: Map<string, DOMRect>): void {
    if (RM.matches) return;
    const now = this.rects(this.line.el),
      by = new Map<string, [number, number]>();
    if (now.size > 150) return;
    for (const x of this.line.el.querySelectorAll<HTMLElement>('[data-i]')) {
      const k = x.dataset.i as string,
        a = old.get(k),
        b = now.get(k) as DOMRect,
        up = x.parentElement?.closest<HTMLElement>('[data-i]')?.dataset.i,
        [px, py] = (up && by.get(up)) || [0, 0];
      if (!a) {
        /* 新しい部品の中は、外側と一緒に動かす */
        if (!up || old.has(up))
          x.animate(
            [
              { transform: 'scale(.55)', opacity: 0.2 },
              { transform: 'scale(1.07)', opacity: 1, offset: 0.6 },
              { transform: 'none' },
            ],
            { duration: 170, easing: 'ease-out' },
          );
        by.set(k, [px, py]);
        continue;
      }
      const dx = a.x + a.width / 2 - b.x - b.width / 2,
        dy = a.y + a.height / 2 - b.y - b.height / 2;
      by.set(k, [dx, dy]);
      if (Math.hypot(dx - px, dy - py) > 1)
        x.animate([{ transform: `translate(${dx - px}px,${dy - py}px)` }, { transform: 'none' }], {
          duration: 150,
          easing: 'cubic-bezier(.2,.8,.3,1)',
        });
    }
  }
  /** 入りきらない式は字を縮め、それでも入らなければ折り返す */
  private shrink(el: HTMLElement): void {
    const m = el.firstElementChild as HTMLElement | null;
    if (!m) return;
    el.classList.remove('sci-wrap');
    el.style.fontSize = '';
    el.style.height = '';
    const cs = getComputedStyle(el),
      w = el.clientWidth - Number.parseFloat(cs.paddingLeft) - Number.parseFloat(cs.paddingRight),
      h = el.clientHeight - 8,
      grow = el.dataset.tall === undefined,
      fs = Number.parseFloat(cs.fontSize),
      lo = Math.max(17, fs * 0.55),
      /* 高い式は、少し縮めてから欄を伸ばす */
      sw = Math.min(1, w / m.offsetWidth),
      sh = grow ? Math.min(1, Math.max(h / m.offsetHeight, 0.74)) : 1,
      s = Math.min(sw, sh);
    if (s < 1) el.style.fontSize = `${Math.max(lo, fs * s * 0.985)}px`;
    if (m.offsetWidth > w) el.classList.add('sci-wrap');
    if (grow && m.offsetHeight > h) {
      const max = h * 2.2;
      if (m.offsetHeight > max)
        el.style.fontSize = `${Math.max(lo, Number.parseFloat(getComputedStyle(el).fontSize) * (max / m.offsetHeight))}px`;
      el.style.height = `${Math.min(m.offsetHeight, max) + 14}px`;
    }
  }
  /** カーソル・選んだ範囲・名前の候補の位置を合わせる */
  private place(): void {
    const l = this.line,
      { d, el } = l;
    if (el.offsetParent === null) return;
    const r = findRow(d.root, d.pos.row),
      o = el.getBoundingClientRect(),
      s = r && spot(el, r, d.pos.at),
      sx = el.scrollLeft - el.clientLeft,
      sy = el.scrollTop - el.clientTop;
    this.caret.hidden = !s || !!d.sel || this.fresh;
    if (s) {
      this.caret.style.cssText = `left:${s.x - o.x + sx}px;top:${s.y - o.y + sy}px;height:${s.h}px`;
      if (s.y - s.h / 2 < o.y || s.y + s.h / 2 > o.bottom) {
        const by = s.y - (o.y + o.height / 2);
        if (el.scrollHeight > el.clientHeight + 2 && Math.abs(by) > 4) el.scrollTop += by;
      }
    }
    const q = d.sel && findRow(d.root, d.sel.row),
      b = d.sel && q ? box(el, q, d.sel.a, d.sel.b) : null;
    this.selBox.hidden = !b;
    if (b)
      this.selBox.style.cssText = `left:${b.x - o.x + sx - 2}px;top:${b.y - o.y + sy - 2}px;width:${b.width + 4}px;height:${b.height + 4}px`;
    this.pop.hidden = !this.word || !s;
    if (this.word && s) {
      const c = this.cands();
      this.pop.innerHTML = `<b>${this.word}</b>${c.map((t, n) => `<button type="button" tabindex="-1" data-w="${n}" aria-pressed="${n === this.pickAt}"><span class="sci-pf">${t.h}</span>${t.nm}</button>`).join('')}`;
      const w = Math.min(innerWidth - 8 - this.pop.offsetWidth, Math.max(8, s.x - 14));
      this.pop.style.transform = `translate(${Math.max(8, w)}px,${s.y + s.h / 2 + 8}px)`;
    }
  }

  /* ---------- ドラッグ ---------- */
  private marks(h: Held): Mark[] {
    const out: Mark[] = [];
    for (const line of this.lines.values()) {
      /* 式の中の部品は、同じ行の中だけで動かす */
      if ((h.from && line.id !== this.on) || h.ban === line.id) continue;
      for (const s of D.sites(line.d.root, h)) {
        const r = findRow(line.d.root, s.row);
        if (!r) continue;
        if (s.k === 'gap') {
          const p = spot(line.el, r, s.a);
          if (p)
            out.push({
              ...s,
              line,
              x: p.x,
              y: p.y,
              w: p.box ? p.box.width : 5,
              h: p.box ? p.box.height : p.h,
              hole: !!p.box,
            });
          continue;
        }
        const b = box(line.el, r, s.k === 'on' ? s.a : Math.max(0, s.a - 1), s.k === 'on' ? s.b : s.a);
        if (!b) continue;
        if (s.k === 'on')
          out.push({ ...s, line, x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height, hole: false });
        else out.push({ ...s, line, x: b.right + 7, y: b.y + 1, w: 17, h: 17, hole: false });
      }
    }
    return out;
  }
  private bindDrag(): void {
    interface Drag {
      id: number;
      x: number;
      y: number;
      touch: boolean;
      make: () => { h: Held; face: string };
      h: Held | null;
      ghost: HTMLElement | null;
      hot: Mark | null;
      out: boolean;
    }
    let g: Drag | null = null;
    const start = (e: PointerEvent, make: Drag['make']): void => {
      if (e.button || g) return;
      g = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        touch: e.pointerType === 'touch',
        make,
        h: null,
        ghost: null,
        hot: null,
        out: false,
      };
    };
    const lineAt = (t: Element): Line | undefined => [...this.lines.values()].find((l) => l.el.contains(t));
    addEventListener('pointerdown', () => (this.tabbed = false), true);
    /* 指で押したときも、値の欄からフォーカスを移さない */
    this.root.addEventListener('mousedown', (e) => {
      if ((e.target as Element).closest('[data-t],[data-ref],[data-act]')) e.preventDefault();
    });
    this.root.addEventListener('pointerdown', (e) => {
      const t = e.target as Element,
        b = t.closest<HTMLElement>('[data-t],[data-ref],[data-act]');
      if (b) {
        /* 押してもフォーカスを移さず、続けてキーボードで打てるようにする */
        e.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        const k = b.dataset.t,
          f = b.dataset.ref;
        if (k) start(e, () => ({ h: heldOf(tile(k)), face: tile(k).h }));
        else if (f) {
          const p = this.hooks.ref(f);
          if (p) start(e, () => ({ h: { p, c: 'val', ban: f }, face: b.dataset.face ?? b.innerHTML }));
        }
        return;
      }
      const l = lineAt(t);
      if (!l) return;
      const id = Number(t.closest<HTMLElement>('[data-i]')?.dataset.i ?? 0);
      if (!id) return;
      start(e, () => {
        if (this.on !== l.id) this.select(l.id);
        this.accept();
        const s = l.d.sel,
          q = D.grab(l.d.root, id),
          from = s && q && s.row === q.row && q.a >= s.a && q.b <= s.b ? s : q;
        if (!from) throw new Error('部品がない');
        const r = findRow(l.d.root, from.row) as Row,
          x = r.i.slice(from.a, from.b),
          c = x.length === 1 && isOp(x[0]) ? 'op' : isPost(x[0]) ? 'post' : 'val';
        return { h: { p: { make: () => [...x] }, c, from }, face: math({ id: 0, i: x }, this.hooks.label) };
      });
    });
    const lift = (d: Drag): void => {
      this.accept();
      const { h, face } = d.make();
      d.h = h;
      d.ghost = document.createElement('div');
      d.ghost.className = 'sci-ghost';
      d.ghost.innerHTML = face;
      this.root.append(d.ghost);
      this.root.classList.add('sci-dragging');
      if (h.from) {
        const r = findRow(this.line.d.root, h.from.row);
        for (const x of r?.i.slice(h.from.a, h.from.b) ?? [])
          this.line.el.querySelector(`[data-i="${x.id}"]`)?.classList.add('sci-lift');
      }
    };
    const aim = (d: Drag, x: number, y: number): void => {
      if (!d.h) return;
      const m = this.marks(d.h);
      let best: Mark | null = null,
        d0 = REACH;
      for (const s of m) {
        const w = s.line.el.getBoundingClientRect();
        if (y < w.top - 26 || y > w.bottom + 26 || x < w.left - 16 || x > w.right + 16) continue;
        let dx = Math.abs(x - s.x),
          dy = Math.abs(y - s.y);
        if (s.hole) {
          dx = Math.max(0, dx - s.w / 2);
          dy = Math.max(0, dy - s.h / 2);
        } else if (s.k === 'on') {
          dx = Math.max(0, dx - s.w * 0.28);
          dy = Math.max(0, dy - s.h * 0.3);
        } else if (s.k === 'gap') {
          dx += 3;
          dy = Math.max(0, dy - s.h * 0.4);
        } else dy += 2;
        const q = Math.hypot(dx, dy);
        if (q < d0) {
          d0 = q;
          best = s;
        }
      }
      /* 式の余白に落としたら、いちばん近いすき間か末尾に入れる。式の中の部品は、余白で放すと消す */
      if (!best && !d.h.from) {
        const l = [...this.lines.values()].find((q) => {
          /* 見本の答えで式の幅が変わっても揺れないよう、行の全体で見る */
          const w = (q.el.parentElement ?? q.el).getBoundingClientRect();
          return x > w.left && x < w.right && y > w.top && y < w.bottom;
        });
        for (const s of m)
          if (
            s.line === l &&
            s.k === 'gap' &&
            s.row === l.d.root.id &&
            (!best || Math.abs(x - s.x) < Math.abs(x - best.x))
          )
            best = s;
      }
      const o = this.line.el.getBoundingClientRect();
      d.out = !!d.h.from && !best && (y < o.top - 26 || y > o.bottom + 26 || x < o.left - 16 || x > o.right + 16);
      const id = (s: Mark | null): string => (s ? `${s.k}${s.row}:${s.a}` : '');
      if (id(best) !== id(d.hot)) {
        this.hooks.preview(best?.line ?? this.line, best ? D.drop(best.line.d, d.h, best).root : null);
      }
      d.hot = best;
      this.layer.innerHTML = m
        .map((s) => {
          const hot = id(s) === id(best),
            p = s.k === 'on' || s.hole ? 5 : 0;
          return `<i class="sci-m-${s.hole ? 'hole' : s.k}${hot ? ' sci-hot' : ''}" style="left:${s.x - (s.w + p) / 2}px;top:${s.y - (s.h + p) / 2}px;width:${s.w + p}px;height:${s.h + p}px"></i>`;
        })
        .join('');
    };
    const finish = (cancel: boolean): void => {
      if (!g) return;
      const d = g;
      g = null;
      if (!d.ghost || !d.h) return;
      d.ghost.remove();
      this.layer.textContent = '';
      this.root.classList.remove('sci-dragging');
      this.hooks.preview(this.line, null);
      this.quick.clear();
      if (!cancel && d.hot) {
        const l = d.hot.line;
        this.on = l.id;
        this.fresh = false;
        this.set(D.drop(l.d, d.h, d.hot));
      } else if (!cancel && d.out && d.h.from) {
        this.fresh = false;
        this.set(D.removeRange(this.line.d, d.h.from));
      } else this.draw();
      const stop = (e: Event): void => {
        e.stopPropagation();
        e.preventDefault();
      };
      addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', stop, { capture: true }), 0);
    };
    addEventListener('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return;
      if (!e.buttons) {
        finish(true);
        return;
      }
      if (!g.ghost && Math.hypot(e.clientX - g.x, e.clientY - g.y) < SLOP) return;
      if (!g.ghost) lift(g);
      const x = e.clientX,
        y = e.clientY - (g.touch ? LIFT : 0);
      aim(g, x, y);
      if (g.ghost) {
        g.ghost.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
        g.ghost.classList.toggle('sci-ok', !!g.hot);
        g.ghost.classList.toggle('sci-del', g.out);
      }
    });
    addEventListener('pointerup', (e) => {
      if (e.pointerId === g?.id) finish(false);
    });
    addEventListener('pointercancel', (e) => {
      if (e.pointerId === g?.id) finish(true);
    });
    addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && g?.ghost) {
          e.stopImmediatePropagation();
          finish(true);
        }
      },
      true,
    );

    /* ---------- 押す ---------- */
    let rep = 0;
    const stopRep = (): void => {
      clearTimeout(rep);
      rep = 0;
    };
    this.root.addEventListener('pointerdown', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-act="back"],[data-act="left"],[data-act="right"]');
      if (!b || e.button) return;
      const k = b.dataset.act as string,
        go = (): void => {
          this.act(k);
          rep = window.setTimeout(go, 70);
        };
      rep = window.setTimeout(go, 420);
    });
    for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, stopRep);
    this.root.addEventListener('click', (e) => {
      const t = e.target as Element,
        b = t.closest<HTMLElement>('[data-t],[data-ref],[data-act]');
      if (b) {
        if (b.dataset.t) this.tap(tile(b.dataset.t));
        else if (b.dataset.ref) {
          const p = this.hooks.ref(b.dataset.ref);
          /* 答えから作った値は、式に足さずに新しい式にする */
          if (p && b.dataset.new !== undefined) this.restart(p);
          else if (p) this.put(p);
        } else if (b.dataset.act) this.act(b.dataset.act);
        return;
      }
      const l = lineAt(t);
      if (!l) return;
      this.point(l, e.clientX, e.clientY, e.detail);
    });
  }
  /** 式の中のクリックした位置にカーソルを置く。2 回続けて押すと、その項を選ぶ */
  private point(l: Line, x: number, y: number, n: number): void {
    if (this.on !== l.id) this.select(l.id, false);
    this.accept();
    this.fresh = false;
    this.quick.clear();
    if (n === 2) {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-i]'),
        s = el && D.term(l.d.root, Number(el.dataset.i));
      if (s) {
        this.set({ ...l.d, pos: { row: s.row, at: s.b }, sel: s });
        return;
      }
    }
    if (n >= 3) {
      const r = l.d.root;
      this.set({
        ...l.d,
        pos: { row: r.id, at: r.i.length },
        sel: r.i.length ? { row: r.id, a: 0, b: r.i.length } : null,
      });
      return;
    }
    /* クリックした位置を含む、いちばん内側の列を選ぶ */
    let best: { row: number; at: number } | null = null,
      d0 = Infinity,
      depth = -1;
    const walk = (r: Row, k: number): void => {
      const c = l.el.querySelector(`[data-r="${r.id}"]`)?.getBoundingClientRect();
      if (!c) return;
      const inside = !k || (x > c.x - 4 && x < c.right + 4 && y > c.y - 3 && y < c.bottom + 3);
      if (inside && k >= depth) {
        if (k > depth) d0 = Infinity;
        depth = k;
        for (let a = 0; a <= r.i.length; a++) {
          const s = spot(l.el, r, a);
          if (!s) continue;
          const q = Math.abs(s.x - x) + Math.abs(s.y - y) * 2;
          if (q < d0) {
            d0 = q;
            best = { row: r.id, at: a };
          }
        }
      }
      if (inside) for (const i of r.i) if (i.t === 'fn') for (const a of i.a) walk(a, k + 1);
    };
    walk(l.d.root, 0);
    this.set({ ...l.d, pos: best ?? l.d.pos, sel: null });
  }
}
