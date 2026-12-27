/**
 * 候補を書き出して測る。PNG（可逆・減色）と JPEG はこのツールのエンコーダで書き、JPEG は独自のデコーダで復号して測る。
 * WebP はブラウザのエンコーダ（OffscreenCanvas.convertToBlob）で書き、ブラウザで戻して測る。
 * Worker でもメインスレッドでも動く（DOM を使わない）
 */
import { quantize, toRgba } from '@lib/imgfmt/gif/quant';
import { decode } from '@lib/imgfmt/jpeg/decoder';
import { encode } from '@lib/imgfmt/jpeg/encoder';
import { encodePng } from '@lib/imgfmt/png/png';
import { composite, errors, paletteDepth, type Rgb } from './metrics';
import { type Cand, keyOf, type Spec } from './search';

/** 測る元の画像 */
export interface Source {
  w: number;
  h: number;
  /** 元の RGBA */
  rgba: Uint8ClampedArray;
  /** 透明な所を背景色で塗った RGBA（JPEG の入力と、PSNR の基準） */
  comp: Uint8ClampedArray;
  bg: Rgb;
  /** 減色した RGBA（色の数ごと。フィルタを変えて書き直すときに使い回す） */
  quant: Map<number, Uint8ClampedArray>;
}

export function source(w: number, h: number, rgba: Uint8ClampedArray, bg: Rgb): Source {
  return { w, h, rgba, comp: composite(rgba, bg), bg, quant: new Map() };
}

/** IDAT を分けない（チャンクの見出しの 12 バイトを増やさない） */
const IDAT_SIZE = 1 << 30;

const cand = (s: Spec, bytes: Uint8Array, e: { rgb: number; y: number; max: number }): Cand => ({
  key: keyOf(s),
  spec: s,
  size: bytes.length,
  bytes,
  psnrRgb: e.rgb,
  psnrY: e.y,
  maxErr: e.max,
});

/** 可逆の PNG。色の型で元の色や α を保てなければ null */
function png(src: Source, s: Extract<Spec, { f: 'png' }>): Cand | null {
  const r = encodePng(src.rgba, src.w, src.h, {
    colorType: s.ct,
    bitDepth: s.depth,
    filter: s.filter,
    level: s.level,
    trace: false,
    idatSize: IDAT_SIZE,
  });
  if (!r.ok || r.loss.color || r.loss.alpha) return null;
  return cand(s, r.bytes, { rgb: Infinity, y: Infinity, max: 0 });
}

/** 減色した PNG。元の色がすでに色の数以下なら（可逆の PNG と同じなので）null */
function pq(src: Source, s: Extract<Spec, { f: 'pq' }>): Cand | null {
  let px = src.quant.get(s.colors);
  if (!px) {
    const q = quantize(src.rgba, src.w, src.h, { colors: s.colors, dither: false });
    if (q.exact) return null;
    px = toRgba(q.idx, q.pal, q.transparent);
    src.quant.set(s.colors, px);
  }
  const r = encodePng(px, src.w, src.h, {
    colorType: 3,
    bitDepth: paletteDepth(s.colors),
    filter: s.filter,
    level: s.level,
    trace: false,
    idatSize: IDAT_SIZE,
  });
  if (!r.ok) return null;
  return cand(s, r.bytes, errors(composite(px, src.bg), src.comp));
}

/** JPEG（ハフマン表はこの画像に合わせて作る）。独自のデコーダ（色差は線形で補間）で復号して測る */
function jpeg(src: Source, s: Extract<Spec, { f: 'jpeg' }>): Cand {
  const e = encode(src.comp, src.w, src.h, { q: s.q, sub: s.sub, qt: 'k', huff: 'opt' });
  return cand(s, e.bytes, errors(decode(e.bytes, 'lin').rgba, src.comp));
}

/** 2D の文脈を持つ OffscreenCanvas */
function canvas2d(w: number, h: number): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const c = new OffscreenCanvas(w, h),
    x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('canvas を使えません');
  return [c, x];
}

/** ブラウザで戻した RGBA */
export async function decodeNative(bytes: Uint8Array, type: string): Promise<Uint8ClampedArray> {
  const bmp = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const [, x] = canvas2d(bmp.width, bmp.height);
  x.drawImage(bmp, 0, 0);
  bmp.close();
  return x.getImageData(0, 0, x.canvas.width, x.canvas.height).data;
}

/** WebP（ブラウザのエンコーダ）。書き出せなければ（別の形式が返れば）null */
async function webp(src: Source, s: Extract<Spec, { f: 'webp' }>): Promise<Cand | null> {
  const [c, x] = canvas2d(src.w, src.h);
  x.putImageData(new ImageData(src.rgba as Uint8ClampedArray<ArrayBuffer>, src.w, src.h), 0, 0);
  const blob = await c.convertToBlob({ type: 'image/webp', quality: s.q / 100 });
  if (blob.type !== 'image/webp') return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return cand(s, bytes, errors(composite(await decodeNative(bytes, 'image/webp'), src.bg), src.comp));
}

/** WebP を書き出せるか（書き出せないブラウザは PNG を返す） */
export async function canWebp(): Promise<boolean> {
  try {
    if (typeof OffscreenCanvas === 'undefined') return false;
    const c = new OffscreenCanvas(1, 1);
    c.getContext('2d');
    return (await c.convertToBlob({ type: 'image/webp' })).type === 'image/webp';
  } catch {
    return false;
  }
}

/** 書き出して測る */
export async function measure(src: Source, s: Spec): Promise<Cand | null> {
  switch (s.f) {
    case 'png':
      return png(src, s);
    case 'pq':
      return pq(src, s);
    case 'jpeg':
      return jpeg(src, s);
    case 'webp':
      return webp(src, s);
  }
}
