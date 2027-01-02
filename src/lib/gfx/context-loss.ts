/**
 * WebGL の文脈を失ったとき（GPU が止まった・取り上げられた）の扱い。
 * 失ったことを受ける listener と、映像の上へ出すメッセージ（文言と、描いていないキャンバスを隠す決まり）をまとめる。
 * 使い分けは次のとおり。
 * - 戻ったあとの作り直しをしないページは、watchGLLoss（メッセージの出し先が別の場所なら watchGL）を使う。
 *   失ったことの受け止め・描くのをやめる・メッセージ・準備の失敗の文言の選び方をまとめて持つ
 * - 戻ったら作り直すページ（mandelbrot）と、描画の部品が喪失の状態を持つページ（lens）は、
 *   下の部品（onContextLoss・showGLLost・showGLNotice）を直接使い、描くのをやめる・作り直すかはページが決める
 */

import { glNote } from './gl-art';
import { ContextLostError } from './gl-program';

/** 文脈を失ったときのメッセージ。戻ったあとの作り直しをしないページが、読み込み直しを頼む */
export const GL_LOST = 'GPU の描画が止まりました。ページを再読み込みしてください。';
/** 文脈が戻ったら作り直すページの、失っている間のメッセージ */
export const GL_PAUSED = 'GPU の描画が止まりました。復帰すると続きを表示します。';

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

/** 映像の上のメッセージの欄 */
export interface GLNoticeEls {
  /** メッセージの文 */
  msg: HTMLElement;
  /** キャンバスを含む要素。nogl を付けるとキャンバスを隠す（隠す CSS は、使うページの style.css にある） */
  view: HTMLElement;
  /** 待ちの表示 */
  busy: HTMLElement;
}

/**
 * 映像の上へメッセージを出し、待ちの表示を消す。hideCanvas なら、描いていないキャンバスが白く出てメッセージが読めないので隠し、
 * 代わりに本来の図の線画をメッセージの後ろへ敷く（gl-art.ts）
 */
export function showGLNotice({ msg, view, busy }: GLNoticeEls, text: string, hideCanvas = true): void {
  busy.hidden = true;
  msg.hidden = false;
  msg.textContent = text;
  glNote(msg, hideCanvas);
  if (hideCanvas) view.classList.add('nogl');
}

/** 文脈の喪失のメッセージを出す。映像を 1 度でも出していたら絵を残し、1 度も出していなければキャンバスを隠す */
export function showGLLost(els: GLNoticeEls, drawn: boolean): void {
  showGLNotice(els, GL_LOST, !drawn);
}

/** watchGLLoss が返す、ページが準備の失敗を知らせる手 */
export interface GLWatch {
  /** 文脈を失ったか（失ったことを受けたとき、または準備の失敗として文脈の喪失が届いたとき） */
  readonly lost: boolean;
  /**
   * 準備の失敗を知らせる（WebGL2 がない・シェーダが使えない）。text は、文脈の喪失ではない失敗の文言。
   * 文脈を失ったあとに届いた別の失敗で、読み込み直しの頼みを書き換えない。
   * 準備の途中に失ったときは準備の失敗としても届くので、ContextLostError には文脈を失ったときのメッセージを出す
   */
  fail(e: unknown, text: string): void;
}

/** メッセージの出し先。映像の上の欄のほか、説明の行のような別の場所にも出せる */
export interface GLSay {
  /** 文脈の喪失のメッセージを出す。kept は、止まった絵が画面に残っているか */
  lost(kept: boolean): void;
  /** 文脈の喪失ではない準備の失敗のメッセージを出す */
  text(text: string): void;
}

/**
 * 文脈を失ったら、描くのをやめて（stop。失ったことを受けたときと、準備の失敗として文脈の喪失が届いたときに呼ぶ）メッセージを出す。
 * 戻ったあとの作り直しはしない（読み込み直しを頼む）。kept は、止まった絵が画面に残っているか。stop より先に聞く。2D のキャンバスへ写した絵は、描いたあとなら残る。
 * 失うと空になる WebGL のキャンバスを直接見せるページは、いつも false にする（空のキャンバスが白く出て、メッセージが読めない）
 */
export function watchGL(canvas: HTMLCanvasElement, say: GLSay, on: { kept: () => boolean; stop: () => void }): GLWatch {
  let lost = false;
  /* 文脈の喪失のメッセージは、ほかの失敗の知らせより優先する（あとから失ったときは書き換える）。止めるのは 1 回だけ */
  const lose = (): void => {
    if (lost) return;
    lost = true;
    const kept = on.kept();
    on.stop();
    say.lost(kept);
  };
  onContextLoss(canvas, { lost: lose });
  return {
    get lost() {
      return lost;
    },
    fail(e, text) {
      if (lost) return;
      /* 失ったことを受ける前でも、失ったと分かった。同じ止め方とメッセージにし、あとから届く別の失敗でメッセージを書き換えない */
      if (e instanceof ContextLostError) lose();
      else say.text(text);
    },
  };
}

/** watchGL の、映像の上のメッセージの欄へ出す形（showGLLost・showGLNotice） */
export function watchGLLoss(
  canvas: HTMLCanvasElement,
  els: GLNoticeEls,
  on: { kept: () => boolean; stop: () => void },
): GLWatch {
  return watchGL(canvas, { lost: (kept) => showGLLost(els, kept), text: (text) => showGLNotice(els, text) }, on);
}
