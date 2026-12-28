/**
 * 図の要素の解説（components/FigureNotes.astro）。
 * 要素の名前と文（Note）と、図の中の位置（Spot）を渡すと、名前のボタン・押した要素の縁取り・文・前後の送りを表示する。
 * 渡すデータだけで動き、図の種類や内容には依存しない。
 *
 * ページの側は描画のたびに次の順に呼ぶ。
 * 1. set（解説の一覧。同じ配列なら何もしない）
 * 2. step（開き具合を進める）と area（文を避けた、図に使える範囲）
 * 3. place（要素の位置）と paint（名前の線と縁取りを canvas に重ねる）
 * 図を押したときは at で要素を調べて show を呼ぶ。
 */

import { perfNow } from '../num/clock';
import { RM } from './motion';
import { Toggle } from './toggle';

export type Pt = readonly [number, number];
export interface Note {
  id: string;
  name: string;
  /** 1〜3 文 */
  text: string;
}
export interface Spot {
  /** Note の id。同じ id を複数渡すと、名前は初めの 1 つに付き、縁取りと押せる範囲はすべてに付く */
  id: string;
  /** 名前を置く位置（中心）。省くと名前を表示せず、押せる範囲だけになる */
  at?: Pt;
  /** 名前から線を引く先 */
  to?: Pt;
  /** 解説を消している間の目印の位置。省くと to、to もなければ at */
  dot?: Pt;
  /** 押せる形。先に並べたものほど手前にあるとみなす */
  shape?: readonly Pt[];
  /** 解説を消している間も、目印ではなく名前を表示する */
  always?: boolean;
  /** 選んでも縁取らない（ほかの要素と重なる広い範囲など） */
  plain?: boolean;
}
/** 図の中の、文に隠れない範囲 */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 選んだ要素の色。figure-notes.css の --fnote-on と同じ */
const ON = '#ffe08a';
/** 文を図の左に置く幅。これより狭い図では下に置く。figure-notes.css の @container と同じ */
const WIDE = 860;
/** 左に置いた文の幅と、図との間隔 */
const SIDE = 356;

/** 多角形の中にあるか（凹んだ形も渡される） */
export function within([x, y]: Pt, shape: readonly Pt[]): boolean {
  let on = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[i];
    const [bx, by] = shape[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) on = !on;
  }
  return on;
}

export class FigureNotes {
  private notes: readonly Note[] = [];
  private spots: readonly Spot[] = [];
  private readonly marks = new Map<string, HTMLButtonElement>();
  private readonly part: (q: string) => HTMLElement;
  private readonly box: HTMLElement;
  private readonly btn: Toggle;
  /** 解説を表示している要素の id。なければ空 */
  now = '';
  private hot = '';
  private since = 0;
  /** 開き具合 0〜1 */
  open = 0;
  private w = Number.POSITIVE_INFINITY;
  /** 最後に表示していた文の高さ。閉じる動きの間も使う */
  private tall = 0;

  /**
   * @param root FigureNotes.astro の要素
   * @param redraw 表示が変わったので描き直してほしいときに呼ぶ
   */
  constructor(
    root: HTMLElement,
    private readonly redraw: () => void,
  ) {
    this.part = (q) => root.querySelector(q) as HTMLElement;
    this.box = this.part('.fnote-box');
    this.btn = new Toggle(this.part('.fnote-btn'), {
      onChange: (on) => (on ? this.show(this.notes[0]?.id ?? '') : this.shut()),
    });
    this.box.addEventListener('click', (e) => {
      const k = (e.target as Element).closest('button')?.dataset.k;
      if (k === 'shut') {
        this.shut();
        this.part('.fnote-btn').focus();
      } else if (k) this.move(k === 'next' ? 1 : -1);
    });
  }

  get on(): boolean {
    return this.btn.on;
  }

  /** 解説の一覧を入れ替える。表示していた要素がなくなったら、初めの要素の解説に替える */
  set(notes: readonly Note[]): void {
    if (notes === this.notes) return;
    this.notes = notes;
    for (const m of this.marks.values()) m.remove();
    this.marks.clear();
    for (const { id, name } of notes) {
      const b = document.createElement('button'),
        s = document.createElement('span');
      b.type = 'button';
      b.className = 'fnote-mark';
      b.hidden = true;
      s.textContent = name;
      b.append(s);
      b.addEventListener('click', () => (this.now === id ? this.shut() : this.show(id)));
      this.part('.fnote-marks').append(b);
      this.marks.set(id, b);
    }
    if (this.on) this.show(notes.some((n) => n.id === this.now) ? this.now : (notes[0]?.id ?? ''));
  }

  /** 前後の解説へ移る。端まで来たら反対の端へ続ける */
  move(d: 1 | -1): void {
    const n = this.notes.length,
      i = this.notes.findIndex((q) => q.id === this.now);
    if (n) this.show(this.notes[(i + d + n) % n].id);
  }

