/**
 * トップの目次（src/pages/index.astro の #toc）。
 * 表示している大分類に印を付け、その中のカテゴリだけを開く。押すと、その大分類かカテゴリの先頭へスクロールする。
 * 幅 900 px 未満では大分類のボタンだけを画面の上端に横に並べる（styles/home.css）
 */
import { $, $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';

/** 見出しがこの高さ [px] だけ目次の線を越えていなくても、その大分類を表示中とみなす */
const AHEAD = 40;

/** 目次を動かし始める。戻り値は、絞り込みの結果に合わせて件数と押せるボタンを直す関数 */
export function initToc(): () => void {
  const toc = $('#toc'),
    grps = $$('#shelves .tgrp'),
    items = $$('.toc-g', toc),
    secs = $$('#shelves section'),
    cats = $$<HTMLButtonElement>('.toc-c', toc),
    btns = items.map((x) => $<HTMLButtonElement>('.toc-b', x));
  /** 表示中の大分類。絞り込みでどこにも当たらなければ -1 */
  let cur = 0;
  /** 押した大分類。末尾の短い大分類は先頭まで送れないので、次に自分でスクロールするまでは位置によらず表示中とみなす */
  let pin = -1;

  /** 表示中のボタンを、目次の中で見える位置に置く（ページはスクロールしない） */
  const reveal = (el: HTMLElement) => {
    const a = toc.getBoundingClientRect(),
      b = el.getBoundingClientRect();
    if (toc.scrollWidth > toc.clientWidth) toc.scrollLeft += b.left - a.left - (toc.clientWidth - b.width) / 2;
    if (b.top < a.top || b.bottom > a.bottom) toc.scrollTop += b.top - a.top;
  };
  const mark = (i: number) => {
    if (i === cur) return;
    cur = i;
    items.forEach((x, j) => {
      x.classList.toggle('on', j === i);
      if (j === i) btns[j].setAttribute('aria-current', 'true');
      else btns[j].removeAttribute('aria-current');
    });
    if (i >= 0) reveal(btns[i]);
  };
  const spy = () => {
    if (pin >= 0) return mark(pin);
    const shown = grps.flatMap((g, i) => (g.hidden ? [] : [i])),
      doc = document.documentElement;
    /* 見出しの上端がこの線を越えた、最後の大分類。1 番下まで来たら最後の大分類 */
    const end = scrollY > 0 && scrollY + innerHeight >= doc.scrollHeight - 2;
    const past = (i: number) => {
      const s = getComputedStyle(grps[i]);
      return grps[i].getBoundingClientRect().top <= Number.parseFloat(s.scrollMarginTop) + AHEAD;
    };
    mark((end ? shown.at(-1) : shown.findLast(past)) ?? shown[0] ?? -1);
  };
  const go = (i: number, to: HTMLElement) => {
    pin = i;
    mark(i);
    to.scrollIntoView({ behavior: RM.matches ? 'auto' : 'smooth', block: 'start' });
  };
  btns.forEach((b, i) => {
    b.addEventListener('click', () => {
      go(i, grps[i]);
      /* 大分類の中のカテゴリを目次に出さない幅では、読み上げの位置も見出しへ移す */
      if (!cats.some((c) => c.offsetParent)) $('.tgrp-h', grps[i]).focus({ preventScroll: true });
    });
  });
  cats.forEach((b, i) => {
    b.addEventListener('click', () => {
      go(
        items.findIndex((x) => x.contains(b)),
        secs[i],
      );
      $('.shelf-h', secs[i]).focus({ preventScroll: true });
    });
  });
  const unpin = () => {
    pin = -1;
  };
  for (const e of ['wheel', 'touchmove', 'pointerdown', 'keydown'])
    addEventListener(e, unpin, { passive: true, capture: true });
  addEventListener('scroll', spy, { passive: true });
  addEventListener('resize', spy);
  spy();

  return () => {
    unpin();
    grps.forEach((g, i) => {
      btns[i].disabled = g.hidden === true;
    });
    secs.forEach((s, i) => {
      cats[i].disabled = s.hidden === true;
      $('.n', cats[i]).textContent = $('.shelf-h .n', s).textContent;
    });
    spy();
  };
}
