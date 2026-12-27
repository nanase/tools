/**
 * 画像ファイルの読み込み（ファイルを選ぶ・領域へドロップする）。画素は RGBA 8 ビットで返す。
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

/** ファイルを画像として読む。読めなければ例外。バイト列も返すので、読む間に元のファイルのコピーを持つ */
export async function loadImage(f: File, o: LoadOpts): Promise<LoadedImage> {
  const bytes = new Uint8Array(await f.arrayBuffer());
  return { ...(await rasterize(new Blob([bytes]), f.name, o)), bytes };
}

/** loadImage と同じに読むが、ファイルをそのままデコーダへ渡し、バイト列は返さない（大きな画像でコピーを持たない） */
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

/** 大きさを持たない SVG に、ブラウザが仮定する大きさ */
const SVG_SIZE = { width: 300, height: 150 } as const;

/** 単位の無い（または px の）正の長さ。0・割合・auto・em などは null */
function plainLength(v: string | null): number | null {
  const m = /^\s*(\d+(?:\.\d+)?|\.\d+)(?:px)?\s*$/.exec(v ?? '');
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

/** viewBox の幅と高さ。無い・読めない・0 以下なら null */
function viewBoxSize(svg: Element): [number, number] | null {
  const v = svg
    .getAttribute('viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  return v?.length === 4 && v[2] > 0 && v[3] > 0 && v.every(Number.isFinite) ? [v[2], v[3]] : null;
}

/**
 * width か height が無い SVG に、大きさを書き足す。割合と auto は無いものとする。直す所が無ければ元のファイルを返す。
 * - viewBox が無ければ SVG_SIZE。書き足さないと、Chrome は引き伸ばして描くときに縦横の比を崩し、右や下を塗り残す
 * - viewBox があれば、その比に合わせる（両方無ければ SVG_SIZE の範囲に収まる大きさ。片方だけ無ければ、もう片方から比で決める）。
 *   viewBox の比しか持たない SVG は、Firefox では大きさ 0 と扱われ、読めない画像になるおそれがある
 * 文字は UTF-8 として読むので、ほかの文字コードを宣言したファイルは直さない
 */
async function sizedSvg(f: File): Promise<Blob> {
  const text = await f.text();
  if (/^<\?xml[^>]*\sencoding\s*=\s*["'](?!utf-8["'])/i.test(text)) return f;
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'),
    svg = doc.documentElement;
  if (svg.localName !== 'svg' || doc.querySelector('parsererror')) return f;
  const missing = (['width', 'height'] as const).filter((k) => /^(auto|.*%)?$/.test(svg.getAttribute(k)?.trim() ?? ''));
  if (!missing.length) return f;
  let size: Record<(typeof missing)[number], number> = SVG_SIZE;
  if (svg.hasAttribute('viewBox')) {
    const box = viewBoxSize(svg);
    if (!box) return f;
    const [vw, vh] = box,
      w = plainLength(svg.getAttribute('width')),
      h = plainLength(svg.getAttribute('height'));
    /* 片方だけ無くて、もう片方が em などで比にできないときは、ブラウザに任せる */
    if (missing.length === 1 && (missing[0] === 'width' ? h : w) === null) return f;
    const fit = Math.min(SVG_SIZE.width / vw, SVG_SIZE.height / vh);
    size = {
      width: w ?? (h === null ? vw * fit : (h * vw) / vh),
      height: h ?? (w === null ? vh * fit : (w * vh) / vw),
    };
  }
  /* 小数 2 桁に丸める。0 になる・指数表記になる極端な比は、ブラウザに任せる */
  const px = missing.map((k) => Math.round(size[k] * 100) / 100);
  if (px.some((v) => !(v > 0 && v < 1e21))) return f;
  for (const [i, k] of missing.entries()) svg.setAttribute(k, String(px[i]));
  return new Blob([new XMLSerializer().serializeToString(svg)], { type: f.type });
}

/** blob を <img> に読み込む。読めないか大きさが 0 なら例外 */
function decodeImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((ok, ng) => {
    const url = URL.createObjectURL(blob),
      im = new Image(),
      fail = () => ng(new Error('画像として読めません'));
    im.onload = () => {
      URL.revokeObjectURL(url);
      if (im.naturalWidth && im.naturalHeight) ok(im);
      else fail();
    };
    im.onerror = () => {
      URL.revokeObjectURL(url);
      fail();
    };
    im.src = url;
  });
}

/** ファイルを <img> として読む。読めないか大きさが 0 なら例外。SVG など、ビットマップとして読めない画像も受ける */
export function loadImageElement(f: File): Promise<HTMLImageElement> {
  return f.type === 'image/svg+xml' ? sizedSvg(f).then(decodeImage) : decodeImage(f);
}

export interface BindOpts {
  /**
   * ドラッグの受け方。既定は、ファイルを引きずっている間だけ領域を光らせ、領域から出たら消す。
   * false なら、何を引きずっていても領域を光らせ、子へ移るたびに消す
   */
  strictDrag?: boolean;
}

/** ファイルの選択とドロップをつなぐ。ドロップの間は領域に .drop を付ける。btn が無ければ選択のダイアログは呼び出し側が開く */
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
