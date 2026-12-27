/**
 * 映像の上の選択メニュー（components/PickMenu.astro）。ボタンに「名前：値」を出し、選んだ値を保存して開き直したときに戻す。
 * パネルの見出しの ↺ で既定値（最初の項目）に戻る
 */
import { setText } from '@lib/ui/dom';
import { type PickItem, PickMenu } from '@lib/ui/pick-menu';
import { addRow, mark } from '@lib/ui/reset';
import { forget, store } from '@lib/ui/store';
import { storedOneOf } from '@lib/ui/stored';

export interface PickerOpts<V extends string> {
  /** ボタンの「：」の前に出す名前 */
  name: string;
  items: readonly PickItem<V>[];
  /** 保存しない値 */
  passing?: V;
  /** 値が決まったとき。byHand は、メニューで選んだなら真、↺ と保存した値で戻したなら偽 */
  onPick: (v: V, byHand: boolean) => void;
}

export class Picker<V extends string> {
  value: V;
  private readonly menu: PickMenu<V>;
  private readonly key: string;

  constructor(
    root: HTMLElement,
    private readonly o: PickerOpts<V>,
  ) {
    const ids = o.items.map((i) => i.v),
      first = ids[0];
    this.value = first;
    this.key = `k:${root.id}`;
    this.menu = new PickMenu<V>(root, (v) => {
      /* 値でない項目（ファイルを選ぶなど）は、ページが別に受ける */
      if (ids.includes(v)) this.pick(v, true);
    });
    const kept = storedOneOf(this.key, ids);
    if (kept !== undefined && kept !== first && kept !== o.passing) {
      this.set(kept);
      queueMicrotask(() => o.onPick(kept, false));
    }
    addRow(root, { isMod: () => this.value !== first, reset: () => this.pick(first, false) });
  }

  private pick(v: V, byHand: boolean): void {
    this.set(v);
    if (v === this.o.items[0].v || v === this.o.passing) forget(this.key);
    else store(this.key, v);
    this.o.onPick(v, byHand);
  }

  /** 値を外から変える（保存と onPick は行わない） */
  set(v: V): void {
    this.value = v;
    this.menu.set(v);
    setText(this.menu.btn, `${this.o.name}：${this.o.items.find((i) => i.v === v)?.name ?? ''}`);
    mark();
  }
}
