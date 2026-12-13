/** 映像を出せないときの知らせの文言と、映像の上の知らせの出し入れ */

import { isUnsupportedGL } from '@lib/gfx/gl';

/** 準備に失敗した理由から、知らせを選ぶ。シェーダの記録に float の語が入っていても、未対応とは言わない */
export function videoNotice(e: unknown): string {
  return isUnsupportedGL(e)
    ? 'このブラウザでは WebGL2（浮動小数点の描画）が使えないため、映像を表示できません。図と計算結果は使えます'
    : `映像を描く準備ができませんでした（${String(e).slice(0, 120)}）`;
}

/** 映像の上の知らせの欄 */
interface VideoEls {
  msg: HTMLElement;
  lv: HTMLElement;
  busy: HTMLElement;
}

/**
 * 映像を出せない知らせの出し入れ。戻らない失敗（WebGL2 がない・表示用のシェーダ・文脈の喪失）は、出したら消さない。
 * 追跡のシェーダが使えないレンズの失敗は、そのレンズを選んでいる間だけ出す
 */
export function videoMessage({ msg, lv, busy }: VideoEls) {
  let dead = false;
  const show = (text: string) => {
    busy.hidden = true;
    msg.hidden = false;
    msg.textContent = text;
    lv.classList.add('nogl');
  };
  return {
    /** 戻らない失敗 */
    fail(e: unknown): void {
      dead = true;
      show(videoNotice(e));
    },
    /** 追跡のシェーダが使えるかが、いまのレンズで変わった */
    lensFail(failed: boolean, e?: unknown): void {
      if (dead) return;
      if (failed) {
        show(videoNotice(e));
        return;
      }
      msg.hidden = true;
      lv.classList.remove('nogl');
    },
    /** 文脈を失った（絵は残し、読み込み直しを頼む） */
    lost(): void {
      dead = true;
      msg.hidden = false;
      msg.textContent = '描画が中断されました。ページを開き直してください';
    },
  };
}
