/** 笛の図（recorder.astro の #rc-stage）: 立体の笛・押して指を動かす孔・拡大している所を示すマーク。狭い幅では全体を小さく上に出す */
import { $ } from '@lib/ui/dom';
import { BODY } from './body';
import type { Sys } from './fingers';
import { outerR } from './shape';
import { type Air, project, RecorderView, type View } from './solid';
import type { Tone } from './tone';

const NAMES = [
  '左手の親指',
  '左手の人さし指',
  '左手の中指',
  '左手の薬指',
  '右手の人さし指',
  '右手の中指',
  '右手の薬指',
  '右手の小指',
];
/** 笛の全体と、狭い幅で大きく出す孔のある所の、中央の位置と見える長さ [mm] */
const WHOLE = { cx: 117, long: 352 },
  HOLES = { cx: 164, long: 152 };
const EL = 0.8,
  CUT = [-0.77, 0.92] as const;
/** この幅 [px] より狭い図は、孔のある所だけを大きく出す */
const NARROW = 620;
const viewOf = (o: typeof WHOLE, w: number): View => ({ cx: o.cx, cy: 1, s: w / o.long, el: EL, cut: CUT });

export class Figure {
  private readonly stage = $('#rc-stage');
  private readonly holes = $('#rc-holes');
  private readonly mini = $('#rc-mini');
  private readonly main: RecorderView;
  private readonly small: RecorderView;
  private view = viewOf(WHOLE, 1);
  private placed = '';

  private seen = true;
  /** 小さな全体図の準備を始めたか */
  private begun = false;

  /** press は孔を押したとき（孔の番号）、wake は描き直すとき */
  constructor(
    press: (i: number) => void,
    private readonly wake: () => void,
  ) {
    this.holes.innerHTML = NAMES.map(
      (n, i) => `<button type="button" class="rc-hole" data-i="${i}" aria-label="${n}の孔"><span>${i}</span></button>`,
    ).join('');
    this.holes.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('.rc-hole');
      if (b) press(Number(b.dataset.i));
    });
    this.main = new RecorderView($<HTMLCanvasElement>('#rc-main'), this.view, true);
    this.small = new RecorderView($<HTMLCanvasElement>('#rc-small'), this.view, true);
    /* 画面の外では描かない */
    new IntersectionObserver((e) => {
      this.seen = e[e.length - 1].isIntersecting;
      if (this.seen) wake();
    }).observe(this.stage);
  }
  async init(): Promise<void> {
    await this.main.init();
  }
  /** 描くのをやめる（孔を押して鳴らすことはできる） */
  stop(): void {
    this.main.stop();
    this.small.stop();
  }
  get canvases(): HTMLCanvasElement[] {
    return [this.main.cv];
  }
  /** 指が動いている途中か */
  get moving(): boolean {
    return this.seen && this.main.moving;
  }
  /** 孔の番号の表示を、押さえ方に合わせる */
  marks(s: string): void {
    [...this.holes.children].forEach((b, i) => {
      const c = s[i];
      if (!(b instanceof HTMLElement) || b.dataset.c === c) return;
      b.dataset.c = c;
      b.setAttribute('aria-pressed', c === 'x' ? 'true' : c === 'h' ? 'mixed' : 'false');
      $('span', b).innerHTML = c === 'h' ? `${i} 半<i>開き</i>` : String(i);
    });
  }
  /** 図の幅が変わったら、縮尺と、上に重ねる孔・マークの位置を決め直す */
  private place(sys: Sys): void {
    const w = this.stage.clientWidth,
      h = this.stage.clientHeight,
      key = `${sys} ${w} ${h}`;
    if (!w || key === this.placed) return;
    this.placed = key;
    const narrow = w < NARROW,
      v = viewOf(narrow ? HOLES : WHOLE, w);
    this.view = this.main.view = v;
    const holes = BODY[sys].holes,
      at = holes.map((o, i) =>
        i === 0 ? project(v, w, h, o.x, -outerR(o.x), 2) : project(v, w, h, o.x, outerR(o.x), 0),
      ),
      /* 押せる範囲は、隣の孔と重ならない幅にし、裏の孔とその上の孔は互いに離れる向きへずらす */
      wide = Math.min(58, ...holes.slice(2).map((o, i) => (o.x - holes[i + 1].x) * v.s)),
      apart = Math.max(0, 60 - (at[0][1] - at[1][1])) / 2;
    at.forEach(([x, y], i) => {
      const b = this.holes.children[i] as HTMLElement,
        dy = i === 0 ? apart : i === 1 ? -apart : 0;
      b.style.left = `${x}px`;
      b.style.top = `${y + dy}px`;
      b.style.width = `${wide}px`;
      $('span', b).style.top = `${(i ? -h * 0.2 : 60) - dy}px`;
      /* 狭い幅では、「半」を付けたマークが図からはみ出さないように中へ寄せる */
      b.style.setProperty('--rc-dx', `${narrow ? Math.max(0, 24 - x) + Math.min(0, w - 24 - x) : 0}px`);
    });
    this.mark($('#rc-mark'), v, w, h, 1);
    const mw = this.mini.clientWidth,
      mh = this.mini.clientHeight;
    if (!mw) return;
    /* 小さな全体図は狭い幅だけで使うので、要るときに準備する。使えなければ空のままにする */
    if (!this.begun) {
      this.begun = true;
      this.small.init().then(this.wake, () => this.small.stop());
    }
    this.small.view = viewOf(WHOLE, mw);
    this.mark($('#rc-mark2'), this.small.view, mw, mh, 0.4);
  }
  /** 拡大している所を囲む。pad は上下の余白の倍率 */
  private mark(el: HTMLElement, v: View, w: number, h: number, pad: number): void {
    const [x0, y0] = project(v, w, h, -7, 13, 0),
      [x1, y1] = project(v, w, h, 29, -9, 0);
    el.style.left = `${x0}px`;
    el.style.top = `${y0 - 11 * pad}px`;
    el.style.width = `${x1 - x0}px`;
    el.style.height = `${y1 - y0 + 13 * pad}px`;
  }
  draw(sys: Sys, t: Tone, air: Air | null, dt: number): void {
    this.place(sys);
    if (!this.seen) return;
    this.main.draw(BODY[sys], t.open, air, dt);
    if (this.mini.clientWidth) this.small.draw(BODY[sys], t.open, air, dt);
  }
}
