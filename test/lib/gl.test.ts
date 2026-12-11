import { describe, expect, it } from 'vitest';
import { buildProgram } from '../../src/lib/gfx/gl';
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
