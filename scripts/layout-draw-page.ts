/** レイアウト検査で WebGL の描画を省く。読み返しは記録し、描画ありで調べ直す */
export function skipWebGLDraw(): void {
  const used = new WeakSet<object>();
  const reads = new Set<string>();
  Object.defineProperty(window, '__layoutDrawReads', { value: reads });
  const mark = (name: string) => reads.add(name);
  const isGL = (canvas: unknown) => typeof canvas === 'object' && canvas !== null && used.has(canvas);
  // 子フレーム内の読み返しは親から見えないので、使うページは描画する
  const frames = new MutationObserver((changes) => {
    for (const change of changes)
      for (const node of change.addedNodes) {
        if (node instanceof Element && (node.matches('iframe,frame') || node.querySelector('iframe,frame')))
          mark('frame');
      }
  });
  frames.observe(document, { childList: true, subtree: true });
  const create = document.createElement;
  document.createElement = function (this: Document, ...args: Parameters<typeof create>) {
    if (/^(iframe|frame)$/i.test(args[0])) mark('frame');
    return Reflect.apply(create, this, args);
  } as typeof create;
  for (const C of [globalThis.WebGLRenderingContext, globalThis.WebGL2RenderingContext]) {
    if (!C) continue;
    const p = C.prototype;
    for (const name of [
      'drawArrays',
      'drawElements',
      'drawRangeElements',
      'drawArraysInstanced',
      'drawElementsInstanced',
      'clear',
      'clearBufferfv',
      'clearBufferiv',
      'clearBufferuiv',
      'clearBufferfi',
      'blitFramebuffer',
    ]) {
      if (Object.hasOwn(p, name)) Object.defineProperty(p, name, { value() {}, writable: true, configurable: true });
    }
    const read = p.readPixels;
    if (Object.hasOwn(p, 'readPixels'))
      p.readPixels = function (this: WebGLRenderingContext, ...args: Parameters<typeof read>) {
        mark('readPixels');
        return Reflect.apply(read, this, args);
      } as typeof read;
    for (const name of ['getBufferSubData'] as const) {
      const original = Reflect.get(p, name);
      if (Object.hasOwn(p, name) && typeof original === 'function')
        Reflect.set(p, name, function (this: unknown, ...args: unknown[]) {
          mark(name);
          return Reflect.apply(original, this, args);
        });
    }
    const extension = p.getExtension;
    if (Object.hasOwn(p, 'getExtension'))
      Reflect.set(p, 'getExtension', function (this: unknown, ...args: unknown[]) {
        const result = Reflect.apply(extension, this, args);
        if (result && typeof result === 'object') {
          for (const name of [
            'drawArraysInstancedANGLE',
            'drawElementsInstancedANGLE',
            'multiDrawArraysWEBGL',
            'multiDrawElementsWEBGL',
            'multiDrawArraysInstancedWEBGL',
            'multiDrawElementsInstancedWEBGL',
          ]) {
            if (typeof Reflect.get(result, name) === 'function') Reflect.set(result, name, () => {});
          }
        }
        return result;
      });
  }
  for (const C of [globalThis.HTMLCanvasElement, globalThis.OffscreenCanvas]) {
    if (!C) continue;
    const p = C.prototype;
    const get = p.getContext;
    Reflect.set(p, 'getContext', function (this: object, ...args: unknown[]) {
      const result = Reflect.apply(get, this, args);
      if (result && (args[0] === 'webgl' || args[0] === 'webgl2' || args[0] === 'experimental-webgl')) used.add(this);
      return result;
    });
    for (const name of ['toDataURL', 'toBlob', 'convertToBlob', 'transferToImageBitmap', 'captureStream'] as const) {
      const original = Reflect.get(p, name);
      if (typeof original === 'function')
        Reflect.set(p, name, function (this: object, ...args: unknown[]) {
          if (isGL(this)) mark(name);
          return Reflect.apply(original, this, args);
        });
    }
  }
  for (const C of [globalThis.CanvasRenderingContext2D, globalThis.OffscreenCanvasRenderingContext2D]) {
    if (!C) continue;
    const p = C.prototype,
      draw = p.drawImage;
    p.drawImage = function (this: CanvasRenderingContext2D, ...args: Parameters<typeof draw>) {
      const result = Reflect.apply(draw, this, args);
      if (isGL(args[0])) used.add(this.canvas);
      return result;
    } as typeof draw;
    const getImageData = p.getImageData;
    p.getImageData = function (this: CanvasRenderingContext2D, ...args: Parameters<typeof getImageData>) {
      if (isGL(this.canvas)) mark('getImageData');
      return Reflect.apply(getImageData, this, args);
    } as typeof getImageData;
  }
  const transfer = HTMLCanvasElement.prototype.transferControlToOffscreen;
  if (transfer)
    HTMLCanvasElement.prototype.transferControlToOffscreen = function () {
      mark('transferControlToOffscreen');
      return Reflect.apply(transfer, this, []);
    };
  const bitmap = globalThis.createImageBitmap;
  if (bitmap)
    globalThis.createImageBitmap = ((...args: Parameters<typeof bitmap>) => {
      if (isGL(args[0])) mark('createImageBitmap');
      return Reflect.apply(bitmap, globalThis, args);
    }) as typeof bitmap;
}

/** 指定がある回だけ、ページの読み込み前に差し込む */
export function drawPrelude(skip?: boolean): string | null {
  return skip ? `(${skipWebGLDraw})()` : null;
}
