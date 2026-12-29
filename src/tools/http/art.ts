/** やり取りの背景: 芝生・ケーブル・木・サーバのラック。投影は lib/gfx/iso.ts、色の調子は DNS と TCP のページにそろえる */
import { f1, type Iso, isoAt, palette } from '@lib/gfx/iso';

/** 立体の 3 面（上・+X・+Y）の色。明るい配色と暗い配色 */
const MAT: Record<string, readonly [string, string]> = {
  'htp-rk': ['#4b5055 #3c4145 #2f3337', '#3a3f44 #2c3035 #202327'],
  'htp-un': ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  'htp-tk': ['#8a6b4c #75593d #5f4730', '#54422f #463626 #382b1e'],
  'htp-fl': ['#d3cfc4 #b9b4a7 #9c9789', '#4b4e50 #3c3f41 #2e3133'],
};
const ONE: Record<string, readonly [string, string]> = {
  'htp-gr': ['#b9cd9a', '#22302a'],
  'htp-sd': ['#a9bb8c', '#1a2520'],
  'htp-l1': ['#6ba45a', '#3e6641'],
  'htp-l2': ['#4f8745', '#30523a'],
  'htp-vt': ['#22282d', '#0b0e10'],
  'htp-led': ['#7be08d', '#7be08d'],
  'htp-c1': ['#3b4a55', '#0b1116'],
  'htp-c2': ['#fdfbf3', '#a9b6bd'],
};
const css = (root: string): string =>
  palette(root, MAT, ONE) +
  Object.keys(ONE)
    .map((k) => `${root} .${k}{fill:var(--${k});stroke:none}`)
    .join('');

type Item = [depth: number, svg: string];
function tree(I: Iso, x: number, y: number, k: number): Item {
  const [px, py] = I.pt(x, y, 0.35 * k),
    r = I.s * 0.42 * k;
  return [
    x + y,
    `<ellipse class="htp-sd" cx="${f1(px + r * 0.3)}" cy="${f1(I.pt(x, y)[1])}" rx="${f1(r)}" ry="${f1(r * 0.5)}"/>` +
      I.cyl('htp-tk', x, y, 0.06 * k, 0, 0.4 * k) +
      `<circle class="htp-l2" cx="${f1(px)}" cy="${f1(py - r * 0.75)}" r="${f1(r)}"/><circle class="htp-l1" cx="${f1(px - r * 0.2)}" cy="${f1(py - r * 0.95)}" r="${f1(r * 0.76)}"/>`,
  ];
}
/** サーバのラック 3 台。薄い機器にランプと通気口がある */
function racks(I: Iso, h: number): Item {
  const one = (y: number, main: boolean): string => {
    let s = '';
    for (let i = 0; i < 7; i++) {
      const v = 15 + i * 25;
      s +=
        `<rect class="${main ? 'htp-un' : 'htp-rk'} ft" x="8" y="${10 + i * 25}" width="64" height="19" rx="2"/>` +
        `<circle class="htp-led htp-blink" style="animation-delay:${-((i * 7) % 5) * 0.3}s" cx="17" cy="${19.5 + i * 25}" r="3"/>` +
        `<path d="${[28, 34, 40, 46, 52, 58].map((x) => `M${x} ${v}v9`).join('')}" stroke="var(--htp-vt)" stroke-width="2.6"/>`;
    }
    return (
      I.box('htp-rk', -0.45, y, 0.08, 0.35, y + 0.8, h) +
      `<g transform="${I.mX(0.351, y, h, 0.01)} scale(1 ${((h - 0.1) / 1.86).toFixed(3)})">${s}</g>`
    );
  };
  return [
    0.1,
    I.box('htp-fl', -1.1, -1.35, 0, 0.95, 1.35, 0.08) + one(-1.22, false) + one(-0.4, true) + one(0.42, false),
  ];
}
/** 背景の SVG。narrow はブラウザの下に置く横長の図 */
export function backdrop(root: string, narrow: boolean): string {
  const W = narrow ? 400 : 1146,
    H = narrow ? 132 : 560,
    I = narrow ? isoAt(330, 66, 25) : isoAt(1016, 146, 41),
    items = narrow
      ? [racks(I, 1.5), tree(I, -2.6, -0.6, 0.8)]
      : [racks(I, 1.9), tree(I, -1.9, 1.5, 0.9), tree(I, -2.4, -3.2, 0.8)],
    d = narrow ? 'M22 0V84H296' : 'M500 134H940',
    cable = (w: number, c: string): string =>
      `<path d="${d}" stroke="var(--htp-${c})" stroke-width="${w}" fill="none"/>`;
  return (
    `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><style>${css(root)}</style>` +
    `<rect class="htp-gr" width="${W}" height="${H}"/>${cable(7, 'c1')}${cable(3, 'c2')}` +
    items
      .sort((a, b) => a[0] - b[0])
      .map((x) => x[1])
      .join('') +
    `<text class="htp-nm" x="${narrow ? 330 : 926}" y="${narrow ? 119 : 166}" text-anchor="${narrow ? 'middle' : 'end'}">サーバ</text></svg>`
  );
}
