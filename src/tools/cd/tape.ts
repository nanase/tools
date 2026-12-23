/** ピットの並び・戻る光の強さ・ビット・8 ビットのまとまりを、同じ横軸で並べた図 */
import { clamp } from '@lib/num/clamp';
import { mod } from '@lib/num/mod';
import { cssVars } from '@lib/ui/theme';
import { disc, type G, label, line, open } from './draw';
import { SAMPLES, SUB } from './optics';
import type { Reader } from './reader';
import { BITS, byteOf, MAIN, matches, SYMBOLS, symbolAt } from './tracks';

/** 縦の位置 [px]。ピットの中心、信号の上と下、ビットの文字、まとまりの線 */
const PIT_Y = 28,
  TOP = 60,
  BOTTOM = 128,
  BIT_Y = 148,
  BYTE_Y = 164;
const NARROW = 560;

/** 横軸の目盛り */
interface Axis {
  w: number;
  /** 今の位置の x と、今読んでいるビット（小数を含む） */
  now: number;
  at: number;
  /** 1 ビットの幅 */
  unit: number;
  /** 見えているビットの範囲 */
  from: number;
  to: number;
  x: (bit: number) => number;
}
type Colors = (name: string) => string;

function pitRow(g: G, c: Colors, a: Axis): void {
  g.fillStyle = c('--ink-3');
  for (const [p, q] of MAIN.pits)
    for (let k = Math.floor(a.from / BITS) * BITS; k <= a.to; k += BITS) {
      if (q + k < a.from || p + k > a.to) continue;
      g.beginPath();
      g.roundRect(a.x(p + k), PIT_Y - 7, (q - p) * a.unit, 14, 7);
      g.fill();
    }
}
const height = (v: number): number => BOTTOM - clamp(v, -0.02, 1.08) * (BOTTOM - TOP);
/** 戻る光の強さ。まだ読んでいない所は描かない */
function signalRow(g: G, c: Colors, a: Axis, { signal, level }: Reader): void {
  g.lineWidth = 1;
  g.strokeStyle = c('--grid');
  for (const v of [0, 1]) line(g, [0, height(v)], [a.w, height(v)]);
  g.strokeStyle = c('--ink-3');
  g.setLineDash([5, 4]);
  line(g, [0, height(level)], [a.w, height(level)]);
  g.setLineDash([]);
  g.strokeStyle = c('--cd-beam');
  g.lineWidth = 2;
  g.beginPath();
  for (let s = Math.floor(a.from * SUB); s <= a.at * SUB; s++)
    g.lineTo(a.x((s + 0.5) / SUB), height(signal[mod(s, SAMPLES)]));
  g.stroke();
  g.lineWidth = 1;
}
/** 読んだビット。記録と違うものは警告の色にする */
function bitRow(g: G, c: Colors, a: Axis, { bits, level }: Reader): void {
  const size = a.unit < 15 ? 12 : 13;
  for (let b = a.from; b + 0.6 <= a.at; b++) {
    const i = mod(b, BITS),
      one = bits[i] === 1,
      wrong = bits[i] !== MAIN.bits[i];
    if (one) {
      g.strokeStyle = wrong ? c('--warn') : c('--grid-2');
      line(g, [a.x(b), height(level) + 3], [a.x(b), BIT_Y - 12]);
    }
    label(g, one ? '1' : '0', a.x(b), BIT_Y, {
      size,
      weight: one ? 700 : 400,
      mono: true,
      align: 'center',
      color: c(wrong ? '--warn' : one ? '--ink' : '--ink-3'),
    });
  }
}
/** 14 ビットのまとまりと、戻した 8 ビット */
function byteRow(g: G, c: Colors, a: Axis, { bits }: Reader): void {
  const lap = Math.floor(a.at / BITS) * BITS;
  for (const k of [lap - BITS, lap])
    for (let i = 0; i < SYMBOLS; i++) {
      const s = symbolAt(i) + k;
      if (s + 14 < a.from || s + 13.6 > a.at) continue;
      const x0 = a.x(s - 0.4),
        x1 = a.x(s + 13.4),
        ok = matches(bits, i),
        v = byteOf(bits, i);
      g.strokeStyle = c(ok ? '--ink-3' : '--warn');
      line(g, [x0, BYTE_Y - 5], [x0, BYTE_Y], [x1, BYTE_Y], [x1, BYTE_Y - 5]);
      label(g, v === undefined ? '読めない' : v.toString(2).padStart(8, '0'), (x0 + x1) / 2, BYTE_Y + 20, {
        weight: 700,
        mono: v !== undefined,
        align: 'center',
        color: c(ok ? '--ink' : '--warn'),
      });
    }
}

export interface TapeState {
  /** 今読んでいる位置 [ビット] */
  at: number;
  /** トラックのずれと、ピントのずれ [µm] */
  off: number;
  focus: number;
}
export function drawTape(cv: HTMLCanvasElement, reader: Reader, { at, off, focus }: TapeState): void {
  const o = open(cv);
  if (!o) return;
  const { g, w } = o,
    c = cssVars(),
    small = w < NARROW,
    unit = small ? 13 : 19,
    now = Math.round(w * (small ? 0.7 : 0.78)),
    a: Axis = {
      w,
      now,
      at,
      unit,
      from: Math.floor(at - now / unit) - 1,
      to: Math.ceil(at + (w - now) / unit) + 1,
      x: (bit) => now + (bit - at) * unit,
    };
  pitRow(g, c, a);
  signalRow(g, c, a, reader);
  bitRow(g, c, a, reader);
  byteRow(g, c, a, reader);
  /* 今読んでいる位置 */
  const red = c('--cd-beam');
  g.strokeStyle = g.fillStyle = red;
  g.globalAlpha = 0.55;
  line(g, [now, 10], [now, BIT_Y + 6]);
  g.globalAlpha = 0.75;
  disc(g, now, PIT_Y + off * 14, 5.5 + focus * 0.8);
  g.fill();
  g.globalAlpha = 1;
  disc(g, now, height(reader.signal[mod(Math.floor(at * SUB), SAMPLES)]), 4);
  g.fill();
  /* 段の名前は、まだ読んでいない右の余白に置く */
  for (const [s, y] of [
    ['ピット', PIT_Y - 13],
    ['戻る光の強さ', height(0.5) + 4],
    ['ピットの端が 1', BIT_Y],
    ['14 個を 8 ビットに', BYTE_Y + 20],
  ] as const)
    label(g, s, w - 12, y, { size: 12, align: 'right', color: c('--ink-2'), halo: c('--screen') });
}
