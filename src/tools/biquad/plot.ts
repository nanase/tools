/**
 * 表示窓（10 × 6 div）に描く SVG の組み立て（DOM に依存しない）:
 * 周波数特性（対数周波数軸）、ブロック図。インパルス応答は lib/plot/impulse.ts
 */
import { parts } from '@lib/num/format';
import { dbPerDiv } from '@lib/plot/db-div';
import { decadeLines, decadePaths, decadePowers } from '@lib/plot/log-grid';
import { clampY, dbLabels, phaseLabels } from '@lib/plot/scope-axis';
import { decimatedPath } from '@lib/plot/trace';
import { DV, SH, SW, scopeFrame } from '@lib/ui/scope';

/* ---------- 周波数特性 ---------- */
export interface FrIn {
  N: number;
  fs: number;
  fc: number;
  mag: Float64Array;
  ph: Float64Array;
  /** 最大振幅 [dB] */
  max: number;
  /** 縦軸の下端 [dB] */
  bot: number;
}

export interface FrPlot {
  grid: string;
  mag: string;
  phase: string;
  /** fc の縦線（範囲外なら空） */
  fcLine: string;
  axes: string;
  /** 縦軸の 1 div あたり [dB] */
  dv: number;
  f0: number;
  f1: number;
  /** 周波数 → x */
  X: (f: number) => number;
  /** x → 周波数 */
  F: (x: number) => number;
}

/** 横軸は fs/N から fs/2 の対数、縦軸は下端 bot から 6 div（最大振幅 + 3 dB が入る刻み）。位相は ±180° */
export function frPlot({ N, fs, fc, mag, ph, max, bot: B }: FrIn): FrPlot {
  const H = N / 2,
    f0 = fs / N,
    f1 = fs / 2;
  const l0 = Math.log10(f0),
    l1 = Math.log10(f1),
    X = (f: number) => ((Math.log10(f) - l0) / (l1 - l0)) * SW;
  const g = decadePaths(decadeLines(f0 * 1.0001, f1 * 0.9999), X, SH) + scopeFrame(SH);

  const need = Math.max(max, 0) + 3;
  const dv = dbPerDiv(need, B, 6);
  const Y = (a: number) => clampY(SH - ((a - B) / dv) * DV, SH);
  const Yp = (p: number) => SH / 2 - (p / 60) * DV,
    xk = (k: number) => X((k * fs) / N);
  const inX = (f: number) => f >= f0 && f <= f1;

  let a = `<g class="c1x">${dbLabels(B, dv)}`;
  if (0 >= B && 0 <= B + 6 * dv) a += `<path class="mk1" d="M-8 ${Y(0) - 5}L-1 ${Y(0)}L-8 ${Y(0) + 5}Z"/>`;
  a += `</g><g class="c2x">${phaseLabels()}`;
  a += `<path class="mk2" d="M${SW + 1} ${SH / 2}l7 -5v10Z"/></g>`;
  for (const f of decadePowers(f0, f1))
    a += `<text x="${X(f).toFixed(1)}" y="${SH + 17}" text-anchor="middle">${parts(f, '', 3).join('')}</text>`;
  if (inX(fc))
    a += `<text x="${X(fc).toFixed(1)}" y="-5" text-anchor="middle">f<tspan dy="2" font-size="0.75em">c</tspan></text>`;

  return {
    grid: g,
    /* DC（k = 0）は描かない */
    mag: decimatedPath(H, xk, (k) => mag[k], Y, { from: 1 }),
    phase: decimatedPath(H, xk, (k) => ph[k], Yp, { from: 1, brk: true }),
    fcLine: inX(fc) ? `M${X(fc).toFixed(1)} 0V${SH}` : '',
    axes: a,
    dv,
    f0,
    f1,
    X,
    F: (x) => 10 ** (l0 + (x / SW) * (l1 - l0)),
  };
}

/** 周波数特性のカーソルの位置 x にいちばん近い点の番号（1 … N/2 − 1） */
export const frIndex = (f: number, fs: number, N: number): number =>
  Math.max(1, Math.min(N / 2 - 1, Math.round((f / fs) * N)));

