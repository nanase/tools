/** バンドの楽器の絵。bake/bake.ts が立体を計算して描いた画像を、メンバーと音色に合わせて出す */
import { BREAKPOINTS, widthQuery } from '@lib/ui/breakpoints';
import { ICON } from './icons';

const urls = import.meta.glob<string>('./bake/*.webp', { query: '?url', import: 'default', eager: true });
/** 絵の名前: 音色のある鍵盤とギターは音色の id、ほかはメンバーの id */
export type ArtId = Exclude<keyof typeof ICON, 'ebass'> | 'bass';
/** 楽器を大きく置く画面の幅（style.css のカードの並びと同じ） */
const WIDE = '--min-1100';
const url = (id: ArtId, size: 's' | 'l'): string => urls[`./bake/${id}-${size}.webp`];

/** 画像を先に読む（音色のメニューを開いたとき） */
export function preload(ids: readonly ArtId[]): void {
  const size = widthQuery(WIDE).matches ? 'l' : 's';
  for (const id of ids) new Image().src = url(id, size);
}
/**
 * el に楽器の絵を出す。読み終わるまでは、同じ楽器の線画のアイコンを出しておく。
 * 前の楽器の絵が残ったり、空白になったりしないようにするため
 */
export function showArt(el: HTMLElement, id: ArtId): void {
  if (el.dataset.art === id) return;
  el.dataset.art = id;
  el.classList.remove('cp-ok');
  el.innerHTML = `${ICON[id === 'bass' ? 'ebass' : id]}<picture><source media="${BREAKPOINTS[WIDE]}" srcset="${url(id, 'l')}"><img src="${url(id, 's')}" alt="" draggable="false"></picture>`;
  const img = el.querySelector('img');
  if (!img) return;
  img.onload = () => {
    if (img.isConnected) el.classList.add('cp-ok');
  };
  /* 読めなかったら、次に呼ばれたときに読み直す */
  img.onerror = () => {
    if (img.isConnected) delete el.dataset.art;
  };
}
