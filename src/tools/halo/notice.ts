/** 空の映像を出せないときの知らせの文言（本体の映像と、写真と比べる欄で、同じ場面は同じ文言にする） */

import { isUnsupportedGL } from '@lib/gfx/gl';
import { ContextLostError } from '@lib/gfx/gl-program';

/** 文脈を失ったとき（準備の途中でも、準備の後でも） */
export const GL_LOST = 'GPU の描画が止まりました。ページを読み込み直してください';

/** 準備に失敗した理由から、知らせを選ぶ。where は、本体の映像（main）か、写真と比べる欄（compare） */
export function skyNotice(e: unknown, where: 'main' | 'compare'): string {
  if (e instanceof ContextLostError) return GL_LOST;
  if (isUnsupportedGL(e)) {
    return where === 'main'
      ? 'このブラウザでは WebGL2（浮動小数点の描画）が使えないため、空を表示できません。光路の図と計算結果は使えます'
      : 'このブラウザでは WebGL2（浮動小数点の描画）が使えないため、計算した空を表示できません';
  }
  return where === 'main'
    ? `空を描く準備ができませんでした（${String(e).slice(0, 120)}）`
    : `計算した空を描く準備ができませんでした（${String(e).trim().slice(0, 120)}）`;
}
