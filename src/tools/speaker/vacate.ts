/** 使わない間の行を、場所を残して隠す */
import { hide } from '@lib/ui/bubble';

/**
 * row を出すか隠す。見た目は style.css の [inert] が中の部品ごと消す。値を変えた行のリセットボタンと通知のマークは
 * 共通の CSS が visibility:visible にするので、行だけを visibility:hidden にしても残る。
 * 行の外に出ている吹き出しも閉じる
 */
export function vacate(row: HTMLElement, on: boolean): void {
  if (row.inert === on) return;
  if (on) {
    /* 編集中の入力欄は、値を決めてから閉じる */
    const at = document.activeElement;
    if (at && row.contains(at)) (at as HTMLElement).blur();
    hide();
  }
  row.inert = on;
}
