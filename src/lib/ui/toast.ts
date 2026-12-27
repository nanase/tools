/**
 * 画面の下に短いメッセージを出し、2.6 秒たったら消す（components/Toast.astro、動きは site.css の .toast）。
 * 出ている間にもう一度呼ぶと、文言を差し替えて、消えるまでの時間を数え直す。
 * 置く先の要素（#toast）がページになければ例外にする
 */

import { $ } from './dom';

/** 出してから消すまで [ms] */
const SHOW_MS = 2600;

let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(msg: string): void {
  const t = $('#toast');
  t.textContent = msg;
  delete t.dataset.off;
  clearTimeout(timer);
  timer = setTimeout(() => {
    t.dataset.off = '';
  }, SHOW_MS);
}
