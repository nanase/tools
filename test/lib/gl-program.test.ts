import { describe, expect, it } from 'vitest';
import { ContextLostError, programReady, startProgram } from '../../src/lib/gfx/gl-program';
import { fakeShaderGL } from '../helpers/fake-gl';

const COMPLETION = 0x91b1;
const LINK = 0x8b82;
const P = {} as WebGLProgram;

/** getProgramParameter に聞かれた順と、リンクの結果を持つ偽物 */
function fake(opts: {
  parallel: boolean;
  polls?: number;
  linked?: boolean;
  log?: string;
  shaderLog?: string;
  lost?: boolean;
}) {
  const asked: number[] = [];
  let left = opts.polls ?? 0;
  const gl = {
    LINK_STATUS: LINK,
    getExtension: (n: string) =>
      opts.parallel && n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: COMPLETION } : null,
    isContextLost: () => opts.lost ?? false,
    getProgramParameter: (_p: WebGLProgram, k: number) => {
      asked.push(k);
      if (k === COMPLETION) return left-- <= 0;
      return opts.linked ?? true;
    },
    getProgramInfoLog: () => opts.log ?? '',
    getAttachedShaders: () => [{}],
    getShaderInfoLog: () => opts.shaderLog ?? '',
    deleteShader: () => {},
    deleteProgram: () => {},
  };
  return { gl: gl as unknown as WebGL2RenderingContext, asked };
}

describe('programReady', () => {
  it('リンクが終わるまで LINK_STATUS を聞かない', async () => {
    const { gl, asked } = fake({ parallel: true, polls: 3 });
    await programReady(gl, P);
    expect(asked).toEqual([COMPLETION, COMPLETION, COMPLETION, COMPLETION, LINK]);
  });

  it('待っている間はほかの処理へ順番を譲る', async () => {
    const { gl } = fake({ parallel: true, polls: 2 });
    let other = false;
    setTimeout(() => {
      other = true;
    }, 0);
    await programReady(gl, P);
    expect(other).toBe(true);
  });

  it('拡張がない環境でも結果を確かめる', async () => {
    const { gl, asked } = fake({ parallel: false });
    await programReady(gl, P);
    expect(asked).toEqual([LINK]);
  });

  it('リンクに失敗したら記録を添えて断る', async () => {
    const { gl } = fake({ parallel: true, linked: false, log: 'link log' });
    await expect(programReady(gl, P)).rejects.toThrow('link log');
  });

  it('リンクの記録が空ならシェーダの記録を使う', async () => {
    const { gl } = fake({ parallel: false, linked: false, shaderLog: 'compile log' });
    await expect(programReady(gl, P)).rejects.toThrow('compile log');
  });
});

describe('待つ間に文脈を失う', () => {
  /** 聞かれるたびに count を進める偽物。数えすぎたら（終わらないとみなして）例外にして、待ちを止める */
  function lost(answers: (n: number) => boolean | null) {
    let n = 0;
    const gl = {
      LINK_STATUS: LINK,
      getExtension: () => ({ COMPLETION_STATUS_KHR: COMPLETION }),
      /* 文脈を失ったあとは、どの問いにも null を返す（WebGL の仕様） */
      getProgramParameter: (_p: WebGLProgram, k: number) => {
        if (k !== COMPLETION) return null;
        if (++n > 50) throw new Error('hang');
        return answers(n);
      },
      isContextLost: () => answers(n) === null,
      getProgramInfoLog: () => null,
      getAttachedShaders: () => null,
      getShaderInfoLog: () => null,
      deleteShader: () => {},
      deleteProgram: () => {},
    };
    return gl as unknown as WebGL2RenderingContext;
  }

  it('終わりを聞いて null が返ったら、待たずにリンクの失敗として断る', async () => {
    await expect(
      programReady(
        lost(() => null),
        P,
      ),
    ).rejects.toThrow('link');
  });

  it('待っている途中で null に変わっても、待ちを終える', async () => {
    await expect(
      programReady(
        lost((n) => (n < 3 ? false : null)),
        P,
      ),
    ).rejects.toThrow('link');
  });

  it('文脈を失ったことは、リンクの失敗と見分けられる', async () => {
    const err = await programReady(
      lost(() => null),
      P,
    ).catch((e) => e);
    expect(err).toBeInstanceOf(ContextLostError);
    /* 見分けない呼び出し側のメッセージ（Error: link）は今までと同じ */
    expect(String(err)).toBe('Error: link');
  });

  it('拡張がなく、待ったあとに失っていても見分けられる', async () => {
    const { gl } = fake({ parallel: false, linked: false, lost: true });
    await expect(programReady(gl, P)).rejects.toBeInstanceOf(ContextLostError);
  });

  it('記録が読めたなら、文脈を失った直後でも本物の失敗として記録を添える', async () => {
    const { gl } = fake({ parallel: true, linked: false, log: 'real log', lost: true });
    await expect(programReady(gl, P)).rejects.toThrow('real log');
  });

  it('リンクに失敗しただけなら、文脈の喪失とは言わない', async () => {
    const { gl } = fake({ parallel: true, linked: false, log: 'link log' });
    const err = await programReady(gl, P).catch((e) => e);
    expect(err).not.toBeInstanceOf(ContextLostError);
  });
});

describe('startProgram', () => {
  it('結果を聞かずにリンクまで進める', () => {
    const calls: string[] = [];
    const gl = {
      VERTEX_SHADER: 1,
      FRAGMENT_SHADER: 2,
      createProgram: () => P,
      createShader: (t: number) => ({ t }),
      shaderSource: () => calls.push('source'),
      compileShader: () => calls.push('compile'),
      attachShader: () => calls.push('attach'),
      bindAttribLocation: (_p: WebGLProgram, i: number, n: string) => calls.push(`bind ${i} ${n}`),
      linkProgram: () => calls.push('link'),
    } as unknown as WebGL2RenderingContext;
    expect(startProgram(gl, 'v', 'f', 'aPos')).toBe(P);
    expect(calls).toEqual(['source', 'compile', 'attach', 'source', 'compile', 'attach', 'bind 0 aPos', 'link']);
  });
});

describe('失敗の後始末', () => {
  it('成功したらシェーダを付けたままにする', async () => {
    const { gl, left } = fakeShaderGL();
    await programReady(gl, startProgram(gl, 'v', 'f', 'aPos'));
    expect(left()).toEqual({ programs: 1, shaders: 2 });
  });

  it.each([
    ['頂点シェーダのコンパイル', 'vertex', 'compile log'],
    ['フラグメントシェーダのコンパイル', 'fragment', 'compile log'],
    ['リンク', 'link', 'link log'],
  ] as const)('%sに失敗したら作りかけを消して断る', async (_name, fail, message) => {
    const { gl, left } = fakeShaderGL(fail);
    await expect(programReady(gl, startProgram(gl, 'v', 'f', 'aPos'))).rejects.toThrow(message);
    expect(left()).toEqual({ programs: 0, shaders: 0 });
  });

  it('シェーダを作れなかったら作りかけを消して投げる', () => {
    const { gl, left } = fakeShaderGL('create');
    expect(() => startProgram(gl, 'v', 'f', 'aPos')).toThrow('shader');
    expect(left()).toEqual({ programs: 0, shaders: 0 });
  });

  it('プログラムが null でもシェーダの作成の失敗として投げる', () => {
    const { gl } = fakeShaderGL('null');
    expect(() => startProgram(gl, 'v', 'f')).toThrow('shader');
  });
});
