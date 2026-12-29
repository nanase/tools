/** 「叩いた管の部分音」のパネル: 部分音ごとの形・高さ・大きさと、鳴らす部分音の選択 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { noteName } from '@lib/music/note';
import { $, $$, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { isCore, kana, LO, tubes } from './chimes';
import { barOf, drawRow, SHOWN } from './shapes';
import { level, type Partial } from './tone';
import { pitchOf } from './tube';

/** 鳴っている管。off は止め始めた時刻 [s] */
export interface Ring {
  t: number;
  ps: readonly Partial[];
  off: number;
}
/** 止めた管の揺れが消える速さ [1/s] */
const DAMP = 9;
/** 止め始めてから残っている揺れの割合 */
export const left = (r: Ring, now: number): number => (now > r.off ? Math.exp(-(now - r.off) * DAMP) : 1);

export class PartsPanel {
  private readonly rows = $$('#tbl-parts li').map((li, i) => ({
    k: SHOWN[i],
    hz: $('b', li),
    cv: $<HTMLCanvasElement>('canvas', li),
    meter: $('i', li),
    btn: $<HTMLButtonElement>('button', li),
  }));
  private readonly sets = $$<HTMLButtonElement>('#tbl-set button');
  /** @param onMask 鳴らす部分音の組が替わった */
  constructor(
    private mask: number,
    onMask: (mask: number) => void,
  ) {
    const set = (v: number): void => {
      this.mask = v;
      this.press();
      onMask(v);
    };
    for (const { k, btn } of this.rows) btn.addEventListener('click', () => set(this.mask ^ (1 << k)));
    for (const b of this.sets) b.addEventListener('click', () => set(Number(b.dataset.v)));
    this.press();
  }
  private press(): void {
    for (const { k, btn } of this.rows) btn.setAttribute('aria-pressed', String(((this.mask >> k) & 1) === 1));
    for (const b of this.sets) b.setAttribute('aria-pressed', String(Number(b.dataset.v) === this.mask));
  }
  /** 管 i の名前と高さを書く */
  show(i: number): void {
    const t = tubes[i],
      n = LO + i;
    setText('#tbl-name', kana(n));
    setText('#tbl-abc', noteName(n));
    setText('#tbl-len', `長さ ${(t.L * 100).toFixed(1)} cm`);
    setText('#tbl-hz', pitchOf(t).toFixed(0));
    for (const { k, hz } of this.rows) setText(hz, t.modes[k].f.toFixed(0));
  }
  draw(i: number, r: Ring | undefined, now: number): void {
    const style = getComputedStyle(document.documentElement),
      core = style.getPropertyValue('--ch1').trim(),
      ink = style.getPropertyValue('--ink-2').trim(),
      dpr = pixelRatio(2);
    for (const { k, cv, meter } of this.rows) {
      const on = ((this.mask >> k) & 1) === 1,
        w = cv.clientWidth,
        h = cv.clientHeight,
        c = fitContext(cv, w, h, dpr),
        phase = r && !RM.matches ? now * (3 + k * 2.2) : 0;
      if (c) drawRow(c, w, h, tubes[i], k, { phase, color: isCore(k) ? core : ink, dim: !on });
      const db = r && on ? level(r.ps[k], now - r.t) + 20 * Math.log10(left(r, now)) : -200;
      meter.style.setProperty('--v', `${100 * barOf(db)}%`);
    }
  }
}
