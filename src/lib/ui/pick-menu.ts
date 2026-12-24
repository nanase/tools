/**
 * 押したときだけ開く選択のメニュー（components/PickMenu.astro）。項目の 1 つを aria-checked で選ぶ。
 * 矢印・Home・End で移り（hidden の項目は飛ばす）、Esc か外を押すと閉じる。選んだ値の保存とボタンの文字は、ページが決める
 */
export interface PickItem<V extends string = string> {
  v: V;
  name: string;
  /** 名前の下の 1 行の説明 */
  note: string;
  /** 名前の右の断り */
  tag?: string;
}

export class PickMenu<V extends string = string> {
  readonly btn: HTMLButtonElement;
  private readonly list: HTMLElement;
  private readonly items: HTMLButtonElement[];

  /** @param onPick 項目を押したときに呼ぶ（選んでいる項目を押したときも。set では呼ばない） */
  constructor(
    private readonly root: HTMLElement,
    onPick: (v: V) => void,
  ) {
    this.btn = root.querySelector('.pk-b') as HTMLButtonElement;
    this.list = root.querySelector('.pk-l') as HTMLElement;
    this.items = [...this.list.querySelectorAll('button')];
    this.btn.addEventListener('click', () => this.toggle(!this.open));
    this.list.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button');
      if (!b) return;
      this.toggle(false, true);
      onPick(b.dataset.v as V);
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
    const items = this.items.filter((b) => !b.hidden),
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

  /** 選んでいる項目を変える。on なら、ふだんと違う値を選んでいることをボタンの色で示す */
  set(v: V, on = false): void {
    for (const b of this.items) b.setAttribute('aria-checked', String(b.dataset.v === v));
    this.root.classList.toggle('pk-on', on);
  }
}
