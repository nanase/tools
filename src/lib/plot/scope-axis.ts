/**
 * 周波数特性の表示窓（10 × 6 div）の縦軸。biquad・fir・iir・pole-zero が使う。
 * - clampY: 窓の外へ出た点を窓のすぐ外に置く
 * - dbLabels・phaseLabels: 振幅（左）と位相（右）の目盛りの数値
 */
import { minus, sig } from '../num/format';
import { DV, SH, SW } from '../ui/scope';

/** 表示窓（高さ h）の外へ出た点は窓のすぐ外に置く（クリップで消す）。NaN は窓のすぐ下 */
export const clampY = (y: number, h: number): number => (Number.isNaN(y) ? h + DV : Math.max(-DV, Math.min(h + DV, y)));

/** 振幅の目盛りの数値（左側）。下端 B から 6 div、1 div あたり dv */
export function dbLabels(B: number, dv: number): string {
  let a = '';
  for (let j = 0; j <= 6; j++)
    a += `<text x="-10" y="${SH - j * DV + 4}" text-anchor="end">${sig(B + j * dv, 4)}</text>`;
  return a;
}

/** 位相の目盛りの数値（右側）。−180 … 180° を 60° ごと */
export function phaseLabels(): string {
  let a = '';
  for (let j = 0; j <= 6; j++)
    a += `<text class="p2" x="${SW + 11}" y="${SH - j * DV + 4}">${minus(String(-180 + 60 * j))}</text>`;
  return a;
}
