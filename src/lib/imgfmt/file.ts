/**
 * 画像ファイルの読み込み（ファイルを選ぶ・枠へ落とす）。画素は RGBA 8 ビットで返す。
 * JPEG・PNG・GIF・画像の破損・画像の縮小・畳み込み・デモザイク・法線マップのページで使う
 */

/** 読み込んだ画像の画素 */
export interface LoadedPixels {
  w: number;
  h: number;
  rgba: Uint8ClampedArray<ArrayBuffer>;
  /** 元の大きさ（縮小する前） */
  W: number;
  H: number;
  /** 拡張子を除いたファイル名（保存するファイル名の元） */
  name: string;
}

/** 読み込んだ画像と、元のファイルのバイト列 */
export interface LoadedImage extends LoadedPixels {
  /** ファイルのバイト列 */
  bytes: Uint8Array;
}

export interface LoadOpts {
  /** 長い辺がこれを超えるなら縮小する */
  maxSide: number;
  /** 透明な所を塗る色（省けば透明のまま） */
  bg?: string;
  /** createImageBitmap へ渡す設定（省けば α と色空間を変えずに読む。{} でブラウザの既定） */
  bitmap?: ImageBitmapOptions;
  /** 縮小して描くときの補間（省けば high） */
  smoothing?: ImageSmoothingQuality;
}

/** ファイルを画像として読む。読めなければ例外。バイト列も返すので、読む間に元のファイルの写しを持つ */
export async function loadImage(f: File, o: LoadOpts): Promise<LoadedImage> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  return { ...(await rasterize(new Blob([bytes]), f.name, o)), bytes };
}

/** loadImage と同じに読むが、ファイルをそのままデコーダへ渡し、バイト列は返さない（大きな画像で写しを持たない） */
export function loadPixels(f: File, o: LoadOpts): Promise<LoadedPixels> {
  return rasterize(f, f.name, o);
}

async function rasterize(src: Blob, fileName: string, o: LoadOpts): Promise<LoadedPixels> {
  const bmp = await createImageBitmap(src, o.bitmap ?? { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const W = bmp.width,
    H = bmp.height,
    s = Math.min(1, o.maxSide / Math.max(W, H)),
    w = Math.max(1, Math.round(W * s)),
    h = Math.max(1, Math.round(H * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('canvas を使えません');
  if (o.bg) {
    x.fillStyle = o.bg;
    x.fillRect(0, 0, w, h);
  }
  x.imageSmoothingQuality = o.smoothing ?? 'high';
  x.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return { w, h, W, H, rgba: x.getImageData(0, 0, w, h).data, name: fileName.replace(/\.[^.]*$/, '') || 'image' };
}

/** ファイルを <img> として読む。読めなければ例外。SVG など、ビットマップとして読めない画像も受ける */
export function loadImageElement(f: File): Promise<HTMLImageElement> {
  return new Promise((ok, ng) => {
    const url = URL.createObjectURL(f),
      im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      ok(im);
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      ng(new Error('画像として読めません'));
    };
    im.src = url;
  });
}

export interface BindOpts {
  /**
   * ドラッグの受け方。既定は、ファイルを引きずっている間だけ枠を光らせ、枠から出たら消す。
   * false なら、何を引きずっていても枠を光らせ、子へ移るたびに消す
   */
  strictDrag?: boolean;
}

/** ファイルの選択とドロップをつなぐ。ドロップの間は枠に .drop を付ける。btn が無ければ選択の窓は呼び出し側が開く */
export function bindFileInput(
  btn: HTMLElement | null,
  input: HTMLInputElement,
  panels: readonly HTMLElement[],
  onFile: (f: File) => void,
  o: BindOpts = {},
): void {
  const strict = o.strictDrag ?? true;
  btn?.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const f = input.files?.[0];
    input.value = '';
    if (f) onFile(f);
  });
  for (const p of panels) {
    p.addEventListener('dragover', (e) => {
      if (strict && !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      p.classList.add('drop');
    });
    p.addEventListener('dragleave', (e) => {
      if (!strict || !p.contains(e.relatedTarget as Node | null)) p.classList.remove('drop');
    });
    p.addEventListener('drop', (e) => {
      e.preventDefault();
      p.classList.remove('drop');
      const f = e.dataTransfer?.files[0];
      if (f) onFile(f);
    });
  }
}

/** バイト列をファイルとして保存させる */
export function saveBytes(b: Uint8Array, type: string, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([b as Uint8Array<ArrayBuffer>], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
