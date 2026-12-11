/* シェーダとプログラムを作る所だけの偽の WebGL2 の文脈 */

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
