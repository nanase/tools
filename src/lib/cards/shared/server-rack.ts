/** サーバのラック。支柱のある箱に薄い機器を積み、左にランプ、右に通気口を並べる。DNS・TCP・ping と traceroute の図柄で使う */
import { P, r1 } from '../draw';

const box = (c: string, x: number, y: number, w: number, h: number, ex = ''): string =>
  `<rect class="${c}" x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}"${ex}/>`;

/** (x, y) は左上。h は脚を除いた高さ、n は機器の段数、on はランプのついている段 */
export function serverRack(
  x: number,
  y: number,
  w: number,
  h: number,
  n: number,
  on: (i: number) => boolean,
  foot = 2,
): string {
  const u = (h - 2) / n,
    /* 幅に合わせて通気口の数を減らし、ランプとの間を空ける */
    vents = Math.floor((w - 9) / 2.6);
  let s = P('c', `M${x + 3} ${y + h}v${foot}M${x + w - 3} ${y + h}v${foot}`) + box('fs', x, y, w, h, ' rx="1"'),
    unit = '',
    vent = '',
    lit = '',
    dim = '';
  for (let i = 0; i < n; i++) {
    const top = y + 1 + u * i,
      c = r1(top + u / 2);
    unit += box('pd', x + 2, top + 0.5, w - 4, u - 1) + box('c t', x + 2, top + 0.5, w - 4, u - 1);
    for (let j = 0; j < vents; j++) vent += `M${r1(x + w - 4 - j * 2.2)} ${r1(c - u * 0.16)}v${r1(u * 0.32)}`;
    if (on(i)) lit += `M${x + 4.4} ${c}h.01`;
    else dim += `M${x + 4.4} ${c}h.01`;
  }
  s += unit + P('t', vent, ' style="stroke:var(--vf-ink);opacity:.8"');
  if (dim) s += P('', dim, ' style="stroke:var(--vf-ink);opacity:.45"');
  return s + (lit ? P('', lit, ' style="stroke:#74e085;stroke-width:3"') : '');
}
