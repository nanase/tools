import { describe, expect, it } from 'vitest';
import { HaloRenderer } from '../src/tools/halo/render';
import { canvasOf, fakeRenderGL } from './helpers/fake-gl';

/**
 * 頂点バッファの作成・削除を数える文脈。偽の文脈は頂点バッファを数えないので、createBuffer と deleteBuffer を差し込む
 */
function countBuffers(gl: WebGL2RenderingContext) {
  const alive = new Set<object>();
  const own: Record<string, unknown> = {
    createBuffer: () => {
      const b = {};
      alive.add(b);
      return b;
    },
    deleteBuffer: (b: object | null) => {
      if (b) alive.delete(b);
    },
  };
  const proxy = new Proxy(gl, {
    get: (t, k) => (typeof k === 'string' && k in own ? own[k] : Reflect.get(t, k)),
  });
  return { gl: proxy, buffers: () => alive.size };
}

describe('HaloRenderer の後始末', () => {
  it('多重散乱と木の表を描いたら、使い終えたプログラムをシェーダごと消す', async () => {
    const { gl, left } = fakeRenderGL();
    const r = new HaloRenderer(canvasOf(gl), 8);
    await r.ready;
    /* 残るのは追跡・空・表示の 3 本と、それぞれのシェーダ 2 本ずつ */
    expect(left()).toEqual({ programs: 3, shaders: 6 });
  });

  it('シェーダのコンパイルに失敗したら ready が断る', async () => {
    const { gl } = fakeRenderGL('fragment');
    const r = new HaloRenderer(canvasOf(gl), 8);
    await expect(r.ready).rejects.toThrow('compile log');
  });

  it('1 本のリンクに失敗したら、ほかのプログラムとテクスチャも消す', async () => {
    const { gl, left, resources } = fakeRenderGL('second');
    const r = new HaloRenderer(canvasOf(gl), 8);
    await expect(r.ready).rejects.toThrow('second log');
    expect(left()).toEqual({ programs: 0, shaders: 0 });
    expect(resources()).toEqual({ textures: 0, framebuffers: 0, vertexArrays: 0 });
  });

  it('準備が済んだ後は、使い終えた物以外を消さない', async () => {
    const { gl, resources } = fakeRenderGL();
    const r = new HaloRenderer(canvasOf(gl), 8);
    await r.ready;
    /* 全天図・空・照らされ方・多重散乱・木の表のテクスチャ 5 枚、描き先の枠 2 本、頂点配列 2 本 */
    expect(resources()).toMatchObject({ textures: 5, framebuffers: 2, vertexArrays: 2 });
  });

  it('コンストラクタが途中で投げたら、作りかけのプログラム・テクスチャ・描き先・頂点配列を消す', () => {
    /* 4 本目（多重散乱）のシェーダを作れない。前の 3 本のプログラムと、テクスチャ・枠・頂点配列は作り終えている */
    const { gl, left, resources } = fakeRenderGL('fourth');
    expect(() => new HaloRenderer(canvasOf(gl), 8)).toThrow('shader');
    expect(left()).toEqual({ programs: 0, shaders: 0 });
    expect(resources()).toEqual({ textures: 0, framebuffers: 0, vertexArrays: 0 });
  });

  it('リンクのあとの準備で投げたら、作ってある物をすべて消して ready が断る', async () => {
    const { gl, left, resources } = fakeRenderGL();
    let calls = 0;
    const broken = new Proxy(gl, {
      get(t, k) {
        /* 準備の後半の最初の呼び出し（追跡のプログラムを使う）で投げる */
        if (k === 'useProgram')
          return () => {
            if (++calls === 1) throw new Error('boom');
          };
        return Reflect.get(t, k);
      },
    });
    const r = new HaloRenderer(canvasOf(broken), 8);
    await expect(r.ready).rejects.toThrow('boom');
    expect(left()).toEqual({ programs: 0, shaders: 0 });
    expect(resources()).toEqual({ textures: 0, framebuffers: 0, vertexArrays: 0 });
  });

  it('準備に失敗したら、全画面の三角形の頂点バッファも消す', async () => {
    const { gl: base, resources } = fakeRenderGL('second');
    const { gl, buffers } = countBuffers(base);
    const r = new HaloRenderer(canvasOf(gl), 8);
    await expect(r.ready).rejects.toThrow('second log');
    expect(resources()).toEqual({ textures: 0, framebuffers: 0, vertexArrays: 0 });
    expect(buffers()).toBe(0);
  });

  it('コンストラクタが途中で投げたら、全画面の三角形の頂点バッファも消す', () => {
    const { gl: base } = fakeRenderGL('fourth');
    const { gl, buffers } = countBuffers(base);
    expect(() => new HaloRenderer(canvasOf(gl), 8)).toThrow('shader');
    expect(buffers()).toBe(0);
  });

  it('リンクのあとの準備で投げたら、全画面の三角形の頂点バッファも消す', async () => {
    const { gl: base } = fakeRenderGL();
    const { gl: counted, buffers } = countBuffers(base);
    let calls = 0;
    const broken = new Proxy(counted, {
      get(t, k) {
        if (k === 'useProgram')
          return () => {
            if (++calls === 1) throw new Error('boom');
          };
        return Reflect.get(t, k);
      },
    });
    const r = new HaloRenderer(canvasOf(broken), 8);
    await expect(r.ready).rejects.toThrow('boom');
    expect(buffers()).toBe(0);
  });

  it('準備が済んだ後は、全画面の三角形の頂点バッファを消さない', async () => {
    const { gl: base } = fakeRenderGL();
    const { gl, buffers } = countBuffers(base);
    const r = new HaloRenderer(canvasOf(gl), 8);
    await r.ready;
    expect(buffers()).toBe(1);
  });
});

describe('HaloRenderer の drawn', () => {
  const view = { proj: 0 as const, fov: 90, az: 0, alt: 30, ev: 0, only: false, sea: false };

  it('描くまでは偽で、描いたら真になる', async () => {
    const { gl } = fakeRenderGL();
    const r = new HaloRenderer(canvasOf(gl), 8);
    await r.ready;
    expect(r.drawn).toBe(false);
    r.draw(view);
    expect(r.drawn).toBe(true);
  });

  it('文脈を失ったあとの描画は、描いたと数えない', async () => {
    const { gl: base } = fakeRenderGL();
    let lost = false;
    const gl = new Proxy(base, { get: (t, k) => (k === 'isContextLost' ? () => lost : Reflect.get(t, k)) });
    const r = new HaloRenderer(canvasOf(gl), 8);
    await r.ready;
    lost = true;
    r.draw(view);
    expect(r.drawn).toBe(false);
  });
});
