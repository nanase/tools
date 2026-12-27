/** 辞書の木の図。釉薬のタイルを真ちゅうの金具でつなぐ */
import type { Tree } from './model';

export interface TreeLook {
  T: Tree;
  /** 節の色。透過の画素は null */
  rgb: (v: number) => readonly [number, number, number] | null;
  on: ReadonlySet<number>;
  /** 足した項目の番号（なければ −1） */
  nw: number;
  /** 図を置く所の大きさ [CSS px] */
  boxW: number;
  boxH: number;
}
export interface TreeDrawing {
  w: number;
  h: number;
  svg: string;
  /** 節の中心（送る先を決める） */
  at: (k: number) => [number, number];
}
const css = (r: readonly number[]): string => `rgb(${r.join(',')})`;
const lum = (r: readonly number[]): number => (r[0] * 0.3 + r[1] * 0.6 + r[2] * 0.1) / 255;

/** 番号の色: 暗い面に白、明るい面に黒（クラスなし）、透過は通常の文字色 */
const tone = (r: readonly number[] | null): string => (r ? (lum(r) <= 0.55 ? ' class="gf-w"' : '') : ' class="gf-g"');

const CHK = (id: string, s: number): string =>
  `<pattern id="${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><rect width="${s}" height="${s}" class="gf-gl"/><path class="gf-gl2" d="M0 0h${s / 2}v${s / 2}H0zM${s / 2} ${s / 2}h${s / 2}v${s / 2}h-${s / 2}z"/></pattern>`;

export function tileTree(o: TreeLook): TreeDrawing {
  const { T, on, nw } = o,
    CW = 30,
    CH = 41,
    S = 26,
    span = T.leaves * CW,
    w = Math.max(280, span + 20, o.boxW),
    X = (x: number): number => 10 + x * CW + CW / 2,
    Y = (d: number): number => 9 + d * CH,
    h = Math.max(o.boxH, Y(T.depth) + S + 8);
  let lo = '',
    hi = '',
    nodes = '';
  T.nodes.forEach((n, k) => {
    const x = X(n.x),
      y = Y(n.d),
      rgb = o.rgb(n.v),
      cls = n.code === nw ? ' nw' : on.has(k) ? ' on' : '';
    if (n.parent >= 0) {
      const p = T.nodes[n.parent],
        px = X(p.x),
        py = Y(p.d) + S - 1,
        my = y - 7.5,
        r = Math.min(5, Math.abs(px - x) / 2),
        s = Math.sign(x - px),
        d =
          r < 0.5
            ? `M${px} ${py}V${y + 2}`
            : `M${px} ${py}V${my - r}Q${px} ${my} ${px + s * r} ${my}H${x - s * r}Q${x} ${my} ${x} ${my + r}V${y + 2}`,
        a = on.has(k) && on.has(n.parent),
        b = n.code === nw && on.has(n.parent),
        path = (c: string): string => `<path class="${c}" d="${d}"/>`;
      if (a || b) hi += path(`gf-rod ${a ? 'on' : 'nw'}`);
      else lo += path('gf-rod') + path('gf-rodh');
    }
    const L = x - S / 2;
    nodes +=
      `<g class="gf-tile${cls}"><rect class="gf-sh" x="${L + 1.5}" y="${y + 2.5}" width="${S}" height="${S}" rx="3.5"/>` +
      `<rect x="${L}" y="${y}" width="${S}" height="${S}" rx="3.5" fill="${rgb ? css(rgb) : 'url(#gfck)'}"/>` +
      `<path class="gf-bl" d="M${L + 1.2} ${y + S - 2}V${y + 3.5}a2.3 2.3 0 0 1 2.3-2.3H${L + S - 2}"/>` +
      `<path class="gf-bd" d="M${L + S - 1.2} ${y + 2}V${y + S - 3.5}a2.3 2.3 0 0 1-2.3 2.3H${L + 2}"/>` +
      `<path class="gf-gs" d="M${L + 2.4} ${y + 4.4}a2 2 0 0 1 2-2H${L + 14}Q${L + 6} ${y + 6} ${L + 2.4} ${y + 14}z"/>` +
      (cls
        ? `<rect class="gf-rg" x="${L - 1.6}" y="${y - 1.6}" width="${S + 3.2}" height="${S + 3.2}" rx="4.5"/>`
        : '') +
      `<text x="${x}" y="${y + S / 2 + 4}"${tone(rgb)}>${n.code}</text></g>`;
  });
  return {
    w,
    h,
    svg: `<defs>${CHK('gfck', 8)}</defs>${lo}${hi}${nodes}`,
    at: (k) => [X(T.nodes[k].x), Y(T.nodes[k].d) + S / 2],
  };
}
