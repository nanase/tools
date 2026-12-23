/** 立体図の上に重ねる表示の位置。図の上のボタンとは重ねない */
import { clamp } from '@lib/num/clamp';

/** 図の縁と、ボタンとの間 [px] */
const EDGE = 6;
const GAP = 8;

export interface Box {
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

/** 図の左上から測った、ボタンの位置。狭い画面では図の外に並ぶボタンもあり、図に掛からないので、よける先に影響しない */
export function boxesOf(fig: HTMLElement, controls: readonly HTMLElement[]): Box[] {
  const { left, top } = fig.getBoundingClientRect();
  return controls.map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - left, y: r.top - top, w: r.width, h: r.height };
  });
}

/** 表示を p に置く。p がなければ隠す。below は、表示の高さのうち p より上に出す割合 */
export function putLabel(
  el: HTMLElement,
  p: { x: number; y: number } | null,
  below: number,
  others: readonly Box[],
  { width, height }: { width: number; height: number },
): void {
  el.hidden = !p;
  if (!p) return;
  const w = el.offsetWidth,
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
