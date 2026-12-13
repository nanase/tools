/**
 * WebGL の文脈を失ったとき（GPU が止まった・取り上げられた）の扱い。
 * 失ったことを受ける listener と、映像の上へ出す知らせ（文言と、描いていないキャンバスを隠す決まり）をまとめる。
 * 描くのをやめる・戻ったときに作り直すかは、ページが決める
 */

import { ContextLostError } from './gl-program';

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

/**
 * 文脈を失った知らせを出す。映像を 1 度でも出していたら絵を残し、1 度も出していなければキャンバスを隠す。
 * 絵を残すとき、知らせは絵の上に重なる。絵が WebGL のキャンバスなら失ったときに消えるが、2D のキャンバスへ写した絵は残るので、
 * 枠に gllost を付ける（文字が読めるよう、絵を暗くする CSS は、使うページの style.css にある）
 */
export function showGLLost(els: GLNoticeEls, drawn: boolean): void {
  showGLNotice(els, GL_LOST, !drawn);
  els.view.classList.add('gllost');
}

/** watchGLLoss が返す、ページが準備の失敗を知らせる手 */
export interface GLWatch {
  /** 文脈を失ったか（失ったことを受けたとき、または準備の失敗として文脈の喪失が届いたとき） */
  readonly lost: boolean;
  /**
   * 準備の失敗を知らせる（WebGL2 がない・シェーダが使えない）。text は、文脈の喪失ではない失敗の文言。
   * 文脈を失ったあとに届いた別の失敗で、読み込み直しの頼みを書き換えない。
   * 準備の途中に失ったときは準備の失敗としても届くので、文脈の喪失（ContextLostError）は失った知らせにする
   */
  fail(e: unknown, text: string): void;
}

/**
 * 文脈を失ったら、描くのをやめて（stop）知らせを出す。戻ったあとの作り直しはしない（読み込み直しを頼む）。
 * kept は、止まった絵が画面に残っているか。stop より先に聞く。2D のキャンバスへ写した絵は、描いたあとなら残る。
 * 失うと空になる WebGL のキャンバスを直接見せるページは、いつも false にする（空のキャンバスが白く出て、知らせが読めない）
 */
export function watchGLLoss(
  canvas: HTMLCanvasElement,
  els: GLNoticeEls,
  on: { kept: () => boolean; stop: () => void },
): GLWatch {
  let lost = false;
  onContextLoss(canvas, {
    lost: () => {
      lost = true;
      const kept = on.kept();
      on.stop();
      showGLLost(els, kept);
    },
  });
  return {
    get lost() {
      return lost;
    },
    fail(e, text) {
      if (lost) return;
      if (e instanceof ContextLostError) {
        /* 失ったことを受ける前でも、失ったと分かった。あとから届く別の失敗で、知らせを書き換えない */
        lost = true;
        showGLLost(els, on.kept());
      } else showGLNotice(els, text);
    },
  };
}
