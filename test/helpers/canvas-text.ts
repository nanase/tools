/** 描画の記録（snapshot/support.ts）から、canvas に書いた文字と範囲を取り出す。幅は偽の measureText の値で、実機の幅とは違う */
import { log } from '../snapshot/support';

export interface CanvasText {
  s: string;
  /** 範囲 [px]。textBaseline は middle と alphabetic だけを見る */
  l: number;
  t: number;
  r: number;
  b: number;
}

const widthOf = (s: string): number => [...s].reduce((w, c) => w + (c.charCodeAt(0) > 0xff ? 12 : 6), 0);

export function texts(): CanvasText[] {
  const out: CanvasText[] = [];
  let align = 'start',
    base = 'alphabetic';
  for (const line of log().lines) {
    const set = line.match(/\.(textAlign|textBaseline)="?(\w+)/);
    if (set) {
      if (set[1] === 'textAlign') align = set[2];
      else base = set[2];
    }
    const m = line.match(/\.fillText\("(.*)",([-\d.e]+),([-\d.e]+)\)$/);
    if (!m) continue;
    const x = Number(m[2]),
      y = Number(m[3]),
      w = widthOf(m[1]),
      l = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x,
      t = base === 'middle' ? y - 6 : y - 9;
    out.push({ s: m[1], l, t, r: l + w, b: t + 12 });
  }
  return out;
}
export const overlaps = (a: CanvasText, b: CanvasText): boolean => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
