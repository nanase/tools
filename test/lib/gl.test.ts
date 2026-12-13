import { describe, expect, it } from 'vitest';
import { buildProgram, getGL2, isUnsupportedGL } from '../../src/lib/gfx/gl';
import { fakeShaderGL } from '../helpers/fake-gl';

describe('buildProgram', () => {
  it('成功したらシェーダを付けたままプログラムを返す', () => {
    const { gl, left } = fakeShaderGL();
    buildProgram(gl, 'v', 'f', 'aPos');
    expect(left()).toEqual({ programs: 1, shaders: 2 });
  });

  it.each([
    ['頂点シェーダのコンパイル', 'vertex', 'compile log'],
    ['フラグメントシェーダのコンパイル', 'fragment', 'compile log'],
    ['リンク', 'link', 'link log'],
    ['シェーダの作成', 'create', 'shader'],
  ] as const)('%sに失敗したら作りかけを消して投げる', (_name, fail, message) => {
    const { gl, left } = fakeShaderGL(fail);
    expect(() => buildProgram(gl, 'v', 'f', 'aPos')).toThrow(message);
    expect(left()).toEqual({ programs: 0, shaders: 0 });
  });

  it('プログラムが null でもシェーダの作成の失敗として投げる', () => {
    const { gl } = fakeShaderGL('null');
    expect(() => buildProgram(gl, 'v', 'f')).toThrow('shader');
  });
});

/** 投げられた例外を返す */
function catchOf(f: () => unknown): unknown {
  try {
    f();
  } catch (e) {
    return e;
  }
  return undefined;
}

describe('isUnsupportedGL', () => {
  const canvas = (gl: unknown) => ({ getContext: () => gl }) as unknown as HTMLCanvasElement;

  it('getGL2 が WebGL2 や浮動小数点の描画を断ったときだけ真になる', () => {
    const none = () => getGL2(canvas(null), {});
    expect(isUnsupportedGL(catchOf(none))).toBe(true);
    const noFloat = () => getGL2(canvas({ getExtension: () => null }), {}, { float: true });
    expect(isUnsupportedGL(catchOf(noFloat))).toBe(true);
  });

  it('コンパイルの記録に float や webgl2 の語があっても、未対応とは言わない', () => {
    expect(isUnsupportedGL(new Error("0:3: 'float' : precision qualifier"))).toBe(false);
    expect(isUnsupportedGL(new Error('webgl2 shader failed'))).toBe(false);
    expect(isUnsupportedGL('float')).toBe(false);
    expect(isUnsupportedGL(null)).toBe(false);
  });
});
