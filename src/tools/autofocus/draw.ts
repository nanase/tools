/** 図の色・文字・矢印と、ピントの位置の目盛り。図はテーマによらず黒地に描く */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { imageAt, S_MAX, S_MIN } from './optic';

export const COL = {
  /** 左側と右側を通った光 */
  L: '#ff9b3d',
  R: '#46b6f6',
  ink: '#e6e8e4',
  ink2: '#aab3b8',
  ink3: '#838c93',
  line: '#2b3237',
  line2: '#48525a',
  ok: '#6fdc8c',
  ng: '#ff7a6b',
  /** 位相差方式とコントラスト方式 */
  phase: '#7ee29a',
  contrast: '#f58ad0',
} as const;
export const MONO = '500 11px "Fira Mono", ui-monospace, monospace';
export const SANS = '500 12px system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif';
type C = CanvasRenderingContext2D;
export type P2 = readonly [number, number];

/** キャンバスを表示の大きさに合わせて消し、CSS の px で描けるようにする。まだ表示されていなければ null */
export function sized(cv: HTMLCanvasElement, max = 2): { c: C; w: number; h: number; k: number } | null {
  const { width: w, height: h } = cv.getBoundingClientRect(),
    k = pixelRatio(max);
  if (!w || !h) return null;
  const c = fitContext(cv, w, h, k, 1);
  if (!c) return null;
  c.clearRect(0, 0, w, h);
  return { c, w, h, k };
}
export interface TextOptions {
  col?: string;
  align?: CanvasTextAlign;
  font?: string;
  /** 図の上に重ねる文字の、暗い縁取り */
  halo?: boolean;
}
export function text(c: C, t: string, x: number, y: number, o: TextOptions = {}): void {
  c.font = o.font ?? SANS;
  c.textAlign = o.align ?? 'left';
  c.textBaseline = 'middle';
  if (o.halo) {
    c.lineWidth = 3.5;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(8,9,10,.85)';
    c.strokeText(t, x, y);
  }
  c.fillStyle = o.col ?? COL.ink;
  c.fillText(t, x, y);
}
export function stroke(c: C, ps: readonly P2[], col: string, w = 1): void {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.lineJoin = 'round';
  c.beginPath();
  for (const p of ps) c.lineTo(...p);
  c.stroke();
}
/** 点の並びを閉じた形にする */
export function shape(c: C, ps: readonly P2[]): void {
  c.beginPath();
  for (const p of ps) c.lineTo(...p);
  c.closePath();
}
export function dot(c: C, x: number, y: number, r: number, col: string): void {
  c.fillStyle = col;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fill();
}
export function arrow(c: C, [x0, y0]: P2, [x1, y1]: P2, col: string, w = 2): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return;
  const a = Math.atan2(y1 - y0, x1 - x0),
    h = Math.min(8, len),
    wing = (d: number): P2 => [x1 - h * Math.cos(a + d), y1 - h * Math.sin(a + d)];
  stroke(
    c,
    [
      [x0, y0],
      [x1 - Math.cos(a) * h * 0.8, y1 - Math.sin(a) * h * 0.8],
    ],
    col,
    w,
  );
  c.fillStyle = col;
  shape(c, [[x1, y1], wing(-0.5), wing(0.5)]);
  c.fill();
}

/** レンズの位置を 0（無限遠に合う端）から 1（近くに合う端）で表す。レンズの移動量に比例する */
export const posOf = (s: number): number => (s - S_MIN) / (S_MAX - S_MIN);
export const lensAt = (pos: number): number => S_MIN + clamp(pos, 0, 1) * (S_MAX - S_MIN);

const MARKS = [0.9, 1, 1.2, 1.5, 2, 3, 5, 10, Infinity];
/** 目盛りの左右の余白 [px] */
export const SCALE_PAD = 18;
/** ピントの位置の目盛り。立体の図と同じく、左が被写体の側（近くに合う） */
export function drawScale(cv: HTMLCanvasElement, s: number, to: number): void {
  const g = sized(cv);
  if (!g) return;
  const { c } = g,
    y = 28,
    w = g.w - 2 * SCALE_PAD,
    X = (at: number): number => SCALE_PAD + w * (1 - posOf(at));
  stroke(
    c,
    [
      [SCALE_PAD, y],
      [SCALE_PAD + w, y],
    ],
    COL.line2,
    2,
  );
  let last = -99;
  for (const u of MARKS) {
    const x = X(imageAt(u));
    stroke(
      c,
      [
        [x, y - 5],
        [x, y + 5],
      ],
      COL.ink3,
    );
    if (x - last <= 30) continue;
    text(c, u === Infinity ? '∞' : String(u), x, y + 15, { col: COL.ink2, align: 'center', font: MONO });
    last = x;
  }
  if (Math.abs(to - s) > 0.05) arrow(c, [X(s), y - 13], [X(clamp(to, S_MIN, S_MAX)), y - 13], COL.ink);
  dot(c, X(s), y, 7.2, '#000');
  dot(c, X(s), y, 5.8, COL.ink);
}
/** 目盛りの左端からの位置 [px] に当たるレンズの位置 */
export const scaleAt = (x: number, w: number): number => lensAt(1 - (x - SCALE_PAD) / (w - 2 * SCALE_PAD));