/* ---------- ブロック図（直接形 I。ビルド時に使う） ---------- */
export function blockSvg(): string {
  const XJ = 52,
    XB = 112,
    XS = 180,
    XA = 248,
    XK = 308,
    XO = 344,
    Y = [34, 110, 186];
  let w = '',
    j = '',
    t = '';
  /* 遅延の段 */
  const dl = (x: number) => {
    for (const [a, b] of [
      [Y[0], Y[1]],
      [Y[1], Y[2]],
    ]) {
      const m = (a + b) / 2;
      w += `M${x} ${a}V${m - 11}M${x} ${m + 11}V${b}`;
      t += `<rect class="s-p" x="${x - 17}" y="${m - 11}" width="34" height="22"/><text class="s-l" x="${x}" y="${m + 5}" text-anchor="middle">z<tspan font-size="9" dy="-6">−1</tspan></text>`;
      j += `<path class="s-ah" d="M${x} ${m - 11}l-3.5 -7h7Z"/>`;
    }
  };
  dl(XJ);
  dl(XK);
  w += `M18 ${Y[0]}H${XJ}`;
  Y.forEach((y, i) => {
    w += `M${XJ} ${y}H${XB - 10}M${XB + 10} ${y}H${XS - 9}`;
    t += `<path class="s-p" d="M${XB - 10} ${y - 10}L${XB + 10} ${y}L${XB - 10} ${y + 10}Z"/>`;
    t += `<text class="s-v" id="bd-b${i}" x="${XB}" y="${y - 15}" text-anchor="middle"></text>`;
    t += `<text class="s-l" x="${XB}" y="${y + 26}" text-anchor="middle">b<tspan font-size="9" dy="3">${i}</tspan></text>`;
    t += `<circle class="s-p" cx="${XS}" cy="${y}" r="9"/><path class="s-w" d="M${XS - 4.5} ${y}H${XS + 4.5}M${XS} ${y - 4.5}V${y + 4.5}"/>`;
    j += `<path class="s-ah" d="M${XS - 9} ${y}l-7 -3.5v7Z"/>`;
    if (i) {
      w += `M${XK} ${y}H${XA + 10}M${XA - 10} ${y}H${XS + 9}M${XS} ${y - 9}V${Y[i - 1] + 9}`;
      t += `<path class="s-p" d="M${XA + 10} ${y - 10}L${XA - 10} ${y}L${XA + 10} ${y + 10}Z"/>`;
      t += `<text class="s-v" id="bd-a${i}" x="${XA}" y="${y - 15}" text-anchor="middle"></text>`;
      t += `<text class="s-l" x="${XA}" y="${y + 26}" text-anchor="middle">−a<tspan font-size="9" dy="3">${i}</tspan></text>`;
      j += `<path class="s-ah" d="M${XS + 9} ${y}l7 -3.5v7Z"/><path class="s-ah" d="M${XS} ${Y[i - 1] + 9}l-3.5 7h7Z"/>`;
      if (i === 1)
        j += `<circle class="s-j" cx="${XJ}" cy="${y}" r="2.6"/><circle class="s-j" cx="${XK}" cy="${y}" r="2.6"/>`;
    }
  });
  const o = `<path class="s-w n1" d="M${XS + 9} ${Y[0]}H${XO - 4}"/><path class="s-ah n1" d="M${XO - 4} ${Y[0]}l-7 -3.5v7Z"/>`;
  j += `<circle class="s-j" cx="${XJ}" cy="${Y[0]}" r="2.6"/><circle class="s-j" cx="${XK}" cy="${Y[0]}" r="2.6"/>`;
  return (
    `<path class="s-w" d="${w}"/>${o}${t}${j}` +
    `<circle class="s-o" cx="14" cy="${Y[0]}" r="3.5"/><circle class="s-o n1" cx="${XO}" cy="${Y[0]}" r="3.5"/>` +
    `<text class="s-l" x="14" y="${Y[0] - 11}" text-anchor="middle">x[n]</text><text class="s-l" x="${XO}" y="${Y[0] - 11}" text-anchor="middle">y[n]</text>`
  );
}
