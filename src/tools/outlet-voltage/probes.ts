/** テスタの棒の操作。引いて動かす・矢印のキーで次の所へ移す */
import { f1, type Pt } from '@lib/gfx/iso';
import { $, $$ } from '@lib/ui/dom';
import { svgXY } from '@lib/ui/svg-point';
import type { Circuit, Terminal } from './circuit';
import { JACK, PROBES, type ProbeKey, sideOf } from './meter';
import type { Scene } from './scene';
import { terminalName } from './words';

/** 棒の先がこれより近ければ、その所に置く。図の目盛り */
const SNAP = 90;

export class Probes {
  /** 1 度でも引いたか。引くまでは、引けることを示す輪を付ける */
  moved = false;
  /** 引いている棒と、その先の位置 */
  private drag: { key: ProbeKey; at: Pt } | null = null;

  /**
   * @param box 図を包む要素
   * @param scene 今の図を返す
   * @param onMeasure 測る所が変わったときに呼ぶ
   */
  constructor(
    private readonly box: HTMLElement,
    private readonly c: Circuit,
    private readonly scene: () => Scene,
    private readonly onMeasure: () => void,
  ) {
    box.addEventListener('pointerdown', (e) => this.grab(e));
    box.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.drag.at = svgXY($<SVGSVGElement>('svg', this.box), e) ?? this.drag.at;
      this.place();
      this.mark(this.drag.key);
    });
    for (const ev of ['pointerup', 'pointercancel'] as const) box.addEventListener(ev, () => this.drop());
    box.addEventListener('keydown', (e) => this.key(e));
    box.addEventListener('focusin', (e) => {
      const k = this.keyOf(e.target);
      if (k && (e.target as Element).matches(':focus-visible')) this.mark(k);
    });
    box.addEventListener('focusout', () => {
      if (!this.drag) this.mark(null);
    });
  }

  get dragging(): boolean {
    return !!this.drag;
  }
  private keyOf(t: EventTarget | null): ProbeKey | null {
    return ((t as Element | null)?.closest<SVGElement>('[data-probe]')?.dataset.probe as ProbeKey | undefined) ?? null;
  }
  private tip(k: ProbeKey): Pt {
    return this.drag?.key === k ? this.drag.at : (this.scene().spots.get(this.c.probe[k]) ?? [0, 0]);
  }

  private grab(e: PointerEvent): void {
    const key = this.keyOf(e.target);
    if (!key || e.button !== 0) return;
    e.preventDefault();
    this.box.setPointerCapture(e.pointerId);
    this.moved = true;
    for (const g of $$('.ov-grab', this.box)) g.remove();
    this.drag = { key, at: this.tip(key) };
    this.mark(key);
  }
  private drop(): void {
    if (!this.drag) return;
    const { key, at } = this.drag;
    this.c.probe[key] = this.near(at) ?? this.c.probe[key];
    this.drag = null;
    this.mark(null);
    this.place();
    this.onMeasure();
  }
  private key(e: KeyboardEvent): void {
    const k = this.keyOf(e.target);
    if (!k || !e.key.startsWith('Arrow')) return;
    e.preventDefault();
    const list = [...this.scene().spots.keys()],
      step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? list.length - 1 : 1;
    this.c.probe[k] = list[(list.indexOf(this.c.probe[k]) + step) % list.length];
    this.place();
    this.mark(k);
    this.onMeasure();
  }
  private near([x, y]: Pt): Terminal | null {
    let best: Terminal | null = null,
      min = SNAP;
    for (const [k, p] of this.scene().spots) {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d < min) [best, min] = [k, d];
    }
    return best;
  }

  /** 棒とコードを今の位置に描く。方式が変わって置き場所がなくなった棒は、電球のコンセントへ戻す */
  place(): void {
    const { spots, narrow, H } = this.scene(),
      list = [...spots.keys()],
      lost = PROBES.filter((k) => !spots.has(this.c.probe[k]));
    for (const k of lost) this.c.probe[k] = k === 'red' ? 'o0L' : 'o0N';
    for (const k of PROBES) {
      const [x, y] = this.tip(k),
        el = $(`[data-probe="${k}"]`, this.box),
        at = this.c.probe[k];
      el.setAttribute('transform', `translate(${f1(x)} ${f1(y)})`);
      el.setAttribute('aria-valuemax', String(list.length));
      el.setAttribute('aria-valuenow', String(list.indexOf(at) + 1));
      el.setAttribute('aria-valuetext', terminalName(this.c, at));
      if (narrow) continue;
      const q = sideOf(k),
        [jx, jy] = JACK[k],
        ex = x + q * 14,
        ey = y + 33,
        /* 図の左上の部屋へ伸ばすときは、下の部屋にかからないよう浅く垂らす */
        shallow = x < 700 && y < 200,
        low = Math.min(H - 10, ey + (shallow ? 4 : 60)),
        d = `M${jx} ${jy}C${jx - 10} ${jy + (shallow ? 6 : y < 260 ? 40 : 60)} ${f1(ex + 60 + q * 14)} ${f1(low)} ${f1(ex)} ${f1(ey)}`;
      for (const el of $$(`[data-cable="${k}"]`, this.box)) el.setAttribute('d', d);
    }
    if (lost.length) this.onMeasure();
  }

  /** 棒 k を置ける所を輪で示し、いちばん近い所の名前を出す。null なら消す */
  private mark(k: ProbeKey | null): void {
    const g = this.box.querySelector('.ov-spots');
    if (!g) return;
    g.classList.toggle('ov-show', !!k);
    if (!k) return;
    const hit = this.near(this.tip(k)),
      p = hit && this.scene().spots.get(hit),
      name = $('.ov-spot-name', g);
    for (const el of $$('[data-spot]', g)) el.classList.toggle('ov-hit', el.dataset.spot === hit);
    name.setAttribute('visibility', p ? 'visible' : 'hidden');
    if (!hit || !p) return;
    const s = terminalName(this.c, hit),
      w = s.length * 13 + 16,
      x = Math.max(w / 2 + 4, Math.min(this.scene().W - w / 2 - 4, p[0]));
    $('text', name).textContent = s;
    const back = $('rect', name);
    back.setAttribute('x', String(-w / 2));
    back.setAttribute('width', String(w));
    name.setAttribute('transform', `translate(${f1(x)} ${f1(p[1] < 60 ? p[1] + 66 : p[1] - 26)})`);
  }
}
