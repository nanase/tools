/** 立体図に重ねる部品の名前と、センサの画像へ結ぶ線 */
import { clamp } from '@lib/num/clamp';
import type { Kind, Pos } from './assemble';
import { apply, type Cam, move, type P3 } from './matrix';
import { DISC } from './mechanic';
import { HOLE } from './outside';
import { isWide, PAD } from './place';
import type { SpecKey } from './sensor';

export type Zoom = 'mid' | 'near';
/** 名前・指す点（マウスの中の位置 [mm]）・名前をずらす量 [px] */
type Name = readonly [name: string, at: P3, dx: number, dy: number];
const NAMES: Record<Kind, Record<Zoom, readonly Name[]>> = {
  opt: {
    mid: [
      ['LED', [0, 9.6, 34], 60, 44],
      ['イメージセンサ', [0, 11, 8], -30, -96],
    ],
    near: [
      ['LED', [0, 12, 33], 0, -34],
      ['ライトガイド', [0, 9, 23.6], 0, -92],
      ['イメージセンサ', [0, 11.4, 9], 0, -40],
      ['レンズ', [0, 4.1, 4.4], 84, -18],
    ],
  },
  ball: {
    mid: [
      ['ボール', [-3, 20, 9], -110, 70],
      ['ローラー', [12.8, 12.5, 6], 90, 46],
      ['回転ディスク', [16, 5, DISC], 92, 34],
      ['LED', [12.8, 18, DISC - 7], 70, -100],
      ['受光素子', [12.8, 18, DISC + 4.6], -95, -130],
    ],
    near: [
      ['ボールを押さえるローラー', [-10.6, 13, 14.4], 20, -58],
      ['ボール', [2, 21, 6], -53, -60],
      ['ローラー', [13.4, 12.6, 4], 70, 78],
      ['回転ディスク', [17, 5.5, DISC], 90, 40],
      ['LED', [12.8, 19, DISC - 8], 40, -62],
      ['受光素子', [12.8, 19.6, DISC + 4.6], 0, -92],
    ],
  },
};
/** 縦長の図での名前。ずらす量は幅が TALL_W のときの値で、狭いほど視点と一緒に縮める */
const TALL: typeof NAMES = {
  opt: {
    mid: [
      ['LED', [0, 9.6, 34], 62, 30],
      ['イメージセンサ', [0, 11, 8], -18, -115],
    ],
    near: [
      ['LED', [0, 12, 33], 0, -26],
      ['ライトガイド', [0, 9, 23.6], 0, -84],
      ['イメージセンサ', [0, 11.4, 9], 0, -30],
      ['レンズ', [0, 4.1, 4.4], 24, 66],
    ],
  },
  ball: {
    mid: [
      ['ボール', [-2, 8, 14.1], -60, 17],
      ['ローラー', [12.8, 12.5, 6], 16, 52],
      ['回転ディスク', [16, 5, DISC], 35, 34],
      ['LED', [12.8, 18, DISC - 7], 52, -80],
      ['受光素子', [12.8, 18, DISC + 4.6], -68, -92],
    ],
    near: [
      ['ボールを押さえるローラー', [-10.6, 13, 14.4], 34, -122],
      ['ボール', [-2, 14, 14.1], -58, 30],
      ['ローラー', [13.4, 12.6, 4], 58, 38],
      ['回転ディスク', [17, 5.5, DISC], 4, 64],
      ['LED', [12.8, 19, DISC - 8], -10, -75],
      ['受光素子', [12.8, 19.6, DISC + 4.6], -21, -61],
    ],
  },
};
/** 縦長の図の視点と名前を決めた幅 [px]。画面の幅 412 px のときに当たる */
export const TALL_W = 372;
/** 縦長の図の高さ [px] */
export const TALL_H = 590;
/** この幅より狭い図では、文字を小さくする */
const NARROW = 700;

export interface Canvas {
  readonly g: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  readonly sans: string;
}
const place = ({ w, h }: Canvas, cam: Cam, p: P3): readonly [number, number] => {
  const [u, v] = cam.at(p);
  return [u * w, v * h];
};

/** 部品の名前。インクの色は図の色に合わせず、暗い背景に置く */
export function partNames(c: Canvas, cam: Cam, at: Pos, kind: Kind, zoom: Zoom, spec: SpecKey): void {
  const { g, w } = c,
    small = w < NARROW,
    tall = !isWide(w / c.h),
    k = tall ? Math.min(1, w / TALL_W) : 1,
    M = move(at.x, at.lift, at.z);
  g.font = `600 ${small ? 12 : 13.5}px ${c.sans}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const put: { x: number; y: number; box: number }[] = [];
  for (const [name, p, dx, dy] of (tall ? TALL : NAMES)[kind][zoom]) {
    const text = name === 'LED' && kind === 'opt' && spec === 'fast' ? '赤外線 LED' : name,
      [x, y] = place(c, cam, apply(M, p)),
      box = g.measureText(text).width + 14,
      tx = clamp(x + dx * k, box / 2 + 6, w - box / 2 - 6);
    /* 狭い図で前の名前と重なるときは、その上へずらす */
    let ty = Math.max(18, y + dy * k);
    for (const o of put) if (Math.abs(o.y - ty) < 24 && Math.abs(o.x - tx) < (o.box + box) / 2) ty = o.y - 26;
    put.push({ x: tx, y: ty, box });
    g.strokeStyle = 'rgb(240 242 238 / .8)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(tx, ty);
    g.stroke();
    g.fillStyle = '#f2f2ee';
    g.beginPath();
    g.arc(x, y, 2.6, 0, 7);
    g.fill();
    g.fillStyle = 'rgb(10 12 14 / .84)';
    g.beginPath();
    g.roundRect(tx - box / 2, ty - 12, box, 24, 5);
    g.fill();
    g.fillStyle = '#f2f2ee';
    g.fillText(text, tx, ty + 0.5);
  }
}

/** 点線の範囲の名前 */
export function rangeName(c: Canvas, cam: Cam): void {
  const { g } = c,
    [x, y] = place(c, cam, [PAD[0] + PAD[2] - 8, 0, PAD[1] + PAD[3] + 11]);
  g.save();
  g.font = `600 13px ${c.sans}`;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgb(0 0 0 / .8)';
  g.shadowBlur = 5;
  g.fillStyle = '#fff';
  g.fillText('マウスを動かせる範囲', x, y);
  g.restore();
}
/** 底のセンサから、センサの画像の点 to へ結ぶ線 */
export function sensorLine(c: Canvas, cam: Cam, at: Pos, to: readonly [number, number]): void {
  const { g } = c,
    [x, y] = place(c, cam, [at.x + HOLE[0], at.lift, at.z + HOLE[1]]);
  for (const [color, width] of [
    ['rgb(16 19 21 / .75)', 4],
    ['#fff', 1.6],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(...to);
    g.stroke();
  }
  g.fillStyle = '#fff';
  g.strokeStyle = 'rgb(16 19 21 / .8)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(x, y, 4, 0, 7);
  g.fill();
  g.stroke();
}
