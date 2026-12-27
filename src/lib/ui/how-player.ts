/**
 * 「しくみ」パネルの工程を、時間で順に再生する部分。押して選ぶ工程（design/page.md の「しくみのパネル」）を手書きする
 * ページが使う。工程のカード（#how-steps の .how-c）・再生ボタン（#how-pp）・戻るボタン（#how-prev）・
 * 進みのバー（#how-trk・#how-fill・#how-th）・名前（#how-name）・説明（#how-cap）は、ページが `id` を合わせて持つ。
 * 固定の `id` を引くので、1 ページに 1 本だけ作る。
 * 工程の番号と経過時間を持ち、図の描き方はページが決める（毎フレーム advance() で進めて、i・t・u を読んで描く）。
 * 押した図だけを動かす lib/ui/how-steps.ts・how-anim.ts とは別のもの
 */

import { $, $$, setText } from './dom';
import { reserveHeight } from './keep-height';
import { RM } from './motion';

export interface HowPlayerOpts {
  /** 工程の名前。#how-name へ書く */
  names: readonly string[];
  /** 1 工程の動く時間 [s] */
  dura: number;
  /** 動き終えてから次の工程へ移るまで止めて見せる時間 [s]。既定は 0 */
  hold?: number;
  /** 止まっているときに見せる位置。'end' は動き終えた絵、'start' は動き始め。既定は 'end' */
  still?: 'end' | 'start';
  /** 工程ごとの説明。あれば #how-cap へ書き、いちばん長い説明の高さを取っておく。説明を自分で書くページは省く */
  captions?: readonly string[];
  /** パネルが画面に入っているか見る要素 */
  watch: Element;
  /** watch の IntersectionObserver の閾値 */
  threshold?: number;
  /** 画面に入った・出たとき（seen を書いた後）に呼ぶ */
  onSeen?(): void;
}

export class HowPlayer {
  /** 今の工程 */
  i = 0;
  /** 今の工程の経過時間 [s] */
  t: number;
  /** 再生中 */
  run: boolean;
  /** パネルが画面に入っている */
  seen = false;
  /** 工程のカード */
  readonly cards = $$<HTMLButtonElement>('#how-steps .how-c');

  private readonly o: HowPlayerOpts;
  private readonly hpp = $<HTMLButtonElement>('#how-pp');
  private readonly trk = $('#how-trk');
  private readonly fill = $('#how-fill');
  private readonly th = $('#how-th');

  constructor(o: HowPlayerOpts) {
    this.o = o;
    this.t = RM.matches && o.still !== 'start' ? o.dura : 0;
    this.run = !RM.matches;
    const { hpp, trk } = this;
    /* 工程の説明は長さが違うので、いちばん長い説明の高さを取っておく */
    if (o.captions) reserveHeight($('#how-cap'), o.captions);
    $('#how-steps').addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('#how-steps .how-c');
      if (b) this.go(Number(b.dataset.i));
    });
    $('#how-prev').addEventListener('click', () => this.go(this.i - 1));
    hpp.addEventListener('click', () => {
      this.run = !this.run;
      this.sync();
    });
    const trkAt = (e: PointerEvent): void => {
      const r = trk.getBoundingClientRect(),
        v = Math.max(0, Math.min(0.9999, (e.clientX - r.left) / r.width)) * o.names.length,
        i = Math.floor(v);
      this.go(i, (v - i) * o.dura);
    };
    trk.addEventListener('pointerdown', (e) => {
      trk.setPointerCapture(e.pointerId);
      trkAt(e);
    });
    trk.addEventListener('pointermove', (e) => {
      if (trk.hasPointerCapture(e.pointerId)) trkAt(e);
    });
    trk.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      if (!d) return;
      this.go(this.i + d);
      e.preventDefault();
    });
    /* パネルを閉じたときと画面の外にあるときは止める */
    new IntersectionObserver(
      (es) => {
        this.seen = es[es.length - 1].isIntersecting;
        o.onSeen?.();
      },
      o.threshold === undefined ? undefined : { threshold: o.threshold },
    ).observe(o.watch);
  }

  /** 今の工程の進み。0〜1 で、1 は動き終えて止めて見せている間 */
  get u(): number {
    return Math.min(1, this.t / this.o.dura);
  }

  /** i 番目の工程の、t 秒目へ移る。t を省くと、再生中は先頭、止まっているときは still の位置 */
  go(i: number, t = this.run ? 0 : this.o.still === 'start' ? 0 : this.o.dura): void {
    const n = this.o.names.length;
    this.i = (i + n) % n;
    this.t = t;
    this.sync();
  }

  /** 再生中なら dt 秒進め、止めて見せる時間を過ぎたら次の工程へ移る。画面の外では進めない */
  advance(dt: number): void {
    if (!this.seen || !this.run) return;
    this.t += dt;
    if (this.t >= this.o.dura + (this.o.hold ?? 0)) this.go(this.i + 1);
  }

  /** 進みのバーを今の位置に合わせる */
  paintBar(): void {
    const p = ((this.i + this.u) / this.o.names.length) * 100;
    this.fill.style.width = `${p}%`;
    this.th.style.left = `${p}%`;
    this.trk.setAttribute('aria-valuenow', String(this.i + 1));
  }

  /** カード・名前・説明・再生ボタンを今の工程と再生の状態に合わせる。作った後の初期表示は、ページが図の用意を終えてから呼ぶ */
  sync(): void {
    const { hpp, o } = this;
    this.cards.forEach((b, i) => {
      const on = i === this.i;
      b.setAttribute('aria-pressed', String(on));
      if (on) {
        const w = b.parentElement;
        if (w) w.scrollLeft = b.offsetLeft - w.offsetLeft - (w.clientWidth - b.offsetWidth) / 2;
      }
    });
    if (o.captions) setText('#how-cap', o.captions[this.i]);
    setText('#how-name', o.names[this.i]);
    hpp.classList.toggle('on', this.run);
    const t = this.run ? '一時停止' : '再生';
    hpp.setAttribute('aria-label', t);
    hpp.title = t;
  }
}
