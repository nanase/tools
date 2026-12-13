/** 映像を出せないときの知らせの文言と、映像の上の知らせの出し入れ */

import { isUnsupportedGL } from '@lib/gfx/gl';

/** 文脈を失ったとき（準備の途中でも、準備の後でも）。halo と同じ文言 */
export const GL_LOST = 'GPU の描画が止まりました。ページを読み込み直してください';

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
  let dead = false,
    /** 文脈を失った。失ったあとに届いた別の失敗で、読み込み直しの頼みを書き換えない */
    lostGL = false;
  const show = (text: string) => {
    busy.hidden = true;
    msg.hidden = false;
    msg.textContent = text;
    lv.classList.add('nogl');
  };
  return {
    /** 戻らない失敗 */
    fail(e: unknown): void {
      if (lostGL) return;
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
    /**
     * 文脈を失った（絵は残し、読み込み直しを頼む。待ちの表示は消す）。
     * 映像を 1 度も出していないなら、描いていないキャンバスが白く出て知らせが読めないので、キャンバスを隠す
     */
    lost(drawn: boolean): void {
      dead = true;
      lostGL = true;
      busy.hidden = true;
      if (!drawn) lv.classList.add('nogl');
      msg.hidden = false;
      msg.textContent = GL_LOST;
    },
  };
}
