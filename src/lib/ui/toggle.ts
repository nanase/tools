/**
 * 押すたびに入り・切りを入れ替えるボタン（.tg、components/LedToggle.astro）。
 * 状態は aria-pressed が持ち、押すと入れ替えて、表示を合わせてから onChange(on) を呼ぶ。
 * key を渡すと、入りのときだけ true を保存し（lib/page/store.ts。切りに戻したら消す）、開き直したときに戻す。
 * 戻すときは onChange を呼ばないので、呼び出し側で on を読んで状態を合わせる。
 * 初めの状態は、マークアップの aria-pressed（LedToggle の on）。
 *
 * 保存しない切り替え、値が boolean でない切り替え、初めの状態が入の切り替えには、key を渡さない。
 * ボタンの状態をそのまま `t:<ボタンの id>` に保存するなら、Toggle を作った後で storeToggle を呼ぶ。
 * storeToggle は保存した値に戻すとき click するので、このときは onChange が呼ばれる
 */

import { forget, store, stored } from '../page/store';

export interface ToggleOptions {
  /** 保存のキー。入りのときだけ true を保存する。なければ保存しない */
  key?: string;
  /** LED の要素（.led）にも、入のとき on のクラスを付ける。LedToggle の man ではない LED は aria-pressed で点くので、クラスは見た目に関わらない */
  led?: boolean;
  /** 押して入り・切りが変わったときに呼ぶ（set と、保存した値に戻したときは呼ばない） */
  onChange?: (on: boolean) => void;
}

export class Toggle {
  /** @param btn 切り替えのボタン */
  constructor(
    private readonly btn: HTMLElement,
    private readonly opts: ToggleOptions = {},
  ) {
    if (opts.key && stored(opts.key) === true) this.set(true);
    else if (opts.led) this.set(this.on);
    btn.addEventListener('click', () => {
      const on = !this.on;
      this.set(on);
      if (opts.key) {
        if (on) store(opts.key, true);
        else forget(opts.key);
      }
      opts.onChange?.(on);
    });
  }

  /** 入っているか */
  get on(): boolean {
    return this.btn.getAttribute('aria-pressed') === 'true';
  }

  /** 外から入り・切りを合わせる（保存と onChange は呼ばない） */
  set(on: boolean): void {
    this.btn.setAttribute('aria-pressed', String(on));
    if (this.opts.led) this.btn.querySelector('.led')?.classList.toggle('on', on);
  }
}
