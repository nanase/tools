/** 長い式を、表示領域の幅に収まるまで縮める */
import { $, $$ } from '@lib/ui/dom';

const MIN = 8;

export function fitMath(root: HTMLElement, sel: string): void {
  for (const b of $$(sel, root)) {
    const m = $('math', b);
    m.style.fontSize = '';
    /* 添字と記号は字の大きさに比例して縮まないので、収まるまで測り直す */
    for (let i = 0; i < 4; i++) {
      const r = m.getBoundingClientRect(),
        w = Math.max(r.width, m.scrollWidth),
        room = b.getBoundingClientRect().right - r.left - 1,
        z = Number.parseFloat(getComputedStyle(m).fontSize);
      if (w <= room || room <= 0 || z <= MIN) break;
      m.style.fontSize = `${Math.max(MIN, Math.min(z - 0.5, (z * room) / w))}px`;
    }
  }
}
