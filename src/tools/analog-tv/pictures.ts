/** テレビに映す映像。動く映像と写真は public/analog-tv/ から読み、絵はここで描く */
import type { PickItem } from '@lib/ui/pick-menu';
import { PH, type Picture, PW } from './ntsc';
import { Clip, stillPicture, VR, VW } from './video';

export type PicId = 'train' | 'trout' | 'mill' | 'geyser' | 'port' | 'card';
/** 初めに映す映像 */
export const FIRST: PicId = 'train';
export const PICS: readonly PickItem<PicId>[] = [
  { v: 'train', name: '車窓の景色', tag: '動画', note: '1 秒 60 コマの撮影' },
  { v: 'trout', name: '泳ぐマス', tag: '動画', note: '1 秒 30 コマの撮影' },
  { v: 'mill', name: '回る風車', tag: 'アニメーション', note: '羽根の縁に出る飛び越し走査のずれ' },
  { v: 'geyser', name: '間欠泉', tag: '写真', note: '青空と湯気' },
  { v: 'port', name: '港', tag: 'イラスト', note: '鮮やかな色とはっきりした輪郭' },
  { v: 'card', name: '文字と線', tag: 'イラスト', note: '細かい模様の映り方' },
];

type G = CanvasRenderingContext2D;
const poly = (g: G, c: string, p: readonly number[]): void => {
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.closePath();
  g.fill();
};
const oval = (g: G, c: string, x: number, y: number, rx: number, ry = rx): void => {
  g.fillStyle = c;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, 7);
  g.fill();
};
/** 上から下へのぼかし */
const down = (g: G, y0: number, y1: number, colors: readonly string[]): CanvasGradient => {
  const q = g.createLinearGradient(0, y0, 0, y1);
  for (const [i, c] of colors.entries()) q.addColorStop(i / (colors.length - 1), c);
  return q;
};

/** 夕方の港（640 × 480 の座標） */
function port(g: G): void {
  g.fillStyle = down(g, 0, 300, ['#3d6fae', '#7fa6c9', '#f0c79a', '#f3a56a']);
  g.fillRect(0, 0, 640, 300);
  oval(g, '#fff1c8', 214, 244, 34);
  for (const [x, y, w] of [
    [90, 92, 74],
    [150, 104, 60],
    [430, 64, 86],
    [500, 78, 64],
    [330, 140, 52],
  ])
    oval(g, 'rgba(255,244,232,.75)', x, y, w, w * 0.16);
  poly(g, '#5a6f8c', [0, 300, 0, 262, 70, 236, 150, 262, 250, 286, 330, 300]);
  poly(g, '#47597a', [360, 300, 440, 270, 540, 240, 640, 226, 640, 300]);
  /* 海と、日の光の道 */
  g.fillStyle = down(g, 300, 480, ['#e29a6b', '#5c7d9e', '#254a72', '#17324f']);
  g.fillRect(0, 300, 640, 180);
  g.fillStyle = 'rgba(255,238,196,.75)';
  for (let i = 0; i < 15; i++) {
    const w = 26 + ((i * 37) % 38);
    g.fillRect(214 - w / 2 + ((i * 17) % 15) - 7, 305 + i * 10, w, 3.4);
  }
  g.fillStyle = 'rgba(220,235,245,.35)';
  for (let i = 0; i < 26; i++) g.fillRect((i * 97) % 620, 322 + ((i * 53) % 150), 24 + ((i * 11) % 30), 2.4);
  /* 岬と灯台 */
  poly(g, '#3a3f3d', [404, 480, 430, 404, 486, 372, 560, 362, 640, 372, 640, 480]);
  poly(g, '#59605a', [430, 404, 486, 372, 560, 362, 640, 372, 640, 384, 560, 376, 490, 388]);
  const side = (y: number): readonly [number, number] => {
    const k = 20 + (14 * (y - 130)) / 240;
    return [530 - k, 530 + k];
  };
  for (let i = 0; i < 6; i++) {
    const y = 130 + i * 40;
    const [a, b] = side(y);
    const [c, d] = side(y + 40);
    poly(g, i % 2 ? '#c8372d' : '#f4f1e8', [a, y, b, y, d, y + 40, c, y + 40]);
  }
  poly(g, 'rgba(0,0,0,.2)', [538, 130, 550, 130, 564, 370, 545, 370]);
  g.fillStyle = '#2b3036';
  g.fillRect(500, 122, 60, 9);
  g.fillRect(511, 82, 5, 42);
  g.fillRect(544, 82, 5, 42);
  g.fillStyle = '#ffe48a';
  g.fillRect(516, 88, 28, 34);
  poly(g, '#a52b24', [504, 86, 530, 60, 556, 86]);
  /* 帆の船 */
  poly(g, '#ffffff', [320, 196, 320, 352, 252, 352]);
  poly(g, '#e2574a', [328, 214, 328, 352, 384, 352]);
  g.fillStyle = '#4a3526';
  g.fillRect(321, 186, 6, 176);
  poly(g, '#23507d', [240, 360, 402, 360, 380, 392, 262, 392]);
  g.fillStyle = '#f4f1e8';
  g.fillRect(247, 366, 148, 6);
}
/** 回る風車の絵の数。羽根は 4 枚なので、90° 回ると初めの絵に戻る */
const TURN = 48;
/** 回る風車（640 × 480 の座標）。turn は 90° を 1 とする回転 */
function mill(g: G, turn: number): void {
  g.fillStyle = down(g, 0, 360, ['#3f8fd2', '#8cc4e8', '#e4f1f4']);
  g.fillRect(0, 0, 640, 380);
  for (const [x, y, w] of [
    [110, 96, 84],
    [170, 84, 56],
    [540, 150, 78],
  ])
    oval(g, '#f7fbfb', x, y, w, w * 0.17);
  poly(g, '#7fb069', [0, 372, 160, 344, 330, 366, 480, 340, 640, 362, 640, 480, 0, 480]);
  for (let i = 0; i < 9; i++) {
    const x = i * 84 - 40;
    poly(g, ['#d23b32', '#e6c93a', '#5b9a48'][i % 3], [
      x,
      480,
      x + 84,
      480,
      330 + (i - 3) * 30,
      392,
      300 + (i - 3) * 30,
      392,
    ]);
  }
  /* 塔 */
  poly(g, '#e9e4d6', [292, 214, 348, 214, 376, 412, 264, 412]);
  poly(g, 'rgba(0,0,0,.14)', [326, 214, 348, 214, 376, 412, 338, 412]);
  poly(g, '#7a3a2c', [284, 216, 300, 172, 340, 172, 356, 216]);
  g.fillStyle = '#4a3526';
  g.fillRect(304, 366, 32, 46);
  oval(g, '#33475b', 320, 280, 11);
  /* 羽根 */
  g.save();
  g.translate(320, 196);
  g.rotate((turn * Math.PI) / 2 + 0.3);
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2);
    g.fillStyle = '#fdfdfb';
    g.fillRect(0, -172, 34, 138);
    g.fillStyle = '#3b2a20';
    g.fillRect(-4, -178, 8, 178);
    for (let k = 0; k < 6; k++) g.fillRect(0, -172 + k * 26.8, 34, 4);
    g.fillRect(32, -172, 4, 138);
  }
  oval(g, '#3b2a20', 0, 0, 13);
  g.restore();
}
/** 文字・細かい縦の線・色の丸 */
function card(g: G): void {
  g.fillStyle = '#20242a';
  g.fillRect(0, 0, 640, 480);
  g.fillStyle = '#e9ebe6';
  g.fillRect(34, 34, 572, 412);
  g.fillStyle = '#20242a';
  g.font = '800 132px "Hiragino Sans","Noto Sans JP",sans-serif';
  g.textAlign = 'center';
  g.fillText('テレビ', 320, 176);
  for (const [k, w] of [6, 4, 2.6, 1.8, 1.35].entries())
    for (let i = 0; i < 48 / w; i++) g.fillRect(76 + k * 100 + i * w * 1.72, 214, w * 0.86, 74);
  for (const [i, c] of ['#d23b32', '#e8902c', '#e6c93a', '#3fa24c', '#2f6fd0', '#7a49b0'].entries())
    oval(g, c, 101 + i * 88, 356, 36);
  g.fillStyle = '#20242a';
  g.fillRect(66, 412, 508, 5);
}

