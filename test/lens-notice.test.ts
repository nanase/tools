import { describe, expect, it } from 'vitest';
import { GL_LOST } from '../src/lib/gfx/context-loss';
import { videoMessage, videoNotice } from '../src/tools/lens/notice';

const UNSUPPORTED =
  'このブラウザでは WebGL2（浮動小数点の描画）が使えないため、映像を表示できません。図と計算結果は使えます';

describe('videoNotice', () => {
  it('WebGL2 や浮動小数点の描画が使えないときは、その旨を出す', () => {
    expect(videoNotice(new Error('webgl2'))).toBe(UNSUPPORTED);
    expect(videoNotice(new Error('float'))).toBe(UNSUPPORTED);
  });

  it('コンパイルの記録に float や webgl2 の語があっても、未対応とは言わない', () => {
    expect(videoNotice(new Error("0:3: 'float' : precision qualifier"))).toBe(
      "映像を描く準備ができませんでした（Error: 0:3: 'float' : precision qualifier）",
    );
    expect(videoNotice(new Error('webgl2 shader failed'))).toContain('準備ができませんでした');
  });

  it('そのほかの失敗は、理由を添えて準備ができなかったと出す（前の文言のまま）', () => {
    expect(videoNotice(new Error('link log'))).toBe('映像を描く準備ができませんでした（Error: link log）');
  });

  it('Error でない値は、getGL2 の断りではないので未対応とは言わない', () => {
    expect(videoNotice('float')).toBe('映像を描く準備ができませんでした（float）');
  });
});

/** classList と hidden と textContent だけを持つ偽の要素 */
function els() {
  const classes = new Set<string>();
  return {
    msg: { hidden: true, textContent: '' } as unknown as HTMLElement,
    busy: { hidden: false } as unknown as HTMLElement,
    view: {
      classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
    } as unknown as HTMLElement,
    nogl: () => classes.has('nogl'),
  };
}

describe('videoMessage', () => {
  const FAILED = '映像を描く準備ができませんでした（Error: link log）';

  it('追跡のシェーダが使えないレンズでは映像を隠して理由を出し、ほかのレンズへ替えると消す', () => {
    const e = els();
    const v = videoMessage(e);
    v.lensFail(true, new Error('link log'));
    expect(e.msg.hidden).toBe(false);
    expect(e.msg.textContent).toBe(FAILED);
    expect(e.busy.hidden).toBe(true);
    expect(e.nogl()).toBe(true);
    v.lensFail(false);
    expect(e.msg.hidden).toBe(true);
    expect(e.nogl()).toBe(false);
  });

  it('失敗したレンズへ戻すと、同じ知らせがまた出る', () => {
    const e = els();
    const v = videoMessage(e);
    const err = new Error('link log');
    v.lensFail(true, err);
    v.lensFail(false);
    v.lensFail(true, err);
    expect(e.msg.hidden).toBe(false);
    expect(e.msg.textContent).toBe(FAILED);
    expect(e.nogl()).toBe(true);
  });

  it('戻らない失敗の知らせは、レンズを替えても消さない', () => {
    const e = els();
    const v = videoMessage(e);
    v.fail(new Error('webgl2'));
    v.lensFail(false);
    expect(e.msg.hidden).toBe(false);
    expect(e.msg.textContent).toContain('WebGL2');
    expect(e.nogl()).toBe(true);
  });

  it('文脈を失ったら、halo と同じ文言で読み込み直しを頼み、待ちの表示は消す', () => {
    const e = els();
    const v = videoMessage(e);
    v.lost(true);
    expect(e.msg.hidden).toBe(false);
    expect(e.msg.textContent).toBe('GPU の描画が止まりました。ページを再読み込みしてください。');
    expect(e.msg.textContent).toBe(GL_LOST);
    expect(e.busy.hidden).toBe(true);
  });

  it('映像を 1 度も出さずに文脈を失ったら、白いキャンバスを隠して知らせを読めるようにする', () => {
    const e = els();
    const v = videoMessage(e);
    v.lost(false);
    expect(e.msg.textContent).toBe(GL_LOST);
    expect(e.nogl()).toBe(true);
  });

  it('文脈を失ったあとの知らせは、レンズを替えても別の失敗が届いても書き換えない', () => {
    const e = els();
    const v = videoMessage(e);
    v.lost(true);
    v.lensFail(false);
    v.lensFail(true, new Error('link log'));
    v.fail(new Error('link log'));
    expect(e.msg.hidden).toBe(false);
    expect(e.msg.textContent).toBe(GL_LOST);
    expect(e.nogl()).toBe(false);
  });
});
