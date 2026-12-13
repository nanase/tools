import { describe, expect, it } from 'vitest';
import { videoNotice } from '../src/tools/lens/notice';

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
