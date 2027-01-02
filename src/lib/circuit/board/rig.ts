/**
 * 回路の立体を図の場所に置く: キャンバス 2 枚・操作する所・視点のボタンをまとめる。
 * どの回路を描くか、押した・動かした後に何が起きるかは呼ぶ側が決める
 */
import { GL_PAUSED, onContextLoss } from '@lib/gfx/context-loss';
import { glFailText } from '@lib/gfx/gl';
import { glNote } from '@lib/gfx/gl-art';
import type { V3 } from '@lib/gfx/mesh';
import { hull, type P2 } from '@lib/gfx/view3d';
import { $, setText, svgEl } from '@lib/ui/dom';
import { type ScreenPos, svgPt } from '@lib/ui/svg-point';
import type { Hit, Scene } from './scene';
import { type Now, Stage } from './stage';
import { bindView, type Frame, View } from './view';

export interface RigOptions {
  /** 電流 [A] → 粒の速さ [回路図の単位/秒]。0 なら粒を出さない。向きは電流の符号で決まるので、大きさだけを返す。粒の位置を電荷（Now の q）で決める図では省く */
  speed?(i: number): number;
  /** 図の代わりに出すメッセージの要素（線画は gl-art.ts の glArt で付ける）。描けないときと、文脈を失っている間に出す。省くと、どちらも fail と lost で受ける */
  msg?: HTMLElement;
  /** 描けるようになった（文脈が戻ったときにも呼ぶ） */
  ready?(): void;
  /** 文脈を失った。戻れば ready を呼ぶ */
  lost?(): void;
  /** WebGL2 が使えない */
  fail?(e: unknown): void;
  /** つまみをつかんだ指を、2 本目の指が来たので拡大に使う。つまみをやめる。視点を固定した図では呼ばない */
  yield?(): void;
}

export class Rig {
  readonly svg: SVGSVGElement;
  /** 視点。図に重ねる絵の位置を求めるのにも使う */
  readonly view: View;
  private readonly stage: Stage;
  private scene: Scene | null = null;
  private shape = '';
  private readonly zones: { el: SVGPathElement; box: Hit['box'] }[] = [];
  private stamp = -1;
  /** 画面の中にあるか */
  private seen = true;
  /** 立体を描けないか。図に重ねる絵のうち、立体を指すものを出さないのに使う */
  failed = false;

  /** box の中身は components/CircuitBoard.astro が出す */
  constructor(box: HTMLElement, frame: Frame, on: RigOptions) {
    const cv = $<HTMLCanvasElement>('.cb-gl', box),
      bar = 'fixed' in box.dataset ? null : $('.cb-vb', box);
    this.svg = $<SVGSVGElement>('svg.cb-hits', box);
    this.view = new View(frame);
    new ResizeObserver(([e]) => {
      this.view.aspect(e.contentRect.width, e.contentRect.height);
      this.sizeHits();
    }).observe(box);
    this.stage = new Stage(cv, $<HTMLCanvasElement>('.cb-txt', box), this.view, bar, on.speed);
    if (bar) this.free(box, bar, on);
    new IntersectionObserver((es) => {
      this.seen = (es.at(-1) as IntersectionObserverEntry).isIntersecting;
    }).observe(box);
    const note = (text: string): void => {
      this.failed = !!text;
      box.classList.toggle('cb-nogl', !!text);
      if (!on.msg) return;
      setText(on.msg, text);
      on.msg.hidden = !text;
      glNote(on.msg, !!text);
    };
    const start = () =>
      this.stage.init().then(
        (ok) => {
          if (!ok) return;
          box.classList.remove('cb-wait');
          note('');
          on.ready?.();
        },
        (e) => {
          box.classList.remove('cb-wait');
          note(glFailText(e, '回路図'));
          on.fail?.(e);
        },
      );
    onContextLoss(cv, {
      lost: () => {
        this.stage.drop();
        note(GL_PAUSED);
        on.lost?.();
      },
      restored: () => void start(),
    });
    void start();
  }

  /** 視点の操作とボタンをつなぐ */
  private free(box: HTMLElement, bar: HTMLElement, on: RigOptions): void {
    const hint = $('.cb-hint', box),
      back = $<HTMLButtonElement>('.cb-back', bar);
    this.view.onChange = () => {
      const { moved } = this.view;
      /* 押したボタンが消えるときは、フォーカスを図へ移す */
      if (!moved && document.activeElement === back) this.svg.focus({ preventScroll: true });
      back.disabled = !moved;
      if (moved) hint.classList.add('cb-off');
    };
    bar.addEventListener('click', (e) => {
      const z = (e.target as Element).closest('button')?.dataset.z;
      if (z == null) return;
      if (z) this.view.scale(+z);
      else this.view.home();
    });
    bindView(this.svg, this.view, {
      own: (e) => {
        const h = (e.target as Element).closest('.cb-hit');
        return h && (h.matches('.cb-pot') ? 'slide' : 'press');
      },
      yield: () => on.yield?.(),
    });
  }

  private sizeHits(): void {
    const { f } = this.view;
    this.svg.setAttribute('viewBox', `0 0 ${2 * f.hw} ${2 * f.hh}`);
  }
  /** 図に入れる範囲を替える */
  frame(f: Frame): void {
    this.view.reframe(f);
    this.sizeHits();
  }
  /**
   * 図を差し替える。shape は部品の形を決める値で、前と同じなら形を作り直さない（make の引数が真になる）。
   * flow なら、形を作り直しても、通り道の線分の数が前と同じ間は粒の位置を引き継ぐ
   */
  show(shape: string, make: (keep: boolean) => Scene, flow = false): void {
    const keep = shape === this.shape;
    this.shape = shape;
    this.scene = make(keep);
    this.stage.set(this.scene, flow);
    if (keep) return;
    this.zones.length = 0;
    this.svg.innerHTML = '';
    for (const h of this.scene.hits) {
      const el = svgEl('path');
      el.setAttribute('class', h.btn ? 'cb-hit' : 'cb-hit cb-pot');
      if (h.btn) el.dataset.btn = h.btn;
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', h.btn ? 'button' : 'slider');
      el.setAttribute('aria-label', h.label);
      this.svg.append(el);
      this.zones.push({ el, box: h.box });
    }
    this.stamp = -1;
  }
  text(id: string, s: string): void {
    this.stage.text(id, s);
  }
  /** 画面の点を、つまみの動く範囲の割合（0〜1）にする。両端の見える位置は、今の向きで求める */
  potAt(e: ScreenPos): number {
    const p = svgPt(this.svg, e),
      ends = this.scene?.pot;
    if (!p || !ends) return 0;
    const [a, b] = [this.view.at(...ends[0]), this.view.at(...ends[1])],
      dx = b[0] - a[0],
      dy = b[1] - a[1];
    return ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy);
  }
  /** 1 フレーム分。画面の外にある間は描かない */
  update(now: Now): void {
    if (!this.seen) return;
    if (this.stamp !== this.view.stamp) {
      this.stamp = this.view.stamp;
      for (const { el, box: b } of this.zones) {
        const ps: P2[] = [];
        for (const x of [b[0], b[2]])
          for (const y of [b[1], b[3]]) for (const z of [b[4], b[5]]) ps.push(this.at([x, y, z]));
        el.setAttribute(
          'd',
          `M${hull(ps)
            .map((p) => p.map((v) => v.toFixed(1)).join(' '))
            .join('L')}Z`,
        );
      }
    }
    this.stage.update(now);
  }
  private at(p: V3): P2 {
    return this.view.at(...p);
  }
}
