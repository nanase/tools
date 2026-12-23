/** 断面図の上の名札（狭い所・水面・横の空洞・地下の熱）。入る所にだけ出し、図の動きに合わせて動かす */
import { DEPTH } from './conduit';
import type { Moment } from './model';
import { BELOW, type Overlay } from './overlay';

export const LABELS = [
  { v: 'neck', text: '狭い所 幅約 10 cm', x: 0.12, depth: 7, side: 'right' },
  { v: 'surface', text: '水面', x: 0.4, depth: 0, side: 'right' },
  { v: 'cavity', text: '横の空洞', x: -5.9, depth: 15, side: 'left' },
  { v: 'heat', text: '地下の熱', x: 1.6, depth: 21.4, side: 'right' },
] as const;

/** 縦穴がこれより小さく映るときは、名札を出さない [px] */
const LEAST = 330;
/** 名札と図の間 [px] */
const GAP = 20;

/** right は、グラフの左の端 [px]。ここより右には出さない */
export function placeLabels(els: readonly HTMLElement[], o: Overlay, m: Moment, right: number): void {
  const large = o.at(0, DEPTH)[1] - o.at(0, 0)[1] > LEAST;
  LABELS.forEach((l, i) => {
    const el = els[i],
      depth = l.v === 'surface' ? m.level : l.depth,
      [px, py] = o.at(l.x, depth),
      w = el.offsetWidth,
      x = l.side === 'right' ? px + GAP : px - w - GAP;
    const show =
      large &&
      x > Math.max(4, l.side === 'left' && o.left ? o.left + 12 : 0) &&
      x + w < Math.min(o.w - 4, right - 4) &&
      py > Math.max(56, o.top + 14) &&
      py < o.h - BELOW + 2 &&
      (l.v !== 'surface' || (m.phase !== 'erupt' && Math.abs(py - o.at(0, 7)[1]) > 24)) &&
      (l.v !== 'cavity' || m.c.side) &&
      (l.v !== 'neck' || m.c.neck < 0.3);
    el.style.opacity = show ? '1' : '0';
    if (show) el.style.transform = `translate(${Math.round(x)}px,${Math.round(py - 10)}px)`;
  });
}
