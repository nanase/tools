/** 立体図に重ねる名前・つまみ・拡大の線 */

import { clamp } from '@lib/num/clamp';
import { TRACKS } from '@lib/radio/tracks';
import { callout, disc, FILM, type G, label, line, type XY } from './draw';
import type { Pits } from './pits';
import { LENS_Y, type Player, type PlayerState } from './player';
import type { V3 } from './shapes';

/** 図の中の四角 [CSS px] */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** これより狭い図では、文字と線を小さくする */
const NARROW = 560;
/** ドラッグで動かすつまみを置く所（読み取り部から見た位置） */
const KNOB: V3 = [0, -11, 14.5];
/** つまみから、つかめる所までの距離 [px] */
const REACH = 38;

const knobAt = (player: Player, r: number, dx = 0): XY => player.at([r + dx, KNOB[1], KNOB[2]]);
/** 読み取り部をつかめる所か */
export function nearKnob(player: Player, r: number, x: number, y: number): boolean {
  const [kx, ky] = knobAt(player, r);
  return Math.hypot(x - kx, y - ky) < REACH;
}

/** 部品の名前と、読み取り部を左右に動かすつまみ */
export function playerLabels(g: G, player: Player, w: number, { r, lift, cut }: PlayerState): void {
  const small = w < NARROW,
    size = small ? 12 : 13.5,
    k = small ? 0.55 : 1,
    put = (s: string, p: V3, dx: number, dy: number): void => {
      const at = player.at(p);
      g.fillStyle = FILM.ink;
      disc(g, ...at, 2.4);
      g.fill();
      callout(g, s, at, dx, dy, size);
    };
  /* ディスクの全体を見せている間は、陰になる部品の名前を出さない */
  const bare = cut || r > 55;
  if (bare) put('対物レンズ', [r, LENS_Y + lift, 1.5], small ? 40 : 34, small ? -36 : 44);
  if (cut) put('スピンドルモータ', [-3, -16, 14.6], -52 * k, 34 * k);
  if (bare && r < 42) put('読み取り部', [r - 6, -11.6, 14], -52 * k, 84 * k);
  else if (bare) put('読み取り部', [r + 10, -11.6, 14], 34 * k, 84 * k);
  put('送りモータ', [58, -20, 50], 26 * k, 30 * k);
  const [x, y] = knobAt(player, r),
    [x2, y2] = knobAt(player, r, 10);
  g.save();
  g.translate(x, y);
  g.rotate(Math.atan2(y2 - y, x2 - x));
  g.fillStyle = '#f4f6f3';
  g.strokeStyle = 'rgb(0 0 0/.55)';
  g.beginPath();
  g.roundRect(-13, -9, 26, 18, 9);
  g.fill();
  g.stroke();
  g.fillStyle = '#23292e';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(s * 9, 0);
    g.lineTo(s * 4, -4);
    g.lineTo(s * 4, 4);
    g.fill();
  }
  g.restore();
}

/** 読んでいる所 at から、拡大の図 box へ広がる線 */
export function zoomLines(g: G, at: XY, box: Box, beside: boolean): void {
  const p: XY = beside ? [box.x, box.y + 6] : [box.x + 6, box.y],
    q: XY = beside ? [box.x, box.y + box.h - 6] : [box.x + box.w - 6, box.y],
    f = g.createLinearGradient(...at, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  f.addColorStop(0, 'rgb(255 190 170/.30)');
  f.addColorStop(1, 'rgb(255 190 170/.06)');
  g.fillStyle = f;
  g.strokeStyle = 'rgb(255 215 205/.75)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(...p);
  g.lineTo(...at);
  g.lineTo(...q);
  g.fill();
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = '#ffd9d0';
  disc(g, ...at, 5);
  g.stroke();
}

/** ピットの図の名前と、戻る光の強さの矢印。off はトラックのずれ [µm]、back は戻る光の強さ */
export function pitLabels(g: G, pits: Pits, off: number, back: number): void {
  const [bx, by] = pits.at([-0.45, 1.9, off]);
  callout(g, 'レーザーの光', [bx, by], -40, -14, 13);
  const lv = clamp(back, 0.03, 1),
    [x0, y0] = pits.at([1.05, 0.25, off]),
    [x1, y1] = pits.at([1.05, 2.1, off]),
    t = 1 + 6.5 * lv,
    head = 2 * t + 7;
  g.fillStyle = `rgb(255 205 120/${0.35 + 0.65 * lv})`;
  g.beginPath();
  g.moveTo(x0 - t, y0);
  g.lineTo(x1 - t, y1 + head);
  g.lineTo(x1 - head, y1 + head);
  g.lineTo(x1, y1);
  g.lineTo(x1 + head, y1 + head);
  g.lineTo(x1 + t, y1 + head);
  g.lineTo(x0 + t, y0);
  g.fill();
  callout(g, '戻る光', [x1 + 12, y1 + 26], 28, -12, 13);
  /* トラックに沿った 1 µm の長さ */
  const p = pits.at([-0.5, 0, 0.8]),
    q = pits.at([0.5, 0, 0.8]);
  g.strokeStyle = FILM.sub;
  g.lineWidth = 2;
  line(g, p, q);
  label(g, '1 µm', q[0] + 8, q[1] + 4, {
    weight: 600,
    halo: 'rgb(10 13 17/.75)',
  });
}

/** 印刷面の文字の色と、絵の 1 辺の画素の数・その幅 [mm] */
const PRINT = '#101418',
  PRINT_PX = 2048,
  PRINT_MM = 122;
/** ディスクの印刷面。回っているのが分かるように、文字と線を片側に寄せて置く */
export function printedLabel(): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = PRINT_PX;
  const g = cv.getContext('2d');
  if (!g) return cv;
  g.translate(PRINT_PX / 2, PRINT_PX / 2);
  g.scale(PRINT_PX / PRINT_MM, PRINT_PX / PRINT_MM);
  const text = (s: string, x: number, y: number, size: number, weight: number, align: CanvasTextAlign): void =>
    label(g, s, x, y, { size, weight, align, color: PRINT });
  text('TEST DISC', 0, -40, 7.4, 700, 'center');
  text('44.1 kHz  16 bit  STEREO', 0, -33.6, 2.9, 500, 'center');
  TRACKS.forEach((t, i) => {
    text(`${i + 1}  ${t.name}`, -13, 31 + i * 5, 3.4, 500, 'left');
  });
  g.strokeStyle = PRINT;
  g.lineWidth = 0.5;
  for (const a of [0, Math.PI]) {
    g.beginPath();
    g.arc(0, 0, 56.6, a + 0.25, a + Math.PI - 0.25);
    g.stroke();
  }
  return cv;
}
