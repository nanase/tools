/**
 * シェーダをメインスレッドを止めずに用意する。
 * 初めて訪れたときはコンパイルに数秒かかることがあり、結果を同期で聞くとその間ページ全体が固まる。
 * 失敗の後始末（discardProgram）は、同期で用意する gl.ts も使う
 */

/** リンクの終わりを確かめる間隔 [ms] */
const POLL_MS = 20;
/** 拡張がない環境で、固まる前に輪を描く時間を空ける [ms] */
const PAINT_MS = 150;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * リンクの結果を聞く前に、文脈を失っていたとき。メッセージは今までのリンクの失敗（link）のままにして、
 * 見分けない呼び出し側のメッセージを変えない。見分けたい側は instanceof で確かめる
 */
export class ContextLostError extends Error {
  constructor() {
    super('link');
  }
}

/** 使わないプログラムを、付けたシェーダごと消す。記録を読むなら先に読む */
export function discardProgram(gl: WebGL2RenderingContext, p: WebGLProgram | null): void {
  /* 文脈を失うと null を返すブラウザがあっても、後始末で別の例外を出さない */
  if (!p) return;
  for (const s of gl.getAttachedShaders(p) ?? []) gl.deleteShader(s);
  gl.deleteProgram(p);
}

/** コンパイルとリンクを始める。結果は programReady で確かめる（聞くとそこで待たされる） */
export function startProgram(gl: WebGL2RenderingContext, vert: string, frag: string, attrib?: string): WebGLProgram {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vert],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const s = gl.createShader(type);
    if (!s) {
      discardProgram(gl, p);
      throw new Error('shader');
    }
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  if (attrib) gl.bindAttribLocation(p, 0, attrib);
  gl.linkProgram(p);
  return p;
}

/**
 * リンクの終わりを待つ。失敗したらプログラムを消し、記録を添えて断る。これが終わるまで uniform の場所なども聞かない。
 * 待つ間に文脈を失ったら、ブラウザによっては終わりを聞いても null か false が返り続けるので、待たずに断る（ContextLostError）
 */
export async function programReady(gl: WebGL2RenderingContext, p: WebGLProgram): Promise<void> {
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  if (ext) while (!gl.isContextLost() && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR)) await wait(POLL_MS);
  else await wait(PAINT_MS);
  if (gl.getProgramParameter(p, gl.LINK_STATUS)) return;
  const logs = [gl.getProgramInfoLog(p), ...(gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s))];
  const log = logs.find(Boolean);
  discardProgram(gl, p);
  /* 失った文脈は、リンクの結果にも記録にも null を返す。記録が読めたなら本物の失敗なので、そちらを先にする */
  if (!log && gl.isContextLost()) throw new ContextLostError();
  throw new Error(log ?? 'link');
}
