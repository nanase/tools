/** 立体図の上に重ねる、入口ごとの待っている車の数と「故障」の表示。図の上のボタンとは重ねない */
import { clamp } from '@lib/num/clamp';
import { setText } from '@lib/ui/dom';
import { armPoint } from './road';
import type { Traffic } from './traffic';
import type { View } from './view';

/** 台数を警告の色にする台数 */
export const LONG_QUEUE = 6;
/** 図の縁と、ボタンとの間 [px] */
const EDGE = 6;
const GAP = 8;
/** これより狭い図では、入口の表示を道の上に置く [px] */
const NARROW = 600;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 重なっている部品の外へ、短く済む向きに動かす */
export function dodge(b: Box, others: readonly Box[], width: number, height: number): Box {
  let { x, y } = b;
  for (const o of others) {
    if (!o.w) continue;
    const left = o.x - GAP - b.w,
      right = o.x + o.w + GAP,
      up = o.y - GAP - b.h,
      down = o.y + o.h + GAP;
    if (x <= left || x >= right || y <= up || y >= down) continue;
    const moves = [
      { x: left, y },
      { x: right, y },
      { x, y: up },
      { x, y: down },
    ].filter((m) => m.x >= EDGE && m.y >= EDGE && m.x + b.w <= width - EDGE && m.y + b.h <= height - EDGE);
    const best = moves.sort((p, q) => Math.abs(p.x - x) + Math.abs(p.y - y) - Math.abs(q.x - x) - Math.abs(q.y - y))[0];
    if (best) ({ x, y } = best);
  }
  return { ...b, x, y };
}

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
      { left, top } = this.fig.getBoundingClientRect(),
      /* 狭い画面では図の外に並ぶボタンもある。図に掛からないので、よける先に影響しない */
      others = this.controls().map((el): Box => {
        const r = el.getBoundingClientRect();
        return { x: r.left - left, y: r.top - top, w: r.width, h: r.height };
      });
    this.arms.forEach((el, i) => {
      const p = narrow ? armPoint(i, road.cross1 + 4, 0) : armPoint(i, road.cross0 + 9.8, 11),
        n = traffic.samples.at(-1)?.queue[i] ?? 0;
      setText(this.counts[i], String(n));
      el.classList.toggle('rab-long', n >= LONG_QUEUE);
      this.place(el, view.project(p.x, p.y, 2), 0.5, others);
    });
    const dead = traffic.cars.find((c) => c.dead);
    this.place(this.broken, dead ? view.project(dead.x, dead.y, 3.4) : null, 1, []);
  }

  /** 表示を p に置く。below は、表示の高さのうち p より上に出す割合 */
  private place(el: HTMLElement, p: { x: number; y: number } | null, below: number, others: readonly Box[]): void {
    el.hidden = !p;
    if (!p) return;
    const { width, height } = this.view,
      w = el.offsetWidth,
      h = el.offsetHeight,
      b = dodge(
        {
          x: clamp(p.x - w / 2, EDGE, Math.max(EDGE, width - w - EDGE)),
          y: clamp(p.y - h * below, EDGE, Math.max(EDGE, height - h - EDGE)),
          w,
          h,
        },
        others,
        width,
        height,
      );
    el.style.transform = `translate(${Math.round(b.x)}px,${Math.round(b.y)}px)`;
  }
}