  show(id: string): void {
    const i = this.notes.findIndex((n) => n.id === id);
    if (i < 0) return;
    if (this.now !== id) this.since = perfNow();
    this.now = id;
    this.btn.set(true);
    this.box.hidden = false;
    this.part('h3').textContent = this.notes[i].name;
    this.part('small').textContent = `${i + 1}/${this.notes.length}`;
    /* 数字と単位の間では改行しない */
    this.part('p').textContent = this.notes[i].text.replace(/(\d) (?=\S)/g, '$1\u00a0');
    this.redraw();
  }

  shut(): void {
    this.now = '';
    this.btn.set(false);
    this.box.hidden = true;
    this.redraw();
  }

  /** 開き具合を dt [s] だけ進める。動いている間は true */
  step(dt: number): boolean {
    const to = this.on ? 1 : 0;
    this.open += (to - this.open) * (RM.matches ? 1 : Math.min(1, dt * 9));
    if (Math.abs(this.open - to) < 0.004) this.open = to;
    return this.open !== to || (!RM.matches && !!this.now && perfNow() - this.since < 1300);
  }

  /** 幅 w・高さ h の図のうち、文に隠れない範囲 */
  area(w: number, h: number): Area {
    this.w = w;
    if (w >= WIDE) return { x: SIDE * this.open, y: 0, w: w - SIDE * this.open, h };
    if (!this.box.hidden) this.tall = this.box.offsetHeight;
    return { x: 0, y: 0, w, h: h - (this.tall + 8) * this.open };
  }

  /** 名前のラベルの幅の見積もり [px]。名前が重ならないように並べるときに使う */
  width(id: string): number {
    const name = this.notes.find((n) => n.id === id)?.name;
    return name ? Math.ceil([...name].reduce((s, c) => s + (c.charCodeAt(0) < 128 ? 7.5 : 12.6), 20)) : 0;
  }

  /** 要素の位置を知らせる。渡さなかった要素の名前は隠す。名前は図の左右の端で切れないように収める */
  place(list: readonly Spot[]): void {
    this.spots = list.map((s) => {
      if (!s.at) return s;
      const m = this.width(s.id) / 2 + 5;
      return { ...s, at: [Math.min(Math.max(s.at[0], m), this.w - m), s.at[1]] };
    });
    for (const [id, m] of this.marks) {
      const s = this.spots.find((q) => q.id === id && q.at);
      m.hidden = !s;
      if (!s?.at) continue;
      const named = this.named(s),
        [x, y] = named ? s.at : (s.dot ?? s.to ?? s.at);
      m.classList.toggle('fnote-dot', !named);
      m.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`;
      m.setAttribute('aria-pressed', String(id === this.now));
      m.classList.toggle('hot', id === this.hot);
    }
  }
  private named(s: Spot): boolean {
    return this.on || !!s.always;
  }

  /** 図の点にある要素の id。なければ空 */
  at(p: Pt): string {
    return this.spots.find((s) => s.shape && within(p, s.shape))?.id ?? '';
  }

  /** ポインタの位置を知らせる。要素の上にあれば true */
  hover(p: Pt | null): boolean {
    const id = p ? this.at(p) : '';
    if (id !== this.hot) {
      this.hot = id;
      this.redraw();
    }
    return !!id;
  }

  /** 名前から引く線と、選んだ要素の縁取りを描く */
  paint(g: CanvasRenderingContext2D): void {
    g.lineJoin = g.lineCap = 'round';
    for (const s of this.spots) {
      if (!s.at || !s.to || !this.named(s)) continue;
      g.beginPath();
      g.moveTo(...s.at);
      g.lineTo(...s.to);
      this.stroke(g, 3.5, 1.3, s.id === this.now ? ON : 'rgb(230 236 240/.75)');
    }
    if (this.hot !== this.now) this.outline(g, this.hot, '#ffffff', 0.85);
    /* 選んだ要素の縁は、初めに 2 回点滅させる */
    const t = (perfNow() - this.since) / 1000;
    this.outline(g, this.now, ON, RM.matches || t > 1.2 ? 1 : 0.25 + 0.75 * Math.abs(Math.cos((t / 0.6) * Math.PI)));
  }
  private outline(g: CanvasRenderingContext2D, id: string, color: string, alpha: number): void {
    const all = id ? this.spots.filter((s) => s.id === id && s.shape && !s.plain) : [];
    if (!all.length) return;
    g.globalAlpha = alpha;
    g.beginPath();
    for (const { shape = [] } of all) {
      for (const [i, p] of shape.entries()) g[i ? 'lineTo' : 'moveTo'](...p);
      g.closePath();
    }
    this.stroke(g, 6, 2.6, color);
    g.globalAlpha = 1;
  }
  /** 明るい図の上でも見えるように、暗い線の上に重ねて引く */
  private stroke(g: CanvasRenderingContext2D, under: number, width: number, color: string): void {
    g.lineWidth = under;
    g.strokeStyle = 'rgb(8 11 15/.7)';
    g.stroke();
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
}
