/**
 * 地図の上の小窓: 曲の調（移調）と曲の選択（サンプル・保存した進行・新規）を開け閉めする
 */

import { $ } from '@lib/ui/dom';
import { changed, transpose } from './edit';
import { remember, S } from './state';
import { KEY_NAMES, type Key, md } from './theory';
import { chipRow, keyBtn, mapCv } from './view';

export const keyPop = $('#cp-keypop');
export const songBtn = $<HTMLButtonElement>('#cp-songb');
export const songPop = $('#cp-songpop');
function renderKeyPop(): void {
  const k = S.song.key;
  keyPop.innerHTML = `${chipRow(
    '主音',
    'kt',
    KEY_NAMES.map((n, i) => [i, n]),
    k.t,
  )}${chipRow(
    '種類',
    'km',
    [
      ['maj', 'メジャー'],
      ['min', 'マイナー'],
    ],
    k.m,
  )}<p class="cp-en">主音を変えるとすべての和音が同じ幅だけ移る（移調）</p>`;
}
/** 地図の上の小窓（調・曲）をどちらも閉じる。閉じたら true */
export function closePops(): boolean {
  if (keyPop.hidden && songPop.hidden) return false;
  popOpen(keyBtn, keyPop, false);
  popOpen(songBtn, songPop, false);
  return true;
}
/* 小窓の外を押したら閉じる */
document.addEventListener('pointerdown', (ev) => {
  const t = ev.target as Element;
  if (t.closest('#cp-keypop, #cp-songpop, #cp-key, #cp-songb')) return;
  if (t !== mapCv) closePops();
});
/** 地図の上の小窓（調・曲）を開け閉めする。開くときはもう一方を閉じる */
export function popOpen(btn: HTMLElement, pop: HTMLElement, open: boolean): void {
  pop.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
}
keyBtn.addEventListener('click', () => {
  if (S.M) return;
  const open = keyPop.hidden === true;
  popOpen(keyBtn, keyPop, open);
  if (open) {
    popOpen(songBtn, songPop, false);
    renderKeyPop();
  }
});
keyPop.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest<HTMLElement>('[data-a]');
  if (!b) return;
  remember();
  if (b.dataset.a === 'kt') transpose(md(Number(b.dataset.v) - S.song.key.t));
  else S.song.key = { ...S.song.key, m: b.dataset.v as Key['m'] };
  renderKeyPop();
  changed();
});

songBtn.addEventListener('click', () => {
  const open = songPop.hidden === true;
  popOpen(songBtn, songPop, open);
  if (open) {
    popOpen(keyBtn, keyPop, false);
    /* 今の曲のサンプルを押した形にする */
    for (const b of songPop.querySelectorAll<HTMLElement>('#cp-samples [data-s]'))
      b.setAttribute('aria-pressed', String(b.textContent === S.song.name));
  }
});
