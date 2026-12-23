/** はめる場所の目印と、指やマウスに最も近い場所 */
import type { Site } from './place';

export interface Spot extends Site {
  /** 目印の中心（画面の座標） */
  x: number;
  y: number;
  w: number;
  h: number;
}
const CLASS = { fill: 'fill', on: 'on', back: 'on', L: 'side', R: 'side', '^': 'sup' } as const;

/** 式の中の位置から、目印を置く所を求める */
export function measure(line: HTMLElement, list: readonly Site[], sum: boolean): Spot[] {
  const rect = (a: string, id: number): DOMRect | undefined =>
    line.querySelector(`[data-${a}="${id}"]`)?.getBoundingClientRect();
  const out: Spot[] = [];
  for (const s of list) {
    const sign = rect('id', s.id),
      r = s.k === 'L' || s.k === 'R' ? (rect('g', s.id) ?? sign) : sign;
    if (!r) continue;
    if (s.k === '^') out.push({ ...s, x: r.right + 10, y: r.y - 4, w: 19, h: 19 });
    else if (s.k === 'fill' || s.k === 'on' || s.k === 'back')
      out.push({ ...s, x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height });
    else {
      /* 掛け算の目印は記号の高さに、足し算の目印は項の高さにそろえる */
      const q = sum ? r : (sign ?? r);
      out.push({
        ...s,
        x: s.k === 'L' ? r.x - 1 : r.right + 1,
        y: q.y + q.height / 2,
        w: 5,
        h: Math.min(40, r.height),
      });
    }
  }
  return out;
}

export function showMarks(marks: HTMLElement, spots: readonly Spot[]): void {
  const o = marks.getBoundingClientRect();
  marks.innerHTML = spots
    .map(({ k, x, y, w, h }) => {
      const p = k === 'L' || k === 'R' || k === '^' ? 0 : 4;
      return `<i class="bo-m-${CLASS[k]}" style="left:${x - o.x - (w + p) / 2}px;top:${y - o.y - (h + p) / 2}px;width:${w + p}px;height:${h + p}px"></i>`;
    })
    .join('');
}

/** (x, y) に最も近い場所。max [px] より遠ければ null */
export function nearest(spots: readonly Spot[], x: number, y: number, max: number): Spot | null {
  let best: Spot | null = null,
    d0 = max;
  for (const s of spots) {
    let dx = Math.abs(x - s.x),
      dy = Math.abs(y - s.y);
    /* 面のある場所は、面までの距離で測る。包む・置き換える場所は、左右の掛け算と取り合うので狭くする */
    if (s.k === 'fill' || s.k === 'back') {
      dx = Math.max(0, dx - s.w * 0.5);
      dy = Math.max(0, dy - s.h * 0.5);
    } else if (s.k === 'on') {
      dx = Math.max(0, dx - s.w * 0.2);
      dy = Math.max(0, dy - s.h * 0.25);
    } else if (s.k !== '^') dy *= 0.6;
    const d = Math.hypot(dx, dy);
    if (d < d0) {
      d0 = d;
      best = s;
    }
  }
  return best;
}
