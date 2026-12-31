/**
 * フォーカシングマスクのページの画像の入力: マスクにする画像と光源の画像を、選ぶかドロップして読み込む。
 * 読んだ画像は縮めて保存し、開き直したときに戻す
 */

import type { Choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { store } from '@lib/ui/store';
import { storedRecord } from '@lib/ui/stored';
import type { MaskImage, MaskKind } from './mask';
import type { SrcKind } from './params';
import { luminance, SRC_N, toRaster } from './raster';
import type { Raster } from './source';

/** 画像の入力が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ImageInputCtx {
  mk$: Choice<MaskKind>;
  src$: Choice<SrcKind>;
  /** 入力を組み立て終えたか */
  ready(): boolean;
  schedule(): void;
  setSrc(v: SrcKind): void;
}

/** 保存した画像。ほかのサイトから画像を読まないよう、画像のデータそのものを持つ URL だけを使う */
function storedImage(k: string): { name: string; url: string } | null {
  const v = storedRecord(k);
  if (typeof v?.url !== 'string' || !/^data:image\/(png|jpeg);base64,/.test(v.url)) return null;
  return { name: typeof v.name === 'string' ? v.name : '', url: v.url };
}

export function createImageInput(hooks: ImageInputCtx) {
  const { mk$, src$ } = hooks;
  /* ---------- 画像のマスク ---------- */
  let src: { L: Float32Array; name: string; id: number } | null = null,
    srcId = 0,
    mimg: MaskImage | undefined;
  /** しきい値と光を通す色から、透過率の画像を作る（境目は明るさ ±4 % でぼかす） */
  function maskImage(thr: number, white: boolean): MaskImage | undefined {
    if (!src) return undefined;
    const key = `${src.id}:${thr}:${white ? 'w' : 'b'}`;
    if (mimg?.key === key) return mimg;
    const t = thr / 100,
      w = 0.04,
      a = new Float32Array(SRC_N * SRC_N);
    for (let i = 0; i < a.length; i++) {
      const v = Math.max(0, Math.min(1, (src.L[i] - t) / (2 * w) + 0.5));
      a[i] = white ? v : 1 - v;
    }
    mimg = { n: SRC_N, a, key };
    return mimg;
  }
  /** 開き直したときに戻すため、明るさを 256 画素の PNG にして保存する */
  function keepImage(name: string): void {
    if (!src) return;
    const n = 256,
      cv = document.createElement('canvas');
    cv.width = cv.height = n;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const im = ctx.createImageData(n, n),
      k = SRC_N / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const v = Math.round(255 * src.L[Math.floor((j + 0.5) * k) * SRC_N + Math.floor((i + 0.5) * k)]),
          q = (j * n + i) * 4;
        im.data[q] = im.data[q + 1] = im.data[q + 2] = v;
        im.data[q + 3] = 255;
      }
    ctx.putImageData(im, 0, 0);
    try {
      store('img', { name, url: cv.toDataURL('image/png') });
    } catch {
      /* 保存できなくても、このページを開いている間は使える */
    }
  }
  async function loadFile(f: File): Promise<void> {
    txt('#mf-m', '');
    try {
      const bm = await createImageBitmap(f);
      src = { L: luminance(bm, bm.width, bm.height), name: f.name, id: ++srcId };
      bm.close();
      keepImage(f.name);
      if (mk$.value !== 'image') mk$.set('image');
      hooks.schedule();
    } catch {
      txt('#mf-m', '画像を読み込めませんでした。PNG・JPEG・WebP・GIF などを選んでください。');
    }
  }
  /** 保存した画像を戻す */
  function restoreImage(): void {
    const v = storedImage('img');
    if (!v) return;
    const im = new Image();
    im.onload = () => {
      src = { L: luminance(im, im.naturalWidth, im.naturalHeight), name: v.name, id: ++srcId };
      if (hooks.ready()) hooks.schedule();
    };
    im.src = v.url;
  }
  {
    const inp = $<HTMLInputElement>('#mf-in'),
      mf = $('#mf');
    inp.addEventListener('change', () => {
      const f = inp.files?.[0];
      if (f) void loadFile(f);
      inp.value = '';
    });
    mf.addEventListener('dragover', (e) => {
      if (mk$.value !== 'image') return;
      e.preventDefault();
      mf.classList.add('drag');
    });
    mf.addEventListener('dragleave', () => mf.classList.remove('drag'));
    mf.addEventListener('drop', (e) => {
      mf.classList.remove('drag');
      const f = e.dataTransfer?.files?.[0];
      if (mk$.value !== 'image' || !f) return;
      e.preventDefault();
      void loadFile(f);
    });
  }

  /* ---------- 光源の画像 ---------- */
  let srcImg: { img: Raster; name: string; id: number } | null = null;
  /** 開き直したときに戻すため、長い辺 512 画素の JPEG にして保存する */
  function keepSrc(bm: ImageBitmap, name: string): void {
    const k = Math.min(1, 512 / Math.max(bm.width, bm.height)),
      cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(bm.width * k));
    cv.height = Math.max(1, Math.round(bm.height * k));
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(bm, 0, 0, cv.width, cv.height);
    try {
      store('srcimg', { name, url: cv.toDataURL('image/jpeg', 0.9) });
    } catch {
      /* 保存できなくても、このページを開いている間は使える */
    }
  }
  async function loadSrcFile(f: File): Promise<void> {
    txt('#src-m', '');
    try {
      const bm = await createImageBitmap(f);
      srcImg = { img: toRaster(bm, bm.width, bm.height), name: f.name, id: ++srcId };
      keepSrc(bm, f.name);
      bm.close();
      if (src$.value !== 'image') {
        src$.choose('image');
        hooks.setSrc('image');
      } else hooks.schedule();
    } catch {
      txt('#src-m', '画像を読み込めませんでした。PNG・JPEG・WebP・GIF などを選んでください。');
    }
  }
  /** 保存した光源の画像を戻す */
  function restoreSrc(): void {
    const v = storedImage('srcimg');
    if (!v) return;
    const im = new Image();
    im.onload = () => {
      srcImg = { img: toRaster(im, im.naturalWidth, im.naturalHeight), name: v.name, id: ++srcId };
      if (hooks.ready()) hooks.schedule();
    };
    im.src = v.url;
  }
  {
    const inp = $<HTMLInputElement>('#src-in'),
      sv = $('#sv');
    inp.addEventListener('change', () => {
      const f = inp.files?.[0];
      if (f) void loadSrcFile(f);
      inp.value = '';
    });
    sv.addEventListener('dragover', (e) => {
      if (src$.value !== 'image') return;
      e.preventDefault();
      sv.classList.add('drag');
    });
    sv.addEventListener('dragleave', () => sv.classList.remove('drag'));
    sv.addEventListener('drop', (e) => {
      sv.classList.remove('drag');
      const f = e.dataTransfer?.files?.[0];
      if (src$.value !== 'image' || !f) return;
      e.preventDefault();
      void loadSrcFile(f);
    });
  }

  return {
    maskImage,
    mask: () => src,
    light: () => srcImg,
    restoreMask: restoreImage,
    restoreLight: restoreSrc,
  };
}
