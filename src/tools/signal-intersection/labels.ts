/** 立体図の上に重ねる、腕ごとの信号と待っている車の数。図の上のボタンとは重ねない */
import { boxesOf, putLabel } from '@lib/street/overlay';
import { setText } from '@lib/ui/dom';
import { armPoint } from './road';
import type { Traffic } from './traffic';
import type { View } from './view';

/** 台数を警告の色にする台数 */
const LONG_QUEUE = 15;
/** これより狭い図では、表示を道の上に置く [px] */
const NARROW = 600;

export class Labels {
  constructor(
    private readonly view: View,
    private readonly fig: HTMLElement,
    private readonly arms: readonly HTMLElement[],
    private readonly controls: () => readonly HTMLElement[],
  ) {}

  update(traffic: Traffic): void {
    const { view } = this,
      { road, plan, clock } = traffic,
      narrow = view.width < NARROW,
      others = boxesOf(this.fig, this.controls());
    this.arms.forEach((el, i) => {
      const x = road.stopX[i % 2],
        p = narrow ? armPoint(i, x + 8, 0) : armPoint(i, x + 9, road.sec(i).in + 7),
        n = traffic.queue(i),
        { main, arrow } = plan.head(i % 2, clock),
        lamp = el.querySelector('i') as HTMLElement;
      setText(el.querySelector('b') as HTMLElement, String(n));
      if (lamp.dataset.l !== main + arrow) {
        lamp.dataset.l = main + arrow;
        lamp.className = `sig-dot sig-dot-${arrow ? 'A' : main}`;
      }
      el.classList.toggle('sig-long', n >= LONG_QUEUE);
      putLabel(el, view.project(p.x, p.y, 2), 0.5, others, view);
    });
  }
}
