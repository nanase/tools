/**
 * 残像: 1 コマの間に回った分を、いくつかの角度の姿の重ね合わせで表す。変速機のページの残像（tools/transmission/fig.ts の
 * spun）と同じ見え方を SVG で作る。姿ごとの重みの和を 1 にして足し合わせるので、動かない所は濃いまま、動く所だけがぼける
 */

import { svgEl } from '@lib/ui/dom';

/** 1 つの姿の角度と重み */
export interface Shot {
  at: number;
  weight: number;
}
/** 重ねる姿の数の上限 */
export const SHOTS = 8;
/** 最も濃い姿の重み。位置と形を読めるだけの濃さを残す */
const MAIN = 0.35;

/**
 * 角度 at まで、1 コマで moved だけ回ったときに重ねる姿（新しいものほど後ろで、重い）。角度の単位は period にそろえる。
 * period は同じ形に戻る角度、cycle はぼかしきるときに等分する角度、clock は時刻 [s]
 */
export function shots(at: number, moved: number, period: number, clock: number, cycle = period): Shot[] {
  const a = Math.abs(moved);
  if (a < period * 0.18) return [{ at, weight: 1 }];
  if (a >= period * 0.5) {
    /* 半分より多く回ると、止まったり逆に回ったりして見えるので、ぼかした姿の上に、回る向きへゆっくり流れる姿を重ねる */
    const n = SHOTS - 1;
    return [
      ...Array.from({ length: n }, (_, k) => ({ at: (k * cycle) / n, weight: (1 - MAIN) / n })),
      { at: (Math.sign(moved) * clock * period * 4) % cycle, weight: MAIN },
    ];
  }
  const n = Math.min(SHOTS, Math.ceil(a / (period * 0.06))),
    raw = Array.from({ length: n }, (_, k) => 0.25 + (0.75 * (k + 1)) / n),
    old = raw.slice(0, -1).reduce((s, w) => s + w, 0),
    main = Math.max(MAIN, 1 / (old + 1));
  return raw.map((w, k) => ({
    at: at - (moved * (n - 1 - k)) / n,
    weight: k === n - 1 ? main : (w / old) * (1 - main),
  }));
}

/** 重ねる姿の入れ物。姿は要るときに作り、使わない間は隠す */
export class Afterimage<T> {
  private readonly root: SVGGElement;
  private readonly layers: { g: SVGGElement; item: T }[] = [];
  constructor(
    parent: Element,
    private readonly make: (g: SVGGElement, index: number) => T,
  ) {
    this.root = svgEl<SVGGElement>('g', {}, parent);
  }
  show(list: readonly Shot[], draw: (item: T, at: number) => void): void {
    this.root.setAttribute('class', list.length > 1 ? 'en-after' : '');
    list.forEach(({ at, weight }, i) => {
      if (!this.layers[i]) {
        const g = svgEl<SVGGElement>('g', {}, this.root);
        this.layers[i] = { g, item: this.make(g, i) };
      }
      const { g, item } = this.layers[i];
      g.removeAttribute('display');
      g.setAttribute('opacity', weight.toFixed(4));
      draw(item, at);
    });
    for (const { g } of this.layers.slice(list.length)) g.setAttribute('display', 'none');
  }
}
