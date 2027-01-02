import { glFailText } from '@lib/gfx/gl';
import { describe, expect, it } from 'vitest';

describe('glFailText', () => {
  it('WebGL2 や浮動小数点の描画がない環境では、原因を書き、再読み込みを頼まない', () => {
    for (const m of ['webgl2', 'float'])
      expect(glFailText(new Error(m), '立体図')).toBe(
        'このブラウザでは WebGL2 を使えないため、立体図を表示できません。',
      );
  });
  it('ほかの失敗では再読み込みを頼む', () => {
    expect(glFailText(new Error('compile: float'), '回路図')).toBe(
      '回路図を準備できませんでした。ページを再読み込みしてください。',
    );
  });
  it('続きの文は、どちらの場合にも付ける', () => {
    const rest = '音とグラフは使えます。';
    expect(glFailText(new Error('webgl2'), '立体図', rest)).toBe(
      `このブラウザでは WebGL2 を使えないため、立体図を表示できません。${rest}`,
    );
    expect(glFailText(new Error('x'), '立体図', rest)).toBe(`立体図を準備できませんでした。${rest}`);
  });
});
