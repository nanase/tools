/**
 * 聴き比べのページで、Worker の計算が失敗したときのメッセージと見分け方。
 * メッセージを出す toast を読み込まない（toast を使うページだけが ToolLayout の toast を付けるので、使わないページも読めるようにする）。
 * 使うのは calc-loop.ts の CalcLoop と、同じ処理を独自に書いているページ（mp3・wavelet-denoise）
 */

/** Worker の計算が失敗したときと、Worker を読み込めなかったときのメッセージ */
export const CALC_FAIL = '計算できませんでした。設定か入力を変えてください。';
export const CALC_GONE = '計算の準備ができませんでした。ページを再読み込みしてください。';

/**
 * Worker の error イベントが、スクリプトを読み込めなかったものか。
 * 計算の例外は message と filename のある ErrorEvent で、読み込みの失敗は素の Event（その形の ErrorEvent を含む）で届く。
 * 読み込めない Worker は、イベントが 1 度届いたきり、以後の依頼に応答しない
 */
export const workerGone = (e: Event): boolean => !(e as ErrorEvent).message && !(e as ErrorEvent).filename;
