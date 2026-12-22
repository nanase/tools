/**
 * 見出しの共有メニュー（components/ShareMenu.astro の動作）。共有先のリンクと写す本文はビルド時に作り、
 * ここではコピー・端末の共有（navigator.share）・メニューの位置を受け持つ。
 * 開閉は popover 属性に任せる（メニューの外を押す・Esc で閉じる）。フォーカスが外へ移ったときも閉じる。initToolPage() が initShare() を呼ぶ
 */
import { fx, POP_IN } from '../ui/motion';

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
/** ボタンとメニューの間 [px] */
const GAP = 6;

export function initShare(): void {
  const pop = document.getElementById('shr'),
    btn = document.getElementById('shareBtn');
  if (!pop || !btn) return;

  /* 右端をボタンにそろえる。左にはみ出す狭い画面では、CSS が --shr-r を抑えて画面に収める（開く前は幅を測れない） */
  const place = (): void => {
    const r = btn.getBoundingClientRect();
    pop.style.top = `${r.bottom + GAP + scrollY}px`;
    pop.style.setProperty('--shr-r', `${document.documentElement.clientWidth - r.right - scrollX}px`);
  };
  let open = false;
  pop.addEventListener('beforetoggle', (e) => {
    open = (e as ToggleEvent).newState === 'open';
    if (open) place();
  });
  pop.addEventListener('toggle', () => {
    if (open) fx(pop, POP_IN, 160);
  });
  addEventListener('resize', () => {
    if (open) place();
  });
  /* Tab で通り過ぎたときと、キーでツールのメニューを開いたときに閉じる。最前面に出るので、残すと移った先を覆う */
  document.addEventListener('focusin', (e) => {
    const t = e.target as Node;
    if (open && !pop.contains(t) && !btn.contains(t)) pop.hidePopover();
  });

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
        show('コピーできませんでした');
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
