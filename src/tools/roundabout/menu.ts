/** 押したときだけ開く「もしも」のメニュー。矢印・Home・End で移り、Esc か外を押すと閉じる */
import type { Rule } from './driving';
import { whatIf } from './whatif';

export class Menu {
  private readonly items: HTMLButtonElement[];

  constructor(
    private readonly root: HTMLElement,
    private readonly btn: HTMLButtonElement,
    private readonly list: HTMLElement,
    onPick: (rule: Rule) => void,
  ) {
    this.items = [...list.querySelectorAll('button')];
    btn.addEventListener('click', () => this.toggle(!this.open));
    list.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!b) return;
      this.toggle(false, true);
      onPick(b.dataset.v as Rule);
    });
    document.addEventListener('pointerdown', (e) => {
      if (this.open && !root.contains(e.target as Node)) this.toggle(false);
    });
    root.addEventListener('focusout', (e) => {
      if (e.relatedTarget && !root.contains(e.relatedTarget as Node)) this.toggle(false);
    });
    root.addEventListener('keydown', (e) => this.key(e));
  }

  get open(): boolean {
    return !this.list.hidden;
  }

  /** 開閉する。閉じるときに back なら、ボタンへフォーカスを戻す */
  private toggle(open: boolean, back = false): void {
    this.list.hidden = !open;
    this.btn.setAttribute('aria-expanded', String(open));
    if (open)
      (this.items.find((b) => b.getAttribute('aria-checked') === 'true') ?? this.items[0]).focus({
        preventScroll: true,
      });
    else if (back) this.btn.focus({ preventScroll: true });
  }

  private key(e: KeyboardEvent): void {
    const { items } = this,
      i = items.indexOf(document.activeElement as HTMLButtonElement),
      go = (n: number): void => items[(n + items.length) % items.length].focus();
    if (!this.open) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      this.toggle(true);
    } else if (e.key === 'Escape') this.toggle(false, true);
    else if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(-1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  set(rule: Rule): void {
    for (const b of this.items) b.setAttribute('aria-checked', String(b.dataset.v === rule));
    this.btn.textContent = `もしも：${whatIf(rule).name}`;
    this.root.classList.toggle('rab-on', rule !== 'none');
  }
}
