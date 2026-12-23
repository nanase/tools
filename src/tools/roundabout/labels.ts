/** 立体図の上に重ねる、入口ごとの待っている車の数と「故障」の表示。図の上のボタンとは重ねない */
import { boxesOf, putLabel } from '@lib/street/overlay';
import { setText } from '@lib/ui/dom';
import { armPoint } from './road';
import type { Traffic } from './traffic';
import type { View } from './view';

/** 台数を警告の色にする台数 */
export const LONG_QUEUE = 6;
/** これより狭い図では、入口の表示を道の上に置く [px] */
const NARROW = 600;

export class Labels {
  private readonly counts: HTMLElement[];

  constructor(
    private readonly view: View,
    private readonly fig: HTMLElement,
    /** 東・南・西・北の順の表示 */
    private readonly arms: readonly HTMLElement[],
    private readonly broken: HTMLElement,
    /** 図の上のボタンのまとまり。全画面の条件のパネルは後から加わる */
    private readonly controls: () => readonly HTMLElement[],
  ) {
    this.counts = arms.map((el) => el.querySelector('b') as HTMLElement);
  }

  update(traffic: Traffic): void {
    const { view } = this,
      { road } = traffic,
      narrow = view.width < NARROW,
      others = boxesOf(this.fig, this.controls());
    this.arms.forEach((el, i) => {
      const p = narrow ? armPoint(i, road.cross1 + 4, 0) : armPoint(i, road.cross0 + 9.8, 11),
        n = traffic.samples.at(-1)?.queue[i] ?? 0;
      setText(this.counts[i], String(n));
      el.classList.toggle('rab-long', n >= LONG_QUEUE);
      putLabel(el, view.project(p.x, p.y, 2), 0.5, others, view);
    });
    const dead = traffic.cars.find((c) => c.dead);
    putLabel(this.broken, dead ? view.project(dead.x, dead.y, 3.4) : null, 1, [], view);
  }
}
