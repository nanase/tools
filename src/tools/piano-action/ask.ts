/**
 * 指している整調の行を決める。マウスで指している行、キーボードで選んでいる行、タッチで選んだ行の順に使う。
 * タッチの行は、指を離しても残す（狭い画面では、行を押したときに図が画面の外にあることが多い）
 */
import type { RegKey } from './params';

export class AskRow {
  private over: RegKey | null = null;
  private touched: RegKey | null = null;
  private cur: RegKey | null = null;
  private touching = false;
  private readonly rows: HTMLElement[];

  constructor(
    private readonly box: HTMLElement,
    private readonly onChange: (k: RegKey | null) => void,
  ) {
    this.rows = [...box.querySelectorAll<HTMLElement>('.prow')];
    /* 指の動きで届くマウスのイベントは数えない */
    box.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      this.over = this.rowOf(e.target);
      this.sync();
    });
    box.addEventListener('pointerleave', () => {
      this.over = null;
      this.sync();
    });
    box.addEventListener('focusin', () => this.sync());
    box.addEventListener('focusout', () => requestAnimationFrame(() => this.sync()));
    addEventListener(
      'pointerdown',
      (e) => {
        this.touching = e.pointerType === 'touch';
      },
      true,
    );
    /* 縦のスクロールでは click が届かないので、行は替わらない */
    box.addEventListener('click', (e) => {
      if (!this.touching) return;
      const k = this.rowOf(e.target),
        name = !!(e.target as Element).closest('.c-name');
      if (k) this.touch(name && k === this.touched ? null : k);
    });
  }
  private rowOf(t: EventTarget | null): RegKey | null {
    return ((t as Element | null)?.closest<HTMLElement>('.prow')?.id.slice(2) as RegKey | undefined) ?? null;
  }
  private touch(k: RegKey | null): void {
    this.touched = k;
    this.sync();
  }
  /** 行 k の値が変わった。タッチで動かしたときは、その行を選ぶ */
  changed(k: RegKey): void {
    if (this.touching) this.touch(k);
  }
  /** タッチで選んだ行を外す */
  clear(): void {
    this.touch(null);
  }
  private sync(): void {
    const k = this.over ?? this.rowOf(this.box.querySelector(':focus-visible')) ?? this.touched;
    if (k === this.cur) return;
    this.cur = k;
    for (const r of this.rows) r.classList.toggle('pa-hi', this.rowOf(r) === k);
    this.onChange(k);
  }
}
