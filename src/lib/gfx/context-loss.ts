/**
 * WebGL の文脈を失ったとき（GPU が止まった・取り上げられた）の扱い。
 * 失ったことを受ける listener と、映像の上へ出す知らせ（文言と、描いていないキャンバスを隠す決まり）をまとめる。
 * 描くのをやめる・戻ったときに作り直すかは、ページが決める
 */

/** 文脈を失ったときの知らせ。戻ったあとの作り直しをしないページが、読み込み直しを頼む */
export const GL_LOST = 'GPU の描画が止まりました。ページを読み込み直してください';

/**
 * 文脈を失ったことを受ける。preventDefault するので、ブラウザは文脈を戻そうとする。
 * restored があれば、戻ったときにも呼ぶ（戻ったあとに作り直すページだけが渡す）
 */
export function onContextLoss(canvas: HTMLCanvasElement, on: { lost: () => void; restored?: () => void }): void {
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    on.lost();
  });
  const restored = on.restored;
  if (restored) canvas.addEventListener('webglcontextrestored', () => restored());
}

/** 映像の上の知らせの欄 */
export interface GLNoticeEls {
  /** 知らせの文 */
  msg: HTMLElement;
  /** キャンバスを含む枠。nogl を付けるとキャンバスを隠す（隠す CSS は、使うページの style.css にある） */
  view: HTMLElement;
  /** 待ちの表示 */
  busy: HTMLElement;
}

/** 映像の上へ知らせを出し、待ちの表示を消す。hideCanvas なら、描いていないキャンバスが白く出て知らせが読めないので隠す */
export function showGLNotice({ msg, view, busy }: GLNoticeEls, text: string, hideCanvas = true): void {
  busy.hidden = true;
  msg.hidden = false;
  msg.textContent = text;
  if (hideCanvas) view.classList.add('nogl');
}

/** 文脈を失った知らせを出す。映像を 1 度でも出していたら絵を残し、1 度も出していなければキャンバスを隠す */
export function showGLLost(els: GLNoticeEls, drawn: boolean): void {
  showGLNotice(els, GL_LOST, !drawn);
}
