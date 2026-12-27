/**
 * FMシンセサイザのページのサイドバーの横の開閉。
 * 広い画面ではサイドバーを横に開閉する。閉じるときは横に縮めてから縦のバーを伸ばし、開くときはバーを縮めてから横に広げる。
 * 共通の開閉（lib/page/tool-page.ts。高さだけを動かす）より先にパネルで受けて止める。狭い画面では共通の開閉に任せる
 */

import { widthQuery } from '@lib/ui/breakpoints';
import { $ } from '@lib/ui/dom';
import { forget, store } from '@lib/ui/store';

/** sideTitle はサイドバーの見出し（#hd-side） */
export function foldSide(sideTitle: HTMLElement): void {
  const WIDE = widthQuery('--pc'),
    RM = matchMedia('(prefers-reduced-motion:reduce)'),
    pnl = $('.a-side'),
    inner = $('.fy-side'),
    /** 横に動かす間、見出しを残して右と下の外を切る */
    CLIP = 'inset(-20px 0 0 -20px)',
    /** .fy-body の列の幅の transition と同じ長さ [ms] */
    SLIDE = 260,
    wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms)),
    setOpen = (open: boolean) => {
      pnl.classList.toggle('shut', !open);
      sideTitle.setAttribute('aria-expanded', String(open));
      if (open) forget('o:hd-side');
      else store('o:hd-side', false);
    },
    /** 高さを h0 から h1 へ動かす */
    grow = (h0: number, h1: number, ms: number) =>
      pnl.animate(
        [
          { height: `${h0}px`, clipPath: 'inset(-20px -20px 0 -20px)' },
          { height: `${h1}px`, clipPath: 'inset(-20px -20px 0 -20px)' },
        ],
        { duration: ms, easing: 'ease' },
      ).finished,
    clear = () => {
      for (const p of ['height', 'align-self', 'clip-path']) pnl.style.removeProperty(p);
      inner.style.removeProperty('width');
    };
  pnl.addEventListener(
    'click',
    (e) => {
      if (!WIDE.matches || !(e.target as Element).closest('.fold')) return;
      e.stopPropagation();
      if (pnl.dataset.busy) return;
      const open = pnl.classList.contains('shut');
      if (RM.matches) {
        setOpen(open);
        return;
      }
      pnl.dataset.busy = '1';
      void (open ? slideOpen() : slideShut()).finally(() => {
        clear();
        delete pnl.dataset.busy;
      });
    },
    true,
  );
  /** 閉じる: 中を見せたまま横に縮め、バーにしてから下へ伸ばす */
  async function slideShut(): Promise<void> {
    const h0 = pnl.offsetHeight;
    inner.style.width = `${inner.offsetWidth}px`;
    pnl.style.height = `${h0}px`;
    pnl.style.clipPath = CLIP;
    pnl.style.alignSelf = 'start';
    /* バーと同じ幅の列（style.css の :has）へ、列の幅の transition で縮める */
    pnl.classList.add('fy-sliding');
    await wait(SLIDE);
    pnl.classList.remove('fy-sliding');
    setOpen(false);
    pnl.style.removeProperty('clip-path');
    pnl.style.removeProperty('align-self');
    pnl.style.removeProperty('height');
    const h1 = pnl.offsetHeight;
    await grow(h0, h1, 260);
  }
  /** 開く: バーを開いたときの高さまで縮め、中を見せて横に広げる */
  async function slideOpen(): Promise<void> {
    const body = $('.fy-body'),
      h0 = pnl.offsetHeight;
    /* 開いたときの高さと中の幅を、列の幅の transition を止めて測る */
    body.style.transition = 'none';
    pnl.classList.remove('shut');
    const h1 = pnl.offsetHeight,
      w1 = inner.offsetWidth;
    pnl.classList.add('shut');
    void pnl.offsetHeight;
    body.style.removeProperty('transition');
    pnl.style.alignSelf = 'start';
    await grow(h0, h1, 200);
    pnl.style.height = `${h1}px`;
    inner.style.width = `${w1}px`;
    pnl.style.clipPath = CLIP;
    setOpen(true);
    await wait(SLIDE);
  }
}
