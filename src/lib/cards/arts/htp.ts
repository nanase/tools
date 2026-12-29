/** HTTP: サーバから届いた色の箱が、ブラウザの Web ページの部品（見出し・写真・文章）になっていく */
import { ease, mod, P, r1 } from '../draw';

export const loop = 6.2;

const rect = (c: string, x: number, y: number, w: number, h: number, ex = ''): string =>
  w > 0.05 && h > 0.05 ? `<rect class="${c}" x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}"${ex}/>` : '';
/** 風景の写真。上から k の割合まで表示する */
function photo(x: number, y: number, w: number, h: number, k = 1): string {
  if (k <= 0.02) return '';
  const X = (v: number): number => r1(x + v * w),
    Y = (v: number): number => r1(y + v * h),
    c = Math.min(1, k),
    // 稜線と地面を、表示した高さで切る
    hill = (pts: [number, number][]): string => {
      const o: string[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, p] = pts[i],
          [b, q] = pts[i + 1];
        o.push(`${X(a)} ${Y(Math.min(p, c))}`);
        if ((p - c) * (q - c) < 0) o.push(`${X(a + ((b - a) * (c - p)) / (q - p))} ${Y(c)}`);
      }
      const l = pts[pts.length - 1];
      return `M${o.join('L')}L${X(l[0])} ${Y(Math.min(l[1], c))}V${Y(c)}H${X(pts[0][0])}Z`;
    };
  let s = rect('w3', x, y, w, h * c);
  if (c > 0.42) s += `<circle class="sn" cx="${X(0.76)}" cy="${Y(0.27)}" r="${r1(h * 0.14)}"/>`;
  if (c > 0.3)
    s += P(
      'fb',
      hill([
        [0, 0.78],
        [0.36, 0.28],
        [0.72, 0.8],
      ]),
    );
  if (c > 0.62)
    s +=
      P(
        'w4',
        hill([
          [0.4, 0.98],
          [0.72, 0.56],
          [1, 0.86],
        ]),
      ) + (c > 0.8 ? P('s3 ', `M${r1(x + 1)} ${r1(y + h * c - 1)}H${r1(x + w - 1)}`) : '');
  return s;
}
/** サーバのラック。両側に支柱のあるラックに薄い機器が積まれ、左にランプ、右に通気口が並ぶ */
function rack(x: number, y: number, w: number, h: number, n: number, on: (i: number) => boolean): string {
  const u = (h - 3) / n;
  let s = P('c', `M${x + 3} ${y + h}v2M${x + w - 3} ${y + h}v2`) + rect('fs', x, y, w, h, ' rx="1"'),
    vent = '',
    a = '',
    b = '';
  for (let i = 0; i < n; i++) {
    const t = y + 1.5 + u * i,
      c = r1(t + u / 2);
    s += rect('pd', x + 2.8, t + 0.6, w - 5.6, u - 1.2) + rect('c t', x + 2.8, t + 0.6, w - 5.6, u - 1.2);
    for (let j = 0; j < 4; j++) vent += `M${r1(x + w - 5 - j * 2.2)} ${r1(c - u * 0.2)}V${r1(c + u * 0.2)}`;
    if (on(i)) a += `M${x + 5.6} ${c}h.01`;
    else b += `M${x + 5.6} ${c}h.01`;
  }
  s += P('t', vent, ' style="stroke:var(--vf-ink);opacity:.85"');
  return (
    s +
    (b ? P('', b, ' style="stroke:var(--vf-ink);opacity:.45"') : '') +
    (a ? P('', a, ' style="stroke:#74e085;stroke-width:3"') : '')
  );
}
/** ブラウザの窓の外側 */
const win = (x: number, y: number, w: number, h: number, bar = 7.5): string =>
  P('fs', `M${x} ${y}h${w}v${h}h${-w}Z`) +
  P(
    'c',
    `M${x} ${y + bar}h${w}M${x + 3.5} ${y + bar / 2}h.01M${x + 7} ${y + bar / 2}h.01M${x + 12} ${y + bar / 2}H${x + w - 4}`,
  );

const T0 = 4.45,
  /** 初めに、リクエストの封筒がサーバへ向かう時間 */
  ASK = 0.75,
  /** 箱の色と、箱が属する部品（0 サイトの見出し、1 写真、2 記事の題、3 文章） */
  Q = [
    ['w4', 0],
    ['fa', 2],
    ['fc', 3],
    ['fc', 3],
    ['fb', 1],
    ['fb', 1],
    ['fb', 1],
    ['fb', 1],
    ['fb', 1],
    ['fb', 1],
  ] as const,
  CNT = [1, 6, 1, 2],
  GAP = 0.36,
  FLY = 1.05;
export function art(t: number): string {
  const u = Math.round(mod(t + T0, loop) * 1000) / 1000,
    out = ease((u - loop + 0.45) / 0.4),
    k = [0, 0, 0, 0];
  for (const [n, [, p]] of Q.entries()) k[p] += ease((u - ASK - n * GAP - FLY) / 0.16) / CNT[p];
  let s = P('c', 'M68 20H94M68 30H94') + win(2, 2, 66, 44);
  let g =
    k[0] > 0.02
      ? rect('w4', 3, 10.6, 64, 6 * k[0]) +
        (k[0] > 0.9 ? P('', 'M7 13.6H20M44 13.6h4M52 13.6h4M60 13.6h3', ' style="stroke:var(--screen)"') : '')
      : '';
  g += rect('fc', 6, 20, 28, 22, ' style="opacity:.13"') + photo(6, 20, 28, 22, k[1]);
  if (k[2] > 0.02) g += `<path class="a w" d="M39 22H${r1(39 + 24 * k[2])}"/>`;
  [28.5, 33, 37.5, 42].forEach((y, i) => {
    const v = Math.min(1, k[3] * 4 - i);
    if (v > 0.02) g += P('c t', `M39 ${y}H${r1(39 + (i === 3 ? 15 : 24) * v)}`);
  });
  s += out > 0 ? `<g opacity="${r1(1 - out)}">${g}</g>` : g;
  Q.forEach(([c], n) => {
    const v = (u - ASK - n * GAP) / FLY;
    if (v > 0 && v < 1) s += rect(c, 95 - 23 * v - 3, 22, 6, 6);
  });
  if (u < ASK) {
    const x = r1(71 + (15 * u) / ASK);
    s += P('fs', `M${x} 22h8v6h-8z`) + P('s4', `M${x} 22h8v6h-8zl4 3.5l4 -3.5`);
  }
  s += win(2, 2, 66, 44).replace('class="fs"', 'class="c"');
  return (
    s + rack(93, 2, 25, 42, 6, (i) => u > ASK * 0.9 && u < ASK + Q.length * GAP && (i + Math.floor(u / GAP)) % 6 < 4)
  );
}
