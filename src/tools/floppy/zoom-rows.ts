/** 拡大の図の下に並べる 3 行: 文字・ビット・読み出した信号。横の位置は上の磁化とそろえる */
import { clamp } from '@lib/num/clamp';
import { mod } from '@lib/num/mod';
import { fade } from './camera';
import { BITS, type Part, RAW } from './disk-format';
import { HALVES, signalAt, type Track } from './track';
import type { Pen } from './zoom-pen';

export const PART_COLOR: Record<Part, string> = {
  gap: '#5d6266',
  sync: '#7f98a8',
  id: '#c98be0',
  data: '#6fc3d2',
  crc: '#ee7fa6',
};
export const HEAD = '#e8d9a8';
const SIGNAL = '#f2c230',
  DIM = 'rgb(255 255 255/.18)';

/** 行の高さと位置 */
function layout(p: Pen) {
  const [byteH, bitH] = p.small ? [30, 24] : [34, 28],
    bits = p.top + byteH + 4,
    bottom = p.h - p.v.bar - 6,
    from = bits + bitH + 24;
  return { byteH, bitH, bits, bottom, mid: (from + bottom) / 2, amp: Math.max(8, (bottom - from) / 2 - 4) };
}
type Layout = ReturnType<typeof layout>;
/** ビットの行の上端と下端。数字を書かない倍率では null */
export function bitRow(p: Pen): readonly [number, number] | null {
  const { bits, bitH } = layout(p);
  return p.bitPx > 5.5 ? [bits, bits + bitH] : null;
}

export function drawRows(p: Pen, t: Track): void {
  const l = layout(p);
  p.g.fillStyle = 'rgb(10 12 14/.97)';
  p.g.fillRect(0, p.top, p.w, p.h - p.top);
  drawBytes(p, t, l);
  p.g.globalAlpha = p.rows * fade(p.bitPx, 5.5, 9);
  if (p.g.globalAlpha > 0) drawBits(p, t, l);
  p.g.globalAlpha = p.rows;
  drawSignal(p, t, l);
}

/** 文字の行。文字にならないバイトは 16 進で書く */
function drawBytes(p: Pen, t: Track, { byteH }: Layout): void {
  const { g } = p;
  /* 左の外から始まる長い文字も入れる。入力は 12 字までなので、1 文字は 36 バイトに収まる */
  for (let i = Math.floor(p.from / 8) - 36; i <= p.to / 8; i++) {
    const j = mod(i, RAW),
      part = t.parts[j],
      [x] = p.point(p.r, i * 8),
      wide = t.wide.get(j);
    /* 2 バイトめからは、文字の始まりのマスに含める */
    if (wide?.[0] === '') continue;
    const w = 8 * p.bitPx * (wide?.[1] ?? 1);
    g.globalAlpha = p.rows * (part === 'gap' ? 0.55 : 0.85);
    g.fillStyle = PART_COLOR[part];
    g.fillRect(x + 0.75, p.top + 6, Math.max(0.5, w - 1.5), byteH - 6);
    g.globalAlpha = p.rows;
    /* 端で切れるマスの文字は、見えている側へ寄せる */
    const cx = clamp(x + w / 2, 40, p.w - 40);
    if (w <= 26 || Math.abs(cx - x - w / 2) >= w / 2 - 14) continue;
    const byte = t.bytes[j],
      hex = byte.toString(16).toUpperCase().padStart(2, '0'),
      char = wide?.[0] ?? (part === 'data' && byte >= 32 && byte < 127 ? String.fromCharCode(byte) : ''),
      y = p.top + 3 + byteH / 2;
    g.fillStyle = '#0c0e10';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    if (char === ' ') {
      p.font(12);
      g.fillText('空白', cx, y);
      continue;
    }
    p.font(char ? 17 : 13, 700, p.v.mono);
    g.fillText(char || hex, cx, y);
    if (!char) continue;
    /* 文字の右に、入るだけの説明を添える */
    p.font(12, 500);
    g.textAlign = 'left';
    const note = (wide ? [`UTF-8 で ${wide[1]} バイト`] : [`16 進 ${hex}`, hex]).find(
      (n) => cx + 18 + g.measureText(n).width <= Math.min(p.w, x + w),
    );
    if (note) g.fillText(note, cx + 14, y + 1);
  }
}
function drawBits(p: Pen, t: Track, { bits, bitH, bottom }: Layout): void {
  const { g } = p;
  p.font(Math.min(17, 6 + p.bitPx * 0.5), 600, p.v.mono);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 1;
  for (let k = Math.floor(p.from); k <= p.to; k++) {
    const q = mod(k, BITS),
      on = (t.bytes[q >> 3] >> (7 - (q & 7))) & 1,
      [x] = p.point(p.r, k);
    if (p.bitPx > 16) {
      g.strokeStyle = q % 8 ? 'rgb(255 255 255/.13)' : 'rgb(255 255 255/.45)';
      p.line([x, bits], [x, bottom]);
    }
    g.fillStyle = on ? '#fff' : '#9aa3a9';
    g.fillText(String(on), x + p.bitPx / 2, bits + bitH / 2);
  }
}
/** 読み出した信号。磁化の反転から山・谷へ破線を引く */
function drawSignal(p: Pen, t: Track, { bits, bitH, mid, amp }: Layout): void {
  const { g } = p;
  g.strokeStyle = DIM;
  g.lineWidth = 1;
  p.line([0, mid], [p.w, mid]);
  const wave: [number, number][] = [];
  for (let x = 0; x <= p.w; x += 1.5) {
    const h = mod((p.v.bit + (x - p.cx) / p.bitPx) * 2, HALVES);
    wave.push([x, mid - signalAt(t.flips, h) * amp * 0.92]);
  }
  g.strokeStyle = SIGNAL;
  g.lineWidth = 2;
  g.lineJoin = 'round';
  p.line(...wave);
  if (p.bitPx <= 26) return;
  g.setLineDash([3, 4]);
  g.strokeStyle = 'rgb(242 194 48/.7)';
  p.eachSpan(t.flips, (a, _b, i) => {
    if (i < 0) return;
    const [x] = p.point(p.r, a);
    p.line([x, p.top - 14], [x, p.top + 5]);
    p.line([x, bits + bitH], [x, mid + (i % 2 ? amp : -amp) * 0.86]);
  });
  g.setLineDash([]);
}
/** 行の名前。ヘッドの線より手前に書く */
export function drawRowNames(p: Pen): void {
  const { top, small, bitPx } = p,
    ink = '#f2f2ee';
  p.font(small ? 11 : 12);
  if (bitPx > 26) p.tag('1 はビットの中央、続く 0 は境目で反転', 10, top - 40, ink, true);
  if (bitPx > 6) p.tag('磁化の向き　赤は右・青は左', 10, top - 16, ink, true);
  p.tag('読み出した信号　反転ごとに山か谷', 10, top + (small ? 72 : 80), SIGNAL, true);
}
