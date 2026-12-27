/** 立体図に重ねるマーク: 選んだ板の囲みと名前、1 枚だけ変えた板の点 */
import { fitContext } from '@lib/gfx/canvas';
import { kana } from './kinds';
import type { Stage } from './scene';

/** 選んだ板の囲みと、1 枚だけ変えた板の点の色。横の設定の凡例（style.css）と小さな図でも同じ色にする */
export const PICKED = '#ffb454',
  OWN = '#5fd0f0';
/** 選んだ板 sel を囲み、own の音の番号の板に点を付ける */
export function drawMarks(
  cv: HTMLCanvasElement,
  w: number,
  h: number,
  dpr: number,
  stage: Stage,
  sel: number,
  own: ReadonlyMap<number, unknown>,
): void {
  const c = fitContext(cv, w, h, dpr);
  if (!c) return;
  c.clearRect(0, 0, w, h);
  const s = stage.slots[sel],
    ps = (
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const
    ).map(([a, b]) => stage.project([s.x + a * (s.hw + 1.5), s.y, s.z + b * (s.hl + 2)]));
  c.lineJoin = 'round';
  c.beginPath();
  for (const [x, y] of ps) c.lineTo(x, y);
  c.closePath();
  c.lineWidth = 2.5;
  c.strokeStyle = PICKED;
  c.stroke();
  for (const q of stage.slots) {
    if (!own.has(q.bar.n)) continue;
    const [x, y] = stage.project([q.x, q.y, q.z + 0.7 * q.hl]);
    c.beginPath();
    c.arc(x, y, 5, 0, 2 * Math.PI);
    c.fillStyle = OWN;
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#10181c';
    c.stroke();
  }
  /* 名前は板の奥の端の上に置き、図の外へ出ないようにする */
  const t = kana(s.bar.n);
  c.font = `600 12px ${getComputedStyle(cv).getPropertyValue('--sans') || 'sans-serif'}`;
  const tw = c.measureText(t).width + 12,
    x = Math.min(w - tw - 4, Math.max(4, (ps[0][0] + ps[1][0]) / 2 - tw / 2)),
    y = Math.max(4, Math.min(ps[0][1], ps[1][1]) - 24);
  if (ps[1][0] < 0 || ps[0][0] > w) return;
  c.beginPath();
  c.roundRect(x, y, tw, 18, 5);
  c.fillStyle = PICKED;
  c.fill();
  c.fillStyle = '#1b1206';
  c.textBaseline = 'middle';
  c.fillText(t, x + 6, y + 9.5);
}
