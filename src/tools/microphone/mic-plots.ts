/** 「外観と断面」のグラフ: 音と電圧の波形、種類ごとの周波数特性 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { KINDS, kind, level, type MicId } from './kinds';
import type { MicWave } from './mic-wave';

export const INK = '#aab3b8',
  GRID = '#263036',
  /** 音の色と電圧の色 */
  SOUND = '#f2c230',
  VOLT = '#52c4dd',
  DOT = '#ff8a4c';

/** 上の段に膜へ届く音、下の段にマイクの電圧。右の端がいま */
export function drawWaves(cv: HTMLCanvasElement, wave: MicWave, hz: number): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return;
  g.clearRect(0, 0, w, h);
  const span = wave.live ? 0.01 : 3 / hz,
    end = w - 9;
  const row = (mid: number, color: string, f: (late: number) => number): void => {
    const y = (late: number): number => mid - clamp(f(late), -1.15, 1.15) * h * 0.2;
    g.strokeStyle = GRID;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, mid);
    g.lineTo(w, mid);
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= end; x++) g.lineTo(x, y(((end - x) / end) * span));
    g.stroke();
    g.fillStyle = color;
    g.beginPath();
    g.arc(end, y(0), 4, 0, 7);
    g.fill();
  };
  row(h / 4, SOUND, (late) => wave.air(late).p);
  row((h * 3) / 4, VOLT, (late) => wave.volt(late) * 0.6);
}

export interface Axes {
  /** 横軸の両端 [Hz] */
  hz: readonly [number, number];
  /** 縦軸の両端 [dB] */
  db: readonly [number, number];
  left: number;
  /** 線を引く周波数と、そこに書く文字 */
  xs: readonly (readonly [number, string])[];
  ys: readonly (readonly [number, string])[];
}
/** 周波数と dB の目盛りを描き、線を引く関数を渡す。点は範囲の外なら端に置く */
export function plotHz(
  cv: HTMLCanvasElement,
  sans: string,
  { hz: [lo, hi], db: [low, high], left, xs, ys }: Axes,
  draw: (o: {
    line: (f: (hz: number) => number, color: string, width: number) => void;
    dot: (hz: number, db: number) => void;
  }) => void,
): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return;
  g.clearRect(0, 0, w, h);
  const right = w - 6,
    top = 6,
    base = h - 18,
    X = (f: number): number => left + ((right - left) * Math.log(f / lo)) / Math.log(hi / lo),
    Y = (d: number): number => top + ((high - d) / (high - low)) * (base - top);
  g.font = `500 10.5px ${sans}`;
  g.fillStyle = INK;
  g.strokeStyle = GRID;
  g.lineWidth = 1;
  g.beginPath();
  g.textAlign = 'center';
  for (const [f, text] of xs) {
    g.moveTo(X(f), top);
    g.lineTo(X(f), base);
    g.fillText(text, Math.max(X(f), left + 6), h - 5);
  }
  g.textAlign = 'right';
  for (const [d, text] of ys) {
    g.moveTo(left, Y(d));
    g.lineTo(right, Y(d));
    g.fillText(text, left - 4, Y(d) + 4);
  }
  g.stroke();
  g.save();
  g.beginPath();
  g.rect(left, top - 2, w - left, base - top + 4);
  g.clip();
  draw({
    line: (f, color, width) => {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.beginPath();
      for (let x = left; x <= right; x += 2) g.lineTo(x, Y(f(lo * (hi / lo) ** ((x - left) / (right - left)))));
      g.stroke();
    },
    dot: (f, d) => {
      g.fillStyle = DOT;
      g.beginPath();
      g.arc(X(clamp(f, lo, hi)), clamp(Y(d), top, base), 4.5, 0, 7);
      g.fill();
    },
  });
  g.restore();
}

/** 種類ごとの周波数特性。hz は正弦波の周波数で、曲を見せている間は null */
export function drawCurves(cv: HTMLCanvasElement, sans: string, id: MicId, hz: number | null): void {
  plotHz(
    cv,
    sans,
    {
      hz: [20, 20000],
      db: [-30, 12],
      left: 34,
      xs: [
        [20, '20 Hz'],
        [100, '100'],
        [1000, '1k'],
        [10000, '10k'],
        [20000, ''],
      ],
      ys: [
        [0, '0 dB'],
        [-20, '−20'],
      ],
    },
    ({ line, dot }) => {
      for (const k of KINDS) if (k.id !== id) line((f) => level(k.curve, f), 'rgb(170 180 188/.28)', 1.2);
      const { curve } = kind(id);
      line((f) => level(curve, f), SOUND, 2.4);
      if (hz !== null) dot(hz, level(curve, hz));
    },
  );
}
