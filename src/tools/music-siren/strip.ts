/** 断面の下の波の図: 穴の重なりと、それが作る音圧 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';
import { harm, overlap, SOFT, soften } from './core';
import type { Machine } from './machine';
import { widthOf } from './spec';

const TAU = Math.PI * 2;
/** 図に入れる周期の数と、音圧の波に足す倍音の数 */
const CYC = 5,
  N = 24;

/** p は断面の図の筒の位置（穴の間隔で数える）。右端が今 */
export function strip(cv: HTMLCanvasElement, c: Machine, p: number): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = fitContext(cv, w, h, pixelRatio(2));
  if (!g || !w) return;
  const css = cssVars(),
    font = getComputedStyle(cv).fontFamily,
    small = w < 560,
    /* 筒が止まっていれば、重なりは変わらず音も出ない */
    run = clamp(c.rps / 8, 0, 1),
    wd = widthOf(c.kind),
    f = Math.max(30, c.hz()),
    left = small ? 12 : 112,
    right = w - 14,
    mid = h / 2,
    zero = mid * (small ? 1.58 : 1.52),
    up = mid - (small ? 36 : 26),
    now = overlap(p, wd, wd),
    at = (x: number): number => p - ((right - x) / (right - left)) * CYC,
    line = (y: (q: number) => number): void => {
      g.beginPath();
      for (let x = left; x <= right; x++) g.lineTo(x, y(at(x)));
      g.stroke();
    };
  g.fillStyle = css('--screen');
  g.fillRect(0, 0, w, h);
  g.fillStyle = css('--grid-2');
  const top = small ? 24 : 6;
  for (let q = Math.ceil(p - CYC); q <= p; q++)
    g.fillRect(right - ((p - q) / CYC) * (right - left), top, 1, h - top - 6);
  g.fillRect(left, zero, right - left, 1);
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.strokeStyle = css('--ch1');
  line((q) => mid - 10 - (overlap(q, wd, wd) * run + now * (1 - run)) * up);
  /* 面積の変化の速さ。なまる分だけ位相も遅れる */
  const amp = Array.from({ length: N }, (_, i) => harm(i + 1, wd, wd) * soften((i + 1) * f)),
    sum = amp.reduce((a, b) => a + Math.abs(b), 0),
    k = ((small ? 0.36 : 0.44) * mid * run) / sum;
  g.strokeStyle = css('--ch2');
  line((q) => {
    let y = 0;
    for (let i = 0; i < N; i++) y += amp[i] * Math.sin(TAU * (i + 1) * q - Math.atan(((i + 1) * f) / SOFT));
    return zero + y * k;
  });
  g.font = `700 13px ${font}`;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  const y1 = small ? 11 : mid * 0.55,
    y2 = small ? mid + 4 : mid * 1.52 - 12;
  const note = '重なりが増える間は +、減る間は −';
  if (small) {
    /* 目盛りの縦線が文字を貫かないようにする */
    g.font = `500 12px ${font}`;
    const tw = g.measureText(note).width;
    g.fillStyle = css('--screen');
    g.fillRect(8, y2 - 9, 42 + tw, 18);
    g.font = `700 13px ${font}`;
  }
  g.fillStyle = css('--ch1');
  g.fillText(c.kind === 'piston' ? '溝の重なり' : '穴の重なり', 12, y1);
  g.fillStyle = css('--ch2');
  g.fillText('音圧', 12, y2);
  g.font = `500 12px ${font}`;
  g.fillStyle = css('--ink-2');
  if (small) g.fillText(note, 46, y2);
  else {
    g.fillText('増える間は +', 12, y2 + 19);
    g.fillText('減る間は −', 12, y2 + 34);
  }
  g.textAlign = 'right';
  g.fillText('今', w - 4, small ? 11 : mid + 2);
  g.fillStyle = css('--ink');
  g.beginPath();
  g.arc(right, mid - 10 - now * up, 4.5, 0, TAU);
  g.fill();
}
