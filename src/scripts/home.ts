/**
 * トップの入口: 共通の動き、共有のメニュー、ツール一覧の絞り込みと目次、一覧とカードの切り替え（一覧はビルド時に HTML で出している）。
 * 一覧では行にマウスを乗せると、その行のカードを横に浮かべて図柄を動かす
 */

import { initShare } from '@lib/page/share';
import { initSite } from '@lib/page/site';
import { $, $$, foldKey } from '@lib/ui/dom';
import { FADE_IN, fx } from '@lib/ui/motion';
import { forget, store } from '@lib/ui/store';
import { drop, play } from './card-motion';
import { initToc } from './home-toc';

initSite();
initShare();

const q = $<HTMLInputElement>('#q'),
  box = $('#shelves'),
  grps = $$('#shelves .tgrp'),
  shelves = $$('#shelves section'),
  rows = $$<HTMLElement>('#shelves .unit'),
  views = $$<HTMLButtonElement>('#views [data-v]'),
  peek = $('#peek'),
  updateToc = initToc();

/* ---------- 絞り込み ---------- */
function render(): void {
  const ws = foldKey(q.value.trim()).split(/\s+/).filter(Boolean);
  let n = 0;
  /* 副のカテゴリに並べたカード（data-k がない）は、絞り込み中は出さない。件数にも入れない */
  for (const s of shelves) {
    let k = 0;
    for (const u of $$('.unit', s)) {
      const hit = ws.every((w) => u.dataset.k?.includes(w));
      u.hidden = !hit;
      if (!hit) continue;
      k++;
      if (u.dataset.k !== undefined) n++;
    }
    s.hidden = !k;
    $('.shelf-h .n', s).textContent = String(k);
  }
  for (const g of grps) g.hidden = !$$('section', g).some((s) => !s.hidden);
  $('#shelves .empty').hidden = n > 0;
  $('#count').textContent = String(n);
  hidePeek();
  updateToc();
}
q.addEventListener('input', render);

/* ---------- 一覧とカードの切り替え（既定は一覧。カードにしたときだけ保存し、描く前に index.astro が戻す） ---------- */
for (const b of views)
  b.addEventListener('click', () => {
    const v = b.dataset.v ?? 'list';
    if (v === box.dataset.view) return;
    box.dataset.view = v;
    for (const x of views) x.setAttribute('aria-pressed', String(x === b));
    if (v === 'list') forget('c:view');
    else store('c:view', v);
    hidePeek();
    updateToc();
  });

/* ---------- 一覧の行に浮かべるカード（マウスで指せる端末と、キーボードで行へ移ったとき） ---------- */
const FINE = matchMedia('(hover: hover) and (pointer: fine)');
let shown: { row: HTMLElement; svg: SVGSVGElement | null } | undefined;

function showPeek(row: HTMLElement): void {
  if (box.dataset.view !== 'list') return;
  hidePeek();
  /* 複製はリンクにしない（読み上げとキーボードは元の行で足りる） */
  const card = row.cloneNode(true) as HTMLElement;
  card.removeAttribute('href');
  card.removeAttribute('data-k');
  peek.replaceChildren(card);
  peek.hidden = false;
  place(row);
  const svg = card.querySelector<SVGSVGElement>('svg[data-art]');
  if (svg) play(svg);
  shown = { row, svg };
  fx(peek, FADE_IN, 120);
}

function hidePeek(): void {
  if (!shown) return;
  if (shown.svg) drop(shown.svg);
  shown = undefined;
  peek.hidden = true;
  peek.replaceChildren();
}

/**
 * 行の右に置く。右がはみ出すときは左に置く。左右どちらにも入らない（画面が狭く行が横に広い）ときは
 * 行の下（入らなければ上）に置き、左右は画面の中に収める。上下は上部バーと画面の下端の間に収める
 */
function place(row: HTMLElement): void {
  const r = row.getBoundingClientRect(),
    o = (peek.offsetParent ?? document.body).getBoundingClientRect(),
    vw = document.documentElement.clientWidth,
    top = $('.rail').getBoundingClientRect().bottom + 8,
    bottom = innerHeight - 8,
    w = peek.offsetWidth,
    h = peek.offsetHeight,
    gap = 12,
    edge = 8,
    clampY = (y: number) => Math.max(top, Math.min(y, bottom - h));
  let x: number, y: number;
  if (r.right + gap + w <= vw - edge) {
    x = r.right + gap;
    y = clampY(r.top + (r.height - h) / 2);
  } else if (r.left - gap - w >= edge) {
    x = r.left - gap - w;
    y = clampY(r.top + (r.height - h) / 2);
  } else {
    x = Math.max(edge, Math.min(r.left, vw - edge - w));
    const below = r.bottom + gap / 2,
      above = r.top - gap / 2 - h;
    y = below + h <= bottom || above < top ? clampY(below) : above;
  }
  peek.style.left = `${x - o.left}px`;
  peek.style.top = `${y - o.top}px`;
}

for (const row of rows) {
  row.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' && FINE.matches) showPeek(row);
  });
  row.addEventListener('pointerleave', () => {
    if (shown?.row === row) hidePeek();
  });
  row.addEventListener('focus', () => {
    if (row.matches(':focus-visible')) showPeek(row);
  });
  row.addEventListener('blur', () => {
    if (shown?.row === row) hidePeek();
  });
}
