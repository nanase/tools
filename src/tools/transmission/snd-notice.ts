/**
 * 音の知らせの出し先。操作盤（浮かぶ枠）が出ている間は操作盤の中に出し、出ていなければ音の枠に出す。
 * 操作盤は画面に固定なので、音の枠が画面の外にあっても見える。同じ知らせを 2 か所に出さない（読み上げが重なる）
 */
export interface SndNotice {
  /** 知らせを替える（空なら消す） */
  say(text: string): void;
  /** 操作盤が出たか隠れた。今の知らせを出し先へ移す */
  sync(): void;
}

export function sndNotice(panel: HTMLElement, float: HTMLElement, floatShown: () => boolean): SndNotice {
  let text = '';
  const sync = () => {
    const [on, off] = floatShown() ? [float, panel] : [panel, float];
    if (on.textContent !== text) on.textContent = text;
    if (off.textContent) off.textContent = '';
  };
  return {
    say(t) {
      text = t;
      sync();
    },
    sync,
  };
}