const context = (w: number, h: number): G => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv.getContext('2d', { willReadFrequently: true }) as G;
};
async function bitmap(name: string, signal: AbortSignal): Promise<ImageBitmap> {
  const url = `${import.meta.env.BASE_URL}analog-tv/${name}.avif`;
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return createImageBitmap(await r.blob());
}
/** ほかの処理に譲る */
const rest = (): Promise<void> => new Promise((r) => setTimeout(r));

/** 動く映像は、30 フィールドを横 5・縦 6 に並べた画像を 8 枚読む */
const SHEETS = 8;
const COLS = 5;
const PER = 30;

/**
 * 映像を用意する。用意できるたびに show を呼び、すべて読み終えると返る。
 * 動く映像は初めの 0.5 秒ぶんが届いた所で映し、続きを読みながら足していく
 */
export async function load(id: PicId, signal: AbortSignal, show: (p: Picture) => void): Promise<void> {
  if (id === 'port' || id === 'card') {
    const g = context(PW, PH);
    g.scale(PW / 640, PH / 480);
    (id === 'port' ? port : card)(g);
    show(stillPicture(g.getImageData(0, 0, PW, PH).data));
    return;
  }
  if (id === 'geyser') {
    const bmp = await bitmap(id, signal);
    const g = context(PW, PH);
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, PW, PH);
    bmp.close();
    show(stillPicture(g.getImageData(0, 0, PW, PH).data));
    return;
  }
  const clip = new Clip();
  if (id === 'mill') {
    /* 1 フィールドごとに少し回した絵を描き、上から 1 行おきに使う */
    const g = context(VW, 2 * VR);
    g.scale(VW / 640, (2 * VR) / 480);
    const half = new Uint8ClampedArray(VW * VR * 4);
    const line = VW * 4;
    for (let k = 0; k < TURN; k++) {
      mill(g, k / TURN);
      const { data } = g.getImageData(0, 0, VW, 2 * VR);
      for (let r = 0; r < VR; r++) {
        const at = (2 * r + (k & 1)) * line;
        half.set(data.subarray(at, at + line), r * line);
      }
      clip.add(half);
      if (k % 4 === 3) await rest();
      if (signal.aborted) return;
    }
    show(clip);
    return;
  }
  const g = context(VW, VR);
  for (let k = 1; k <= SHEETS; k++) {
    const bmp = await bitmap(`${id}-${k}`, signal);
    for (let i = 0; i < PER; i++) {
      if (signal.aborted) return bmp.close();
      g.drawImage(bmp, -(i % COLS) * VW, -Math.floor(i / COLS) * VR);
      clip.add(g.getImageData(0, 0, VW, VR).data);
      if (i % 3 === 2) await rest();
    }
    bmp.close();
    if (k === 1) show(clip);
  }
}
