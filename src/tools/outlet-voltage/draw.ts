/** 図の線・文字・つなぎ目の SVG */
import { f1, type Pt } from '@lib/gfx/iso';
import type { Net } from './layout';

/** 線の色。中性線は白い線に濃い縁を付ける */
const wireColor = (n: Net): string => (n === 'N' ? 'var(--ov-n-wire)' : `var(--ov-${n.toLowerCase()})`);
const edgeColor = (n: Net, k: number): string =>
  n === 'N' ? 'var(--ov-n-edge)' : `color-mix(in srgb, ${wireColor(n)} ${k}%, #10181c)`;
/** 線の名前の文字の色 */
export const nameColor = (n: Net): string => (n === 'N' ? 'var(--ov-n)' : wireColor(n));

export const line = (d: string, color: string, w: number, attr = ''): string =>
  `<path class="ov-ln" d="${d}" stroke="${color}" stroke-width="${w}" ${attr}/>`;

/** 電線。glow を渡すと、電圧が出ていてはいけない線として、その太さだけ外を赤くふちどる */
export const wire = (n: Net, d: string, w: number, glow = 0): string =>
  (glow ? line(d, 'var(--warn)', w + glow, 'opacity=".5"') : '') +
  line(d, edgeColor(n, 62), w + 1.8) +
  line(d, wireColor(n), w);

/** 電線のつなぎ目 */
export const joint = (p: Pt, n: Net, r: number): string =>
  `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${r}" fill="${wireColor(n)}" stroke="${edgeColor(n, 55)}" stroke-width="1.2"/>`;

export const ring = (p: Pt, r: number, color: string, w: number, attr = ''): string =>
  `<circle cx="${f1(p[0])}" cy="${f1(p[1])}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}" ${attr}/>`;

export interface TextStyle {
  size: number;
  /** 文字の色。既定は --ink */
  fill?: string;
  /** 文字のふちの色。下の絵と重なっても読めるように、下の絵の色にする */
  halo?: string;
  bold?: boolean;
  anchor?: 'middle' | 'end';
  /** 足す属性 */
  attr?: string;
}
export const text = (p: Pt, s: string, o: TextStyle): string =>
  `<text class="ov-t" x="${f1(p[0])}" y="${f1(p[1])}" font-size="${o.size}" fill="${o.fill ?? 'var(--ink)'}"${
    o.halo ? ` stroke="${o.halo}"` : ''
  }${o.bold ? ' font-weight="700"' : ''}${o.anchor ? ` text-anchor="${o.anchor}"` : ''} ${o.attr ?? ''}>${s}</text>`;

/** 図の中の黒い丸ボタン。to へ点線を引く */
export function pill([x, y]: Pt, name: string, narrow: boolean, to?: Pt): string {
  const size = narrow ? 10.5 : 13,
    h = narrow ? 10 : 13,
    w = (name.length * size) / 2 + (narrow ? 7 : 12);
  return (
    (to
      ? `<path d="M${f1(to[0])} ${f1(to[1])}L${f1(x)} ${f1(y)}" stroke="var(--ink)" stroke-width="1.4" stroke-dasharray="2 2.5"/>`
      : '') +
    `<rect x="${f1(x - w - 4)}" y="${f1(y - h - 5)}" width="${f1(w * 2 + 8)}" height="${h * 2 + 10}" fill="transparent"/>` +
    `<rect x="${f1(x - w)}" y="${f1(y - h)}" width="${f1(w * 2)}" height="${h * 2}" rx="${h}" fill="var(--ink)" stroke="var(--sw-t)" stroke-width="2"/>` +
    text([x, y + (narrow ? 4 : 5)], name, { size, bold: true, anchor: 'middle', fill: 'var(--surface)' })
  );
}
