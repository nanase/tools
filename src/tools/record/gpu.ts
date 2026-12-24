/** 頂点の組を GPU に置く部品と、uniform の場所を引く部品 */

export interface Mesh {
  vao: WebGLVertexArrayObject;
  n: number;
}
export function mesh(gl: WebGL2RenderingContext, d: number[]): Mesh {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
  for (const i of [0, 1]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
  }
  return { vao, n: d.length / 6 };
}
/** uniform の場所を名前で引く。一度引いた場所は覚えておく */
export type Locs = (k: string) => WebGLUniformLocation | null;
export const locs = (gl: WebGL2RenderingContext, p: WebGLProgram): Locs => {
  const m = new Map<string, WebGLUniformLocation | null>();
  return (k) => {
    if (!m.has(k)) m.set(k, gl.getUniformLocation(p, k));
    return m.get(k) ?? null;
  };
};
