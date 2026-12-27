/**
 * レベル計（biquad・fir・iir・pole-zero の試聴。−50 … 0 dBFS を横 10 div）の目盛りと描画。
 * - lvGrid: 目盛り（ビルド時に使う）
 * - lvX: 値 [dBFS] の横の位置
 * - drawLv: 値を #lv-bar・#lv-hot・#lv-t に出す
 */
import { fixed, minus } from '@lib/num/format';
import { $, writeText as txt } from '@lib/ui/dom';
import { DV, SW } from '@lib/ui/scope';

const LV0 = -50;
/** 赤く塗る始まり [dBFS] */
export const LV_HOT = -9;
export const lvX = (v: number): number => Math.max(0, Math.min(SW, ((v - LV0) / -LV0) * SW));

/** 目盛り（ビルド時に使う） */
export function lvGrid(): string {
  let g = '';
  for (let i = 0; i <= 10; i++) g += `<path class="gl" d="M${i * DV} 0V22"/>`;
  g += `<rect class="gb" x="0" y="0" width="${SW}" height="22"/>`;
  for (let i = 0; i <= 10; i += 2)
    g += `<text x="${i * DV}" y="35" text-anchor="middle">${i === 10 ? '0' : minus(String(LV0 + i * 5))}</text>`;
  return g;
}

/** 値 v [dBFS] を、緑のバーと、LV_HOT を超えた赤いバーと、数字で出す。有限でない値は空にする */
export function drawLv(v: number): void {
  const x = Number.isFinite(v) ? lvX(v) : 0,
    hot = lvX(LV_HOT);
  $('#lv-bar').setAttribute('width', Math.min(x, hot).toFixed(1));
  const h = $('#lv-hot');
  h.setAttribute('x', String(hot));
  h.setAttribute('width', Math.max(0, x - hot).toFixed(1));
  txt('#lv-t', Number.isFinite(v) && v > -120 ? fixed(v, 1) : '---');
}
