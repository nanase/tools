/** レベル計（biquad・fir・iir・pole-zero の試聴）の描画。目盛りと値の位置は plot.ts */
import { $, writeText as txt } from '@lib/ui/dom';
import { fixed, LV_HOT, lvX } from './plot';

/** 値 v [dBFS] を、緑の棒と、−9 dBFS を超えた赤い棒と、数字で出す。有限でない値は空にする */
export function drawLv(v: number): void {
  const x = Number.isFinite(v) ? lvX(v) : 0,
    hot = lvX(LV_HOT);
  $('#lv-bar').setAttribute('width', Math.min(x, hot).toFixed(1));
  const h = $('#lv-hot');
  h.setAttribute('x', String(hot));
  h.setAttribute('width', Math.max(0, x - hot).toFixed(1));
  txt('#lv-t', Number.isFinite(v) && v > -120 ? fixed(v, 1) : '---');
}
