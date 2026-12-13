import { describe, expect, it } from 'vitest';
import { GL_LOST } from '../src/lib/gfx/context-loss';
import { ContextLostError } from '../src/lib/gfx/gl-program';
import { skyNotice } from '../src/tools/halo/notice';

const UNSUPPORTED = 'このブラウザでは WebGL2（浮動小数点の描画）が使えないため';

describe('skyNotice', () => {
  it.each(['main', 'compare'] as const)('%s: WebGL2 や浮動小数点の描画が使えないときは、その旨を出す', (where) => {
    expect(skyNotice(new Error('webgl2'), where)).toContain(UNSUPPORTED);
    expect(skyNotice(new Error('float'), where)).toContain(UNSUPPORTED);
  });

  it.each(['main', 'compare'] as const)('%s: コンパイルの記録に float の語があっても、未対応とは言わない', (where) => {
    const text = skyNotice(new Error("0:3: 'float' : precision qualifier"), where);
    expect(text).not.toContain('WebGL2');
    expect(text).toContain('準備ができませんでした');
  });

  it.each(['main', 'compare'] as const)('%s: 準備の途中で文脈を失ったときは、失ったと分かる知らせにする', (where) => {
    expect(skyNotice(new ContextLostError(), where)).toBe(GL_LOST);
  });

  it('そのほかの失敗は、理由を添えて準備ができなかったと出す（前の文言のまま）', () => {
    expect(skyNotice(new Error('link log'), 'main')).toBe('空を描く準備ができませんでした（Error: link log）');
    expect(skyNotice(new Error('link log'), 'compare')).toBe(
      '計算した空を描く準備ができませんでした（Error: link log）',
    );
  });
});
