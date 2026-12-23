/**
 * 見出しの右端のボタン（トップの共有は絞り込み欄の右）で開くポップアップ（共有のメニューとリセットの確認）の、位置と閉じ方。
 * 開閉は popover 属性に任せる（外を押す・Esc で閉じる）。フォーカスが外へ移ったときも閉じる。見た目は site.css の .tpop
 */
import { fx, POP_IN } from '../ui/motion';

/** ボタンとポップアップの間 [px] */
const GAP = 6;

export function bindTitlePop(pop: HTMLElement, btn: HTMLElement): void {
  /* 右端をボタンにそろえる。左にはみ出す狭い画面では、CSS が --tp-r を抑えて画面に収める（開く前は幅を測れない） */
  const place = (): void => {
    const r = btn.getBoundingClientRect();
    pop.style.top = `${r.bottom + GAP + scrollY}px`;
    pop.style.setProperty('--tp-r', `${document.documentElement.clientWidth - r.right - scrollX}px`);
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
}
