/**
 * マンデルブロ集合の描画の作成。WebGL2 や浮動小数点の描画が使えないときだけ null を返し、
 * ほかの失敗は握りつぶさない
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Renderer } from '../src/tools/mandelbrot/render';
import { canvasOf, fakeRenderGL } from './helpers/fake-gl';

afterEach(() => vi.useRealTimers());

const canvasWith = (getContext: () => unknown) => ({ getContext }) as unknown as HTMLCanvasElement;

describe('Renderer.create', () => {
  it('WebGL2 の文脈が取れなければ null を返す', async () => {
    expect(await Renderer.create(canvasWith(() => null))).toBeNull();
  });

  it('浮動小数点の描画が使えなければ null を返す', async () => {
    const gl = { getExtension: () => null };
    expect(await Renderer.create(canvasWith(() => gl))).toBeNull();
  });

  it('文脈を取る段で別の例外が出たら、そのまま投げる', async () => {
    const boom = new Error('SecurityError');
    await expect(
      Renderer.create(
        canvasWith(() => {
          throw boom;
        }),
      ),
    ).rejects.toBe(boom);
  });

  it('使える環境なら描画を返す', async () => {
    vi.useFakeTimers();
    const { gl } = fakeRenderGL();
    const made = Renderer.create(canvasOf(gl));
    await vi.advanceTimersByTimeAsync(500);
    expect(await made).toBeInstanceOf(Renderer);
  });
});
