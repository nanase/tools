import { describe, expect, it } from 'vitest';
import {
  bindFullscreenTriangle,
  buildProgram,
  createFullscreenTriangle,
  getGL2,
  isUnsupportedGL,
} from '../../src/lib/gfx/gl';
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

describe('createFullscreenTriangle', () => {
  /** 頂点配列と頂点バッファを作る所だけを持つ偽の文脈。結んだバッファと、入れた頂点を記録する */
  function fakeTriangleGL() {
    const vao = { name: 'vao' };
    const buf = { name: 'buf' };
    const made = { bound: null as unknown, data: null as Float32Array | null, attrib: null as unknown[] | null };
    const gl = {
      ARRAY_BUFFER: 1,
      STATIC_DRAW: 2,
      FLOAT: 3,
      createVertexArray: () => vao,
      bindVertexArray: () => {},
      createBuffer: () => buf,
      bindBuffer: (_: number, b: unknown) => {
        made.bound = b;
      },
      bufferData: (_: number, d: Float32Array) => {
        made.data = d;
      },
      enableVertexAttribArray: () => {},
      vertexAttribPointer: (...a: unknown[]) => {
        made.attrib = a;
      },
    } as unknown as WebGL2RenderingContext;
    return { gl, vao, buf, made };
  }

  it('頂点配列と、頂点を入れた頂点バッファを返す（後始末で消せるように）', () => {
    const { gl, vao, buf, made } = fakeTriangleGL();
    const tri = createFullscreenTriangle(gl);
    expect(tri.vao).toBe(vao);
    expect(tri.buf).toBe(buf);
    expect(made.bound).toBe(buf);
    expect(Array.from(made.data ?? [])).toEqual([-1, -1, 3, -1, -1, 3]);
    expect(made.attrib?.slice(0, 2)).toEqual([0, 2]);
  });

  it('bindFullscreenTriangle も、作った頂点バッファを返す', () => {
    const { gl, buf } = fakeTriangleGL();
    expect(bindFullscreenTriangle(gl)).toBe(buf);
  });
});
