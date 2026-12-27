/**
 * 音のメッセージの出し先。操作盤（浮かべたパネル）が出ている間は操作盤の中に出し、出ていなければ音のパネルに出す。
 * 操作盤は画面に固定なので、音のパネルが画面の外にあっても見える。同じメッセージを 2 か所に出さない（読み上げが重なる）
 */
export interface SndNotice {
  /** メッセージを替える（空なら消す） */
  say(text: string): void;
  /** 操作盤が出たか隠れた。今のメッセージを出し先へ移す */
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
