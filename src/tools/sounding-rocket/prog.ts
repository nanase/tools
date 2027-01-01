/** シェーダの用意。すべてのコンパイルを先に始めてから、終わりを待つ（待つ間もページは固まらない） */
import { programReady, startProgram } from '@lib/gfx/gl-program';

export interface Prog {
  p: WebGLProgram;
  /** uniform の場所。1 度聞いたら覚えておく */
  u: (n: string) => WebGLUniformLocation | null;
}

/** @param src 名前ごとの、頂点シェーダとフラグメントシェーダ */
export async function programs<K extends string>(
  gl: WebGL2RenderingContext,
  src: Record<K, readonly [string, string]>,
): Promise<Record<K, Prog>> {
  const started = (Object.keys(src) as K[]).map((k) => [k, startProgram(gl, src[k][0], src[k][1])] as const),
    out = {} as Record<K, Prog>;
  for (const [k, p] of started) {
    await programReady(gl, p);
    const memo = new Map<string, WebGLUniformLocation | null>();
    out[k] = {
      p,
      u: (n) => {
        let at = memo.get(n);
        if (at === undefined) {
          at = gl.getUniformLocation(p, n);
          memo.set(n, at);
        }
        return at;
      },
    };
  }
  return out;
}
