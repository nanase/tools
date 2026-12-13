/** 映像を出せないときの知らせの文言 */

import { isUnsupportedGL } from '@lib/gfx/gl';

/** 準備に失敗した理由から、知らせを選ぶ。シェーダの記録に float の語が入っていても、未対応とは言わない */
export function videoNotice(e: unknown): string {
  return isUnsupportedGL(e)
    ? 'このブラウザでは WebGL2（浮動小数点の描画）が使えないため、映像を表示できません。図と計算結果は使えます'
    : `映像を描く準備ができませんでした（${String(e).slice(0, 120)}）`;
}
