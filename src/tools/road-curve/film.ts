/** 2 台の映像。左右（狭い画面では上下）に並べ、それぞれに視点の違う小さな映像を重ねる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { widthQuery } from '@lib/ui/breakpoints';
import { $, setText } from '@lib/ui/dom';
import { cabin } from './cabin';
import { EDGE, type Run, type Shot, shotAt } from './drive';
import type { Css, G2 } from './ink';
import { forceMark, forceUnder, zoneNames } from './notes';
import type { Stage } from './stage';
import { arrowScale, camOf, type Drag, inset, NARROW, panes, projector, type Rect, tiltOf, type ViewId } from './view';

/** 1 コマに要る値 */
export interface Reel {
  runs: readonly Run[];
  t: number;
  /** 選んでいる速度 [km/h] */
  kmh: number;
  wet: boolean;
}
const other = (v: ViewId): ViewId => (v === 'seat' ? 'back' : 'seat');

export class Film {
  /** 映像を上下に並べる幅。style.css の境目と同じ */
  private readonly stack = widthQuery('--max-720');
  /** 大きく映す視点。もう一方は小さな映像になる */
  view: ViewId = 'back';
  private stage: Stage | null = null;
  private readonly root = $('#rdc-fig');
  private readonly ink = $<HTMLCanvasElement>('#rdc-ink');
  private readonly tags = [0, 1].map((i) => $(`#rdc-p${i}`));
  private readonly swap = [0, 1].map((i) => $(`#rdc-w${i}`));
  private drag: Drag = { turn: 0, tilt: 0 };
  /** 矢印の長さと、それを求めたときの条件 */
  private per = { key: '', runs: [] as readonly Run[], v: 0 };

  /** touch は、次のコマで描き直してもらうとき */
  constructor(
    canvas: HTMLCanvasElement,
    private readonly touch: () => void,
  ) {
    let last: { x: number; y: number; id: number } | null = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      last = { x: e.clientX, y: e.clientY, id: e.pointerId };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (last?.id !== e.pointerId || this.view === 'seat') return;
      this.turn((last.x - e.clientX) * 0.006, (e.clientY - last.y) * 0.005);
      last = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    for (const k of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(k, () => {
        last = null;
      });
    canvas.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [0.1, 0], ArrowRight: [-0.1, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
      if (!d || this.view === 'seat') return;
      e.preventDefault();
      this.turn(d[0], d[1]);
    });
    for (const b of this.swap) b.addEventListener('click', () => this.look(other(this.view)));
    this.look('back');
  }
  private turn(by: number, tilt: number): void {
    this.drag = { turn: this.drag.turn + by, tilt: tiltOf(this.drag.tilt + tilt) };
    this.touch();
  }
  private look(v: ViewId): void {
    this.view = v;
    this.drag = { turn: 0, tilt: 0 };
    this.root.classList.toggle('rdc-seat', v === 'seat');
    this.swap.forEach((b, i) => {
      b.title = v === 'seat' ? '車の後ろから見る' : '運転席から見る';
      b.setAttribute('aria-label', `${b.title}（${'左右'[i]}の車）`);
    });
    this.touch();
  }

  /** 準備の終わった立体図。null で描くのをやめる */
  show(stage: Stage | null, runs: readonly Run[] = []): void {
    this.stage = stage;
    this.load(runs);
  }
  load(runs: readonly Run[]): void {
    runs.forEach((r, i) => {
      this.stage?.set(i, r);
    });
  }

  draw(reel: Reel, css: Css): void {
    const dark = css('--rdc-dark') === '1',
      size = this.stage?.begin(dark);
    if (!size) return;
    const { w, h } = size,
      g = fitContext(this.ink, w, h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, w, h);
    const rects = panes(w, h, this.stack.matches);
    rects.forEach((pane, i) => {
      const run = reel.runs[i],
        { shot, i: k } = shotAt(run, reel.t),
        box = inset(pane, this.view),
        backs = rects.map((r) => (this.view === 'back' ? r : inset(r, 'seat'))),
        style = { per: this.scale(reel.runs, backs), col: css('--rdc-force'), dark },
        put = (view: ViewId, rect: Rect, small: boolean): void => {
          /* ドラッグで変えた向きは、大きな映像だけに使う */
          const cam = camOf(view, run, shot, rect, small ? { turn: 0, tilt: 0 } : this.drag);
          this.stage?.draw(i, view, cam, rect, shot, k, { dark, wet: reel.wet });
          if (small) g.clearRect(rect.x, rect.y, rect.w, rect.h);
          if (view === 'seat') {
            cabin(g, rect, shot, dark, !small && rect.w < NARROW);
            return;
          }
          const to = projector(cam, rect);
          if (!small) zoneNames(g, to, rect, run, shot, dark);
          forceMark(g, to, rect, shot, style, small);
        };
      put(this.view, pane, false);
      put(other(this.view), box, true);
      if (this.view === 'seat') forceUnder(g, box, pane.w < NARROW, shot, dark);
      this.frame(g, i, box, dark);
      this.tag(i, pane, box, shot, reel.kmh);
    });
  }
  /** 矢印の長さは条件が同じ間は変えないので、変わったときだけ求める */
  private scale(runs: readonly Run[], rects: readonly Rect[]): number {
    const drag = this.view === 'back' ? this.drag : { turn: 0, tilt: 0 },
      key = [rects[0].w, rects[0].h, drag.turn, drag.tilt].join();
    if (this.per.runs !== runs || this.per.key !== key) this.per = { key, runs, v: arrowScale(runs, rects, drag) };
    return this.per.v;
  }
  /** 小さな映像の縁と、それを押すためのボタンの位置 */
  private frame(g: G2, i: number, { x, y, w, h }: Rect, dark: boolean): void {
    g.lineWidth = 3;
    g.strokeStyle = dark ? '#c9cfcc' : '#fff';
    g.beginPath();
    g.roundRect(x - 0.5, y - 0.5, w + 1, h + 1, 3);
    g.stroke();
    Object.assign(this.swap[i].style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  }
  /** カーブの名前の横に、いつもと違うときだけ速度と様子を出す */
  private tag(i: number, pane: Rect, box: Rect, c: Shot, kmh: number): void {
    const out = Math.abs(c.e) > EDGE,
      now = c.v * 3.6,
      words = [out ? '白線の外' : '', Math.abs(now - kmh) > 0.6 ? `減速して ${now.toFixed(0)} km/h` : ''],
      el = $('em', this.tags[i]),
      seat = this.view === 'seat';
    setText(el, words.filter(Boolean).join('・'));
    el.classList.toggle('rdc-ng', out);
    /* 運転席から見るときは、小さな映像と遠心力の値の下に置く */
    el.style.top = seat ? `${box.y - pane.y + box.h + (pane.w < NARROW ? 29 : 42)}px` : '';
    el.style.right = seat ? `${pane.x + pane.w - box.x - box.w}px` : '';
  }
}
