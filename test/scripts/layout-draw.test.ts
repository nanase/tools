import { afterEach, describe, expect, it, vi } from 'vitest';
import { DrawReadback, recheckWithDraw, shouldSkipDraw, withDrawFallback } from '../../scripts/layout-draw';
import { drawPrelude, skipWebGLDraw } from '../../scripts/layout-draw-page';
import { skipDrawFingerprint } from '../../scripts/local-checks-scope';

afterEach(() => vi.unstubAllGlobals());

describe('描画の省略', () => {
  it('描画だけを省き、読み返しと WebGL の canvas の転用を記録する', () => {
    const draw = vi.fn(),
      read = vi.fn(),
      image = vi.fn(),
      pixels = vi.fn(),
      extensionDraw = vi.fn();
    class GL {
      drawArrays() {
        draw();
      }
      readPixels() {
        read();
      }
      texImage2D(value: unknown) {
        image(value);
      }
      getExtension() {
        return { drawArraysInstancedANGLE: extensionDraw };
      }
    }
    // 実際のブラウザと同じく、描画関数はプロトタイプにある
    class Canvas {
      getContext(_kind?: string) {
        return new GL();
      }
      toDataURL() {
        return 'data:';
      }
      toBlob() {
        return 'blob';
      }
      transferControlToOffscreen() {
        return {};
      }
    }
    class Context2D {
      drawImage(value: unknown) {
        pixels(value);
      }
    }
    const page = {};
    vi.stubGlobal('window', page);
    vi.stubGlobal('document', { createElement: vi.fn() });
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe() {}
      },
    );
    vi.stubGlobal('WebGLRenderingContext', GL);
    vi.stubGlobal('WebGL2RenderingContext', undefined);
    vi.stubGlobal('HTMLCanvasElement', Canvas);
    vi.stubGlobal('OffscreenCanvas', undefined);
    vi.stubGlobal('CanvasRenderingContext2D', Context2D);
    vi.stubGlobal('OffscreenCanvasRenderingContext2D', undefined);
    vi.stubGlobal('Worker', class Worker {});
    vi.stubGlobal('createImageBitmap', vi.fn());
    skipWebGLDraw();
    const canvas = new Canvas();
    const gl = canvas.getContext();
    // getContext の実際の呼び出しには種別を渡す
    canvas.getContext('webgl');
    GL.prototype.drawArrays.call(gl);
    expect(draw).not.toHaveBeenCalled();
    GL.prototype.getExtension.call(gl).drawArraysInstancedANGLE();
    expect(extensionDraw).not.toHaveBeenCalled();
    GL.prototype.readPixels.call(gl);
    GL.prototype.texImage2D.call(gl, canvas);
    canvas.toDataURL();
    canvas.toBlob();
    createImageBitmap(canvas as unknown as HTMLCanvasElement);
    new Worker('test');
    Context2D.prototype.drawImage.call(new Context2D(), canvas);
    expect(read).toHaveBeenCalledOnce();
    expect((page as { __layoutDrawReads?: Set<string> }).__layoutDrawReads).toEqual(
      new Set(['readPixels', 'texImage2D', 'toDataURL', 'toBlob', 'createImageBitmap', 'Worker', 'drawImage']),
    );
  });
});

describe('省略一覧の指紋', () => {
  it('変えたページだけ変わり、読めない一覧は全体で数える', () => {
    const a = "export const SKIP_DRAW = ['a', 'b'] as const;";
    const b = "export const SKIP_DRAW = ['a'] as const;";
    expect(skipDrawFingerprint(a, 'a')).toBe(skipDrawFingerprint(b, 'a'));
    expect(skipDrawFingerprint(a, 'b')).not.toBe(skipDrawFingerprint(b, 'b'));
    const unknown = 'export const SKIP_DRAW = other;';
    expect(skipDrawFingerprint(unknown, 'a')).toBe(unknown);
  });
});

describe('開き直し', () => {
  it('読み返し後は描画ありで初めから調べ直す', async () => {
    const run = vi.fn(async (skip: boolean) => {
      if (skip) throw new DrawReadback(['readPixels']);
      return 'drawn';
    });
    expect(await withDrawFallback(true, run)).toEqual({ result: 'drawn', reads: ['readPixels'] });
    expect(run.mock.calls).toEqual([[true], [false]]);
  });
  it('崩れの再確認は描画して開く', async () => {
    const visit = vi.fn(async (skip: boolean) => skip);
    expect(await recheckWithDraw(visit)).toBe(false);
    expect(visit).toHaveBeenCalledWith(false);
  });
  it('読み返し以外の失敗を隠さない', async () => {
    const failure = new Error('failed');
    await expect(
      withDrawFallback(true, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
  });
  it('一覧外・描画指定・撮影では描画する', () => {
    expect(shouldSkipDraw('a', ['a'], false, false)).toBe(true);
    expect(shouldSkipDraw('b', ['a'], false, false)).toBe(false);
    expect(shouldSkipDraw('a', ['a'], true, false)).toBe(false);
    expect(shouldSkipDraw('a', ['a'], false, true)).toBe(false);
  });
  it('既定では描画の差し込みをしない', () => {
    expect(drawPrelude()).toBeNull();
    expect(drawPrelude(false)).toBeNull();
    expect(drawPrelude(true)).toContain('skipWebGLDraw');
  });
});
