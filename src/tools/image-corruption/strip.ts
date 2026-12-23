/**
 * ファイルの図: 壊す前のバイトの値をマスの濃さで並べ、壊した位置を光らせる。
 * マスは上から下、左から右の順。ヘッダと終わりは小さいので、データとは別の幅を取る
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { mixRgb, parseRgb } from '@lib/gfx/color';
import { cssVars } from '@lib/ui/theme';
import type { Outcome } from './model';

/** マスの間隔と行の数。1 マスは間隔より 1 画素小さい */
const STEP = 6,
  CELL = STEP - 1,
  ROWS = 7;
/** マスの上の余白。最初に壊した位置を指す三角を置く */
const TOP = 7;
/** ヘッダの幅（style.css の .ic-st の 1 列目と同じ） */
const HEAD = 60;
/** 光の半径 */
const GLOW = 9;
/** テーマに依らない色。区画の色は GIF のページのファイルの図と同じ */
const GREY = '#8f979e',
  BLUE = '#4393c3',
  HOT = '#ff6a2b';

export function drawStrip(cv: HTMLCanvasElement, o: Outcome): void {
  const W = cv.clientWidth,
    x = fitContext(cv, W, cv.clientHeight, pixelRatio(2));
  if (!x || !W) return;
  x.clearRect(0, 0, W, cv.clientHeight);
  const dark = parseRgb(cssVars()('--surface', '#fff'))[0] < 128;

  /** 1 区画を x0 から cols 列で描き、最初に壊した位置のマスの中央の x を返す（この区画になければ null） */
  const area = (x0: number, cols: number, b: Uint8Array, hue: string, start: number, end: number): number | null => {
    const n = cols * ROWS,
      c = parseRgb(hue),
      /** バイト p のマスの範囲 [初め, 終わり]。バイトよりマスが多い区画では、1 バイトが続いた何マスかになる */
      cellsOf = (p: number): [number, number] => {
        const k = n / (end - start),
          a = Math.min(n - 1, k < 1 ? Math.floor((p - start) * k) : Math.ceil((p - start) * k));
        return [a, Math.max(a, Math.ceil((p - start + 1) * k) - 1)];
      },
      px = (i: number): number => x0 + Math.floor(i / ROWS) * STEP,
      py = (i: number): number => TOP + (i % ROWS) * STEP,
      hot = new Set<number>();
    for (const p of o.hits) {
      if (p < start || p >= end) continue;
      const [a, z] = cellsOf(p);
      for (let i = a; i <= z; i++) hot.add(i);
    }
    for (let i = 0; i < n; i++) {
      const v = b[Math.floor((i * b.length) / n)] / 255;
      x.fillStyle = hot.has(i)
        ? HOT
        : dark
          ? mixRgb([18, 26, 34], c, Math.min(1, 0.3 + 0.85 * v))
          : mixRgb(c, [255, 255, 255], Math.max(0, 0.72 - 0.78 * v));
      x.fillRect(px(i), py(i), CELL, CELL);
      x.fillStyle = 'rgba(255,255,255,.22)';
      x.fillRect(px(i), py(i), CELL, 1);
      x.fillStyle = 'rgba(0,0,0,.2)';
      x.fillRect(px(i), py(i) + CELL - 1, CELL, 1);
    }
    /* 光が重なるほど 1 つを弱くし、数が多くてもマスが見えるようにする */
    const glow = 0.8 / Math.max(1, Math.sqrt(hot.size / 4));
    for (const i of hot) {
      const mx = px(i) + CELL / 2,
        my = py(i) + CELL / 2,
        g = x.createRadialGradient(mx, my, 1, mx, my, GLOW);
      g.addColorStop(0, `rgba(255,140,60,${glow.toFixed(2)})`);
      g.addColorStop(1, 'rgba(255,106,43,0)');
      x.fillStyle = g;
      x.fillRect(mx - GLOW, my - GLOW, GLOW * 2, GLOW * 2);
      x.fillStyle = '#fff1e0';
      x.fillRect(mx - 1.5, my - 1.5, 3, 3);
    }
    return o.hit >= start && o.hit < end ? px(cellsOf(o.hit)[0]) + CELL / 2 : null;
  };
  const tail = o.size > o.dataEnd ? STEP + 2 : 0,
    atHead = area(0, Math.floor((HEAD - 3) / STEP), o.headBytes, GREY, 0, o.dataStart),
    atData = area(HEAD + 2, Math.floor((W - HEAD - 3 - tail) / STEP), o.dataBytes, BLUE, o.dataStart, o.dataEnd),
    at = atHead ?? atData;
  if (tail) area(W - STEP, 1, o.tailBytes, GREY, o.dataEnd, o.size);
  if (at === null) return;
  x.fillStyle = HOT;
  x.beginPath();
  x.moveTo(at - 4.5, 0);
  x.lineTo(at + 4.5, 0);
  x.lineTo(at, 6);
  x.fill();
}
