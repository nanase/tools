/** 図の中の名前。指す点から左右へ引き出し線を伸ばして置く */
import { $$ } from '@lib/ui/dom';
import { type Cam, toScreen } from './camera';
import { CEIL, type Jar, radiusAt } from './shapes';

/** 名前と、指す物 */
export const LABELS = [
  ['手水鉢', 'basin'],
  ['柄杓', 'ladle'],
  ['かめ', 'jar'],
  ['しずくの落ちる穴', 'hole'],
  ['排水管', 'pipe'],
  ['溜まった水', 'water'],
  ['地上へ出る音', 'out'],
] as const;
type Key = (typeof LABELS)[number][1] | 'air';

export interface LabelState {
  /** 幅の狭い画面 */
  small: boolean;
  /** かめに寄っている */
  near: boolean;
  /** 形を変えている */
  editing: boolean;
  /** 空気の圧力を出している */
  air: boolean;
  /** 柄杓で注いでいる */
  pouring: boolean;
}

export class Labels {
  private readonly els: { el: HTMLElement; key: Key }[];
  constructor(root: HTMLElement) {
    this.els = $$('.sk-lb', root).map((el) => ({ el, key: el.dataset.k as Key }));
  }

  private hidden(k: Key, s: LabelState): boolean {
    if ((k === 'air' || k === 'out') && !s.air) return true;
    if (k === 'ladle' && s.pouring) return true;
    if (s.small && (k === 'pipe' || k === 'ladle' || k === 'out')) return true;
    return s.near && k !== 'air';
  }

  /** covers は、重なる名前を隠す部品（拡大図とグラフ） */
  place(c: Cam, jar: Jar, w: number, h: number, s: LabelState, covers: readonly HTMLElement[]): void {
    const y0 = CEIL - jar.h,
      r = (y: number): number => radiusAt(jar.curve, y / jar.h) * jar.a,
      /* 指す点 [cm] と、名前を置く側（1 で右、−1 で左） */
      pos: Record<Key, [x: number, y: number, side: 1 | -1]> = {
        basin: s.small ? [28, 8, -1] : [38, 9, 1],
        ladle: [24, 20.4, -1],
        jar: [r(jar.h * 0.45) + 0.6, y0 + jar.h * 0.45, 1],
        out: [-9, 9, -1],
        air: [r(jar.h * 0.74) * (s.small ? 0.92 : 0.6), y0 + jar.h * 0.74, 1],
        hole: [0.6, CEIL + 2.6, 1],
        pipe: [-r(jar.w) - 9, y0 + jar.w + 0.4, -1],
        water: [r(jar.w * 0.5) * 0.8, y0 + jar.w * 0.5, 1],
      },
      right = toScreen(c, jar.a + 11, CEIL - jar.h / 2, w, h)[0],
      boxes = s.small ? [] : covers.filter((e) => !e.hidden).map((e) => e.getBoundingClientRect());
    for (const { el, key } of this.els) {
      const [x, y, side] = pos[key],
        [px, py] = toScreen(c, x, y, w, h),
        /* かめの中の名前は、かめの外まで線を引き出す */
        inside = key === 'jar' || key === 'water' || (key === 'air' && !s.small),
        line = Math.max(14, inside ? right - px : key === 'hole' ? 60 : key === 'air' ? 14 : 26);
      el.hidden = this.hidden(key, s);
      if (el.hidden) continue;
      /* 狭い画面で寄っているときは、図の下の隅に凡例として置く */
      el.classList.toggle('sk-fix', key === 'air' && s.small && s.editing);
      el.classList.toggle('sk-lt', side < 0);
      el.style.setProperty('--l', `${line}px`);
      el.style.transform = `translate(${px}px,${py}px) translate(${side < 0 ? '-100%' : '0'},-50%) translateX(${side * line}px)`;
      if (!boxes.length) continue;
      const b = el.getBoundingClientRect();
      if (boxes.some((q) => b.right > q.left - 4 && b.left < q.right + 4 && b.bottom > q.top - 4)) el.hidden = true;
    }
  }
}
