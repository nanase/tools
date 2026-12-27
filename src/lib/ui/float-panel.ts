/**
 * 画面の右下に浮かべるパネル（components/FloatPanel.astro）の開閉。開くボタン（FloatButton.astro）とパネルの × で開閉し、
 * 開閉をページごとに保存する。保存がなければ広い画面で開き、狭い画面で閉じる。
 * msg を渡すと、音のメッセージをパネルが出ている間はパネルの中に、出ていなければ msg に出す（snd-notice.ts）
 */
import { widthQuery } from './breakpoints';
import { $ } from './dom';
import { sndNotice } from './snd-notice';
import { store } from './store';
import { storedBoolean } from './stored';

export interface FloatPanelOptions {
  /** 開閉を保存するキー */
  key: string;
  /** パネルが閉じている間に音のメッセージを出す、ページの要素。パネルの中の出し先は #<id>-msg */
  msg: HTMLElement;
}

export interface FloatPanel {
  readonly el: HTMLElement;
  /** 開いているか */
  readonly shown: boolean;
  /** 開閉する（保存しない。全画面の間だけ出すときなど） */
  show(on: boolean): void;
  /** 音のメッセージを替える（空なら消す） */
  say(text: string): void;
}

/** @param id パネルの id。開くボタンは <id>-b、閉じるボタンは <id>-x */
export function bindFloatPanel(id: string, { key, msg }: FloatPanelOptions): FloatPanel {
  const el = $(`#${id}`),
    btn = $(`#${id}-b`),
    note = sndNotice(msg, $(`#${id}-msg`), () => !el.hidden);
  const show = (on: boolean) => {
    el.hidden = !on;
    btn.setAttribute('aria-pressed', String(on));
    note.sync();
  };
  const toggle = (on: boolean) => {
    show(on);
    store(key, on);
  };
  show(storedBoolean(key) ?? widthQuery('--pc').matches);
  btn.addEventListener('click', () => toggle(!!el.hidden));
  $(`#${id}-x`).addEventListener('click', () => toggle(false));
  return {
    el,
    get shown() {
      return !el.hidden;
    },
    show,
    say: note.say,
  };
}
