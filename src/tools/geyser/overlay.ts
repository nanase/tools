/** 断面図に重ねる 2D の図の土台と、重しの水の水位計 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';
import type { Camera } from './camera';
import { NECK } from './conduit';
import type { Moment, Need } from './model';

/** 映像の上の色。映像は明暗の設定によらず昼の景色なので、ここの色も変えない */
export const INK = 'rgb(244 242 236/.9)';
export const SHADE = 'rgb(18 21 24/.76)';
export const YELLOW = '#ffcf4a';

/** 下のボタンと、上の一覧の高さ [px]。重ねる図はここを避ける */
export const BELOW = 58;

export interface Overlay {
  c: CanvasRenderingContext2D;
  w: number;
  h: number;
  sans: string;
  /** 左に開いた地図がふさぐ幅 [px]。閉じていれば 0 */
  left: number;
  /** 上に並べた一覧の下の端 [px]。一覧が左上だけにあるときは 0 */
  top: number;
  /** 切り口の面の上の点（x と深さ）の、画面の位置 [px] */
  at(x: number, depth: number): [number, number];
}

/** 図を消して、描く準備をする。大きさがなければ null */
export function openOverlay(canvas: HTMLCanvasElement, cam: Camera, left: number, top: number): Overlay | null {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    c = w > 40 ? fitContext(canvas, w, h, pixelRatio(2)) : null;
  if (!c) return null;
  c.clearRect(0, 0, w, h);
  c.lineJoin = 'round';
  return {
    c,
    w,
    h,
    sans: cssVars()('--sans'),
    left,
    top,
    at: (x, depth) => {
      const [u, v] = cam.project(x, depth);
      return [u * w, v * h];
    },
  };
}

/** 水位計の目盛りの上の端の深さ [m]・水位計の幅と高さ [px] */
const GAUGE_TOP = 5.4,
  GAUGE_W = 34,
  GAUGE_H = 128;
/** 水位計の左に書く文字の幅 [px] */
const WORDS_W = 88;
const LINE_WORDS = ['ここまで減ると', '噴き上がる'] as const;

/**
 * 重しの水の水位計。狭い所の上だけを引き伸ばし、噴き上がる水面の線を重ねる。
 * 大きく拡大しているときは、線と文字を縦穴にじかに描く。quiet なら水面の文字を省く（噴き始めの場面で線と重なるため）
 */
export function drawGauge(
  { c, w, h, sans, left, top: under, at }: Overlay,
  m: Moment,
  need: Need,
  quiet: boolean,
): void {
  const y = (d: number): number => at(0, d)[1],
    metre = y(7) - y(6),
    line = need.ready >= 1 && need.level < NECK;
  if (metre < 14) return;
  c.textBaseline = 'middle';
  if (line) {
    const [x0, y0] = at(-0.45, need.level);
    c.strokeStyle = YELLOW;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(at(0.45, need.level)[0], y0);
    c.stroke();
    if (metre > 90) {
      c.font = `700 12px ${sans}`;
      c.textAlign = 'right';
      c.lineWidth = 4;
      c.strokeStyle = SHADE;
      c.strokeText(LINE_WORDS.join(''), x0 - 8, y0);
      c.fillStyle = YELLOW;
      c.fillText(LINE_WORDS.join(''), x0 - 8, y0);
    }
  }
  if (metre > 90) return;

  const right = at(-0.95, 8)[0] - 22,
    x = right - GAUGE_W,
    top = clamp(y(6.4) - GAUGE_H / 2, Math.max(60, under + 32), h - GAUGE_H - 60),
    bottom = top + GAUGE_H,
    Y = (d: number): number => top + ((clamp(d, GAUGE_TOP, NECK) - GAUGE_TOP) / (NECK - GAUGE_TOP)) * GAUGE_H,
    level = Y(m.level),
    mark = Y(need.level),
    words = x - 7;
  if (x < WORDS_W + 2 || (left && x - WORDS_W < left + 6) || right > w) return;
  c.strokeStyle = 'rgb(255 255 255/.5)';
  c.lineWidth = 1;
  for (const [d, v] of [
    [GAUGE_TOP, top],
    [NECK, bottom],
  ]) {
    c.beginPath();
    c.moveTo(right, v);
    c.lineTo(...at(-0.2, d));
    c.stroke();
  }
  c.fillStyle = SHADE;
  c.beginPath();
  c.roundRect(x - WORDS_W, top - 24, GAUGE_W + WORDS_W + 6, GAUGE_H + 30, 7);
  c.fill();
  c.fillStyle = 'rgb(255 255 255/.12)';
  c.fillRect(x, top, GAUGE_W, GAUGE_H);
  if (m.level < NECK) {
    c.fillStyle = '#3f9fb8';
    c.fillRect(x, level, GAUGE_W, bottom - level);
    c.fillStyle = '#e9f8fb';
    c.fillRect(x, level - 1, GAUGE_W, 2);
  }
  c.fillStyle = INK;
  c.textAlign = 'right';
  c.font = `700 11.5px ${sans}`;
  c.fillText('重しの水', right, top - 12);
  c.font = `11px ${sans}`;
  /* 水面と線が近いときは、文字を上下に分ける */
  const near = line && Math.abs(level - mark) < 15,
    lineText = Math.min(mark + (near ? 7 : 0), bottom - 14);
  if (!quiet) {
    if (m.level < NECK - 0.05) c.fillText('水面', words, near && level > mark ? lineText + 28 : level - (near ? 9 : 0));
    else if (!line) c.fillText('まだ空', words, top + GAUGE_H / 2);
  }
  if (!line) return;
  c.fillStyle = YELLOW;
  c.fillRect(x - 4, mark - 1.25, GAUGE_W + 8, 2.5);
  c.font = `700 11px ${sans}`;
  LINE_WORDS.forEach((t, i) => {
    c.fillText(t, words, lineText + i * 14);
  });
}
