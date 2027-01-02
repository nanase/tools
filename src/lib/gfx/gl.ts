/**
 * WebGL2 の文脈の取得・全画面の三角形・同期のシェーダの準備・小さな絵の描き先。
 * 文脈を作るときのオプションと、画素の読み出しの向きは呼び出し側が決める。
 * 非同期で用意するときは gl-program.ts を使う（初めて訪れたときの固まりを避ける）
 */

import { discardProgram } from './gl-program';

/** 描く場所（キャンバスの画素、左下が原点）と円盤 */
export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 円盤の中心（場所の左下から）と半径 [px] */
  cx: number;
  cy: number;
  rad: number;
}

/** WebGL2 の文脈を取る。取れなければ Error('webgl2') を投げる。float: true で浮動小数点の描画がなければ Error('float') を投げる */
export function getGL2(
  canvas: HTMLCanvasElement,
  attrs: WebGLContextAttributes,
  opt: { float?: boolean } = {},
): WebGL2RenderingContext {
  const gl = canvas.getContext('webgl2', attrs);
  if (!gl) throw new Error('webgl2');
  if (opt.float && !gl.getExtension('EXT_color_buffer_float')) throw new Error('float');
  return gl;
}

/** getGL2 が WebGL2 や浮動小数点の描画を断ったときの例外か。シェーダの記録にも float の語が入るので、message が一致するときだけ真にする */
export function isUnsupportedGL(e: unknown): boolean {
  return e instanceof Error && (e.message === 'webgl2' || e.message === 'float');
}

/**
 * 図を準備できなかったときのメッセージ。WebGL2 がない環境では、それが原因だと分かる文にする。
 * rest は、どちらの場合にも続ける文（図がなくても使えるものなど）。省くと、WebGL2 がある環境だけで再読み込みを頼む
 */
export function glFailText(e: unknown, fig: string, rest = ''): string {
  return isUnsupportedGL(e)
    ? `このブラウザでは WebGL2 を使えないため、${fig}を表示できません。${rest}`
    : `${fig}を準備できませんでした。${rest || 'ページを再読み込みしてください。'}`;
}

/** 全画面の三角形（頂点は属性 0 の 2 次元）を、いま結んでいる頂点配列へ作る。作った頂点バッファを返す（後始末で消すため） */
export function bindFullscreenTriangle(gl: WebGL2RenderingContext): WebGLBuffer {
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return buf;
}

/** 全画面の三角形だけを持つ頂点配列を作って結ぶ。頂点配列と頂点バッファを返す（後始末では両方を消す） */
export function createFullscreenTriangle(gl: WebGL2RenderingContext): {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
} {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buf = bindFullscreenTriangle(gl);
  return { vao, buf };
}

/**
 * シェーダを同期でコンパイルして結ぶ。失敗したら作りかけを消し、記録を添えて断る。
 * 結果をその場で聞くので、コンパイルの間は呼び出し元が止まる。attrib があれば属性 0 に割り当てる
 */
export function buildProgram(gl: WebGL2RenderingContext, vert: string, frag: string, attrib?: string): WebGLProgram {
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
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      discardProgram(gl, p);
      throw new Error(log ?? 'shader');
    }
    gl.attachShader(p, s);
  }
  if (attrib) gl.bindAttribLocation(p, 0, attrib);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    discardProgram(gl, p);
    throw new Error(log ?? 'link');
  }
  return p;
}

/** 画面（キャンバス）全体を黒で消す */
export function clearScreen(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.SCISSOR_TEST);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

/** 全画面の三角形を、場所の中だけに描く（結んだ頂点配列と使うプログラムは呼び出し側で決める） */
export function drawInPlace(gl: WebGL2RenderingContext, at: Place): void {
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(at.x, at.y, at.w, at.h);
  gl.viewport(at.x, at.y, at.w, at.h);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.disable(gl.SCISSOR_TEST);
}

/** 小さな絵の描き先（RGBA8 のテクスチャを持つフレームバッファ）。2D のキャンバスへコピーするために読み出す */
export interface IconTarget {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

/** 大きさが w × h の描き先を返し、結ぶ。同じ大きさなら前のものを使い、違えば前のものを捨てて作る */
export function bindIconTarget(gl: WebGL2RenderingContext, cur: IconTarget | null, w: number, h: number): IconTarget {
  let t = cur;
  if (!t || t.w !== w || t.h !== h) {
    if (t) {
      gl.deleteFramebuffer(t.fb);
      gl.deleteTexture(t.tex);
    }
    const tex = gl.createTexture() as WebGLTexture;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    const fb = gl.createFramebuffer() as WebGLFramebuffer;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    t = { fb, tex, w, h };
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
  return t;
}

/** 結んでいる描き先の w × h を読み出し（下の行から）、画面へ戻す */
export function readIconPixels(gl: WebGL2RenderingContext, w: number, h: number): Uint8Array {
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return px;
}
