/** 舞台に並ぶ扉。並べ方の計算と、扉 1 枚ずつの見た目 */
import { $, $$ } from '@lib/ui/dom';

/** 扉の高さは幅の何倍か */
const TALL = 1.9;
/** 扉の幅の上限と、扉の下の名札の高さ [px] */
const MAX_W = 150,
  TAG_H = 24;
/** これより多いと、名札を出さずに枠線の色だけで示す */
const TAGGED = 12;

export interface Layout {
  cols: number;
  /** 扉の幅 [px] */
  w: number;
  /** 扉の左右と上下の間隔 [px] */
  gx: number;
  gy: number;
  many: boolean;
}
/** n 枚の扉が幅 W・高さ H に最も大きく収まる並べ方 */
export function arrange(n: number, W: number, H: number): Layout {
  const many = n > TAGGED,
    tag = many ? 0 : TAG_H,
    GX = 0.2,
    GY = many ? 0.2 : 0.12;
  let w = 0,
    cols = 1;
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c),
      fit = Math.min(W / (c + (c - 1) * GX), (H - r * tag) / (r * TALL + (r - 1) * GY));
    if (fit > w) {
      w = fit;
      cols = c;
    }
  }
  w = Math.min(w, MAX_W);
  return { cols, w, gx: w * GX, gy: w * GY + tag, many };
}

/** 扉に付けるマーク: first 最初に選んだ、to 変える先、win 当たり、bad 司会者が開けた当たり、dim 目立たせない */
export type Mark = 'first' | 'to' | 'win' | 'bad' | 'dim';

export class Doors {
  private list: HTMLButtonElement[] = [];

  constructor(
    private readonly box: HTMLElement,
    onPick: (i: number) => void,
  ) {
    box.addEventListener('click', (e) => {
      const i = this.list.indexOf((e.target as Element).closest('button') as HTMLButtonElement);
      if (i >= 0) onPick(i);
    });
    new ResizeObserver(() => this.fitDoors()).observe(box);
  }

  get count(): number {
    return this.list.length;
  }
  /** 扉を n 枚にする */
  build(n: number): void {
    this.box.innerHTML = Array.from(
      { length: n },
      (_, i) =>
        `<button type="button" class="mh-d"><span class="mh-fr"></span><span class="mh-leaf"><span>${i + 1}</span></span></button>`,
    ).join('');
    this.list = $$<HTMLButtonElement>('button', this.box);
    this.fitDoors();
  }
  /** すべての扉を閉じ、マークを消す。閉まる扉の奥に答えが見えないよう、中の絵は先に消す */
  close(): void {
    this.list.forEach((d, i) => {
      $('.mh-fr', d).textContent = '';
      d.className = 'mh-d';
      d.disabled = false;
      d.setAttribute('aria-label', `扉 ${i + 1}`);
    });
  }
  open(i: number, car: boolean): void {
    const d = this.list[i];
    if (this.isOpen(i)) return;
    $('.mh-fr', d).innerHTML = `<svg aria-hidden="true"><use href="#mh-${car ? 'car' : 'goat'}"/></svg>`;
    d.classList.add('mh-on');
    d.setAttribute('aria-label', `扉 ${i + 1}、${car ? '当たり' : 'はずれ'}`);
  }
  isOpen(i: number): boolean {
    return this.list[i].classList.contains('mh-on');
  }
  mark(i: number, m: Mark): void {
    this.list[i].classList.add(`mh-${m}`);
  }
  /** can が真になる扉だけを選べるようにする */
  allow(can: (i: number) => boolean): void {
    this.list.forEach((d, i) => {
      d.disabled = !can(i);
    });
  }

  private fitDoors(): void {
    if (!this.list.length) return;
    const { box } = this,
      s = getComputedStyle(box),
      px = (v: string): number => Number.parseFloat(v),
      { cols, w, gx, gy, many } = arrange(
        this.list.length,
        box.clientWidth - px(s.paddingLeft) - px(s.paddingRight),
        box.clientHeight - px(s.paddingTop) - px(s.paddingBottom),
      );
    box.style.setProperty('--mh-cols', String(cols));
    box.style.setProperty('--mh-w', `${w}px`);
    box.style.setProperty('--mh-gx', `${gx}px`);
    box.style.setProperty('--mh-gy', `${gy}px`);
    /* 2 段以上では、いちばん下の名札が切れないよう、名札の分だけ上に寄せる */
    box.style.setProperty('--mh-up', `${!many && this.list.length > cols ? TAG_H / 2 : 0}px`);
    box.classList.toggle('mh-many', many);
  }
}
