/** 比較で開く、写真が並ぶページ。届いた分だけ画像を上から見せる */
import { ANIMALS, animalSvg } from './animals';
import type { Load, Res } from './sim';

const N = ANIMALS.length;
export class Photos {
  private readonly images: { el: HTMLElement; res: Res; last: string }[];
  constructor(
    private readonly root: HTMLElement,
    res: readonly Res[],
    title: string,
  ) {
    const im = res.filter((r) => r.kind === 'img');
    /* 同じ絵の 2 枚目は左右を反転する */
    root.innerHTML = `<div class="htp-ph-h">${title}</div><div class="htp-ph-g">${im
      .map(
        (_, i) =>
          `<div class="htp-ph-i"${i % (N * 2) >= N ? ' style="transform:scaleX(-1)"' : ''}>${animalSvg(ANIMALS[i % N].k)}</div>`,
      )
      .join('')}</div>`;
    this.images = [...root.querySelectorAll<HTMLElement>('.htp-ph-i')].map((el, i) => ({
      el: el.firstElementChild as HTMLElement,
      res: im[i],
      last: '',
    }));
    this.show(null);
  }
  show(l: Load | null): void {
    this.root.classList.toggle('htp-ph-off', !l?.paint || l.now < l.paint);
    for (const q of this.images) {
      const t = l?.tr[q.res.i],
        f = !t ? 0 : t.done >= 0 ? 1 : Math.min(1, t.use / t.size),
        v = f >= 1 ? 'none' : `inset(0 0 ${Math.round((1 - f) * 100)}% 0)`;
      if (q.last === v) continue;
      q.last = v;
      q.el.style.clipPath = v;
    }
  }
}
