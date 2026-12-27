/**
 * 共有のメニュー（components/ShareMenu.astro の動作）。共有先のリンクと写す本文はビルド時に作り、
 * ここではコピーと端末の共有（navigator.share）を担当する。
 * 位置と閉じ方は title-pop.ts。initToolPage() とトップの scripts/home.ts が initShare() を呼ぶ
 */
import { bindTitlePop } from './title-pop';

export interface SharePage {
  /** ページ名とサイト名（<title> と同じ） */
  title: string;
  description: string;
  /** 公開先の URL（canonical と同じ） */
  url: string;
}

/** 「本文をコピー」で写す文 */
export const shareText = (p: SharePage): string => `${p.title}\n${p.description}\n${p.url}`;

/** 共有先のページ。各サービスのスクリプトは読まず、リンクだけを置く。LINE とはてなは、題と説明を共有するページの OGP から読む */
export function shareLinks(p: SharePage): { x: string; line: string; hatena: string } {
  /* 空白は %20 にする。+ のままだと、アプリで開いたときに + と出ることがある */
  const to = (base: string, q: Record<string, string>): string =>
    `${base}?${new URLSearchParams(q).toString().replaceAll('+', '%20')}`;
  return {
    x: to('https://x.com/intent/post', { text: p.title, url: p.url }),
    line: to('https://social-plugins.line.me/lineit/share', { url: p.url }),
    hatena: to('https://b.hatena.ne.jp/add', { mode: 'confirm', url: p.url }),
  };
}

/** コピーの結果を項目に出しておく時間 [ms] */
const DONE_MS = 1800;
/** 読み上げの欄を空にしてから書くまでの時間 [ms] */
const SAY_MS = 50;

export function initShare(): void {
  const pop = document.getElementById('shr'),
    btn = document.getElementById('shareBtn');
  if (!pop || !btn) return;

  bindTitlePop(pop, btn);

  /* 読み上げの欄は 2 つのコピーで共通。空にしてから書き、同じ文が続いても読み上げられるようにする */
  const status = pop.querySelector<HTMLElement>('[role="status"]');
  let sayTimer: ReturnType<typeof setTimeout> | undefined;
  const say = (msg: string): void => {
    if (!status) return;
    status.textContent = '';
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => {
      status.textContent = msg;
    }, SAY_MS);
  };
  for (const b of pop.querySelectorAll<HTMLElement>('[data-copy]')) {
    const label = b.querySelector<HTMLElement>('.shr-t');
    if (!label) continue;
    const name = label.textContent;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (msg: string): void => {
      label.textContent = msg;
      say(msg);
      clearTimeout(timer);
      timer = setTimeout(() => {
        label.textContent = name;
      }, DONE_MS);
    };
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(b.dataset.copy ?? '');
        show('コピーしました');
      } catch {
        show('コピーできませんでした。');
      }
    });
  }

  for (const a of pop.querySelectorAll('a')) a.addEventListener('click', () => pop.hidePopover());

  /* 端末の共有は、使えるブラウザだけに出す */
  const more = pop.querySelector<HTMLElement>('.shr-more');
  if (!more || typeof navigator.share !== 'function') return;
  more.hidden = false;
  more.querySelector('button')?.addEventListener('click', () => {
    pop.hidePopover();
    /* 共有をやめたときも例外になる。どちらも知らせない */
    navigator.share({ title: more.dataset.title, url: more.dataset.url }).catch(() => {});
  });
}
