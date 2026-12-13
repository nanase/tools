import { describe, expect, it } from 'vitest';
import { HaloRenderer } from '../src/tools/halo/render';
import { canvasOf, fakeRenderGL } from './helpers/fake-gl';

describe('HaloRenderer の後始末', () => {
  it('多重散乱の表を描いたら、使い終えたプログラムをシェーダごと消す', async () => {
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
});
