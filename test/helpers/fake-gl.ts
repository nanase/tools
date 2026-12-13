/* 偽の WebGL2 の文脈。fakeShaderGL はシェーダとプログラムを作る所だけ、fakeRenderGL は描画の準備まで通す */

interface Shader {
  type: number;
  deleted: boolean;
}
interface Program {
  shaders: Shader[];
  deleted: boolean;
}

/** 失敗させる所。create はフラグメントシェーダを作れない場合、null はプログラムもシェーダも作れない場合 */
type ShaderFailure = 'vertex' | 'fragment' | 'link' | 'create' | 'null';

const VERTEX = 1;
const FRAGMENT = 2;
const COMPILE = 3;
const LINK = 4;

/** fail で指した所だけ失敗する文脈 gl と、消し残しを返す left */
export function fakeShaderGL(fail?: ShaderFailure) {
  const shaders: Shader[] = [];
  const programs: Program[] = [];
  const compiled = (s: Shader) => !(fail === (s.type === VERTEX ? 'vertex' : 'fragment'));
  const linked = (p: Program) => fail !== 'link' && p.shaders.every(compiled);
  const gl = {
    VERTEX_SHADER: VERTEX,
    FRAGMENT_SHADER: FRAGMENT,
    COMPILE_STATUS: COMPILE,
    LINK_STATUS: LINK,
    getExtension: () => null,
    createProgram: () => {
      if (fail === 'null') return null;
      const p: Program = { shaders: [], deleted: false };
      programs.push(p);
      return p;
    },
    createShader: (type: number) => {
      if (fail === 'null' || (fail === 'create' && type === FRAGMENT)) return null;
      const s: Shader = { type, deleted: false };
      shaders.push(s);
      return s;
    },
    shaderSource: () => {},
    compileShader: () => {},
    attachShader: (p: Program, s: Shader) => p.shaders.push(s),
    bindAttribLocation: () => {},
    linkProgram: () => {},
    /* 消したあとの物は、実物と同じく記録も中身も読めない */
    getShaderParameter: (s: Shader) => (s.deleted ? null : compiled(s)),
    getShaderInfoLog: (s: Shader) => (s.deleted ? null : compiled(s) ? '' : 'compile log'),
    getProgramParameter: (p: Program) => (p.deleted ? null : linked(p)),
    getProgramInfoLog: (p: Program) => (p.deleted ? null : fail === 'link' ? 'link log' : ''),
    getAttachedShaders: (p: Program | null) => {
      /* 実物は、プログラムでない引数を TypeError で断る */
      if (!p) throw new TypeError('getAttachedShaders');
      return p.deleted ? null : [...p.shaders];
    },
    deleteShader: (s: Shader) => {
      s.deleted = true;
    },
    deleteProgram: (p: Program) => {
      p.deleted = true;
    },
  };
  /** 残っている数。消したシェーダも、残っているプログラムに付いている間は解放されない */
  const left = () => {
    const alive = programs.filter((p) => !p.deleted);
    return {
      programs: alive.length,
      shaders: shaders.filter((s) => !s.deleted || alive.some((p) => p.shaders.includes(s))).length,
    };
  };
  return { gl: gl as unknown as WebGL2RenderingContext, left };
}

/** 描画の準備まで通す偽の文脈で拡張として返すもの（float の描画と加算） */
const EXTENSIONS = new Set(['EXT_color_buffer_float', 'EXT_float_blend']);

/**
 * シェーダとプログラムは fakeShaderGL と同じに数え、ほかの関数は何もせず、定数は 0 を返す文脈。
 * 並列コンパイルの拡張は無い（programReady は少し待ってから結果を聞く）
 */
export function fakeRenderGL(fail?: ShaderFailure) {
  const { gl: base, left } = fakeShaderGL(fail);
  const own: Record<string, unknown> = {
    getExtension: (n: string) => (EXTENSIONS.has(n) ? {} : null),
  };
  const gl = new Proxy(base as unknown as Record<string, unknown>, {
    get(t, k) {
      if (typeof k !== 'string') return undefined;
      if (k in own) return own[k];
      if (k in t) return t[k];
      return /^[A-Z][A-Z0-9_]*$/.test(k) ? 0 : () => undefined;
    },
  }) as unknown as WebGL2RenderingContext;
  return { gl, left };
}

/** getContext が gl を返すだけの偽のキャンバス */
export const canvasOf = (gl: WebGL2RenderingContext) => ({ getContext: () => gl }) as unknown as HTMLCanvasElement;
