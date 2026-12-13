import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoonRenderer } from '../src/tools/moon/render';
import { canvasOf, fakeRenderGL } from './helpers/fake-gl';

afterEach(() => vi.unstubAllGlobals());

describe('MoonRenderer.load の後始末', () => {
  it('前処理に使ったプログラムを、シェーダごと消す', async () => {
    const { gl, left } = fakeRenderGL();
    const r = new MoonRenderer(canvasOf(gl));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, blob: async () => new Blob() })),
    );
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ close: () => undefined })),
    );
    await r.load('color.jpg', 'height.png');
    expect(r.ready).toBe(true);
    /* 残るのは月を描く 1 本と、そのシェーダ 2 本 */
    expect(left()).toEqual({ programs: 1, shaders: 2 });
  });
});
