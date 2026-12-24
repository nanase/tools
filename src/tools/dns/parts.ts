/** 図の部品: 家・サーバの棚・サイトの店・木・封筒。投影は lib/gfx/iso.ts、色の調子はステートマシンの場面の絵にそろえる */
import { f1, type Iso, type Pt, palette } from '@lib/gfx/iso';

const MAT: Record<string, readonly [string, string]> = {
  hs: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  wa: ['#f4ecd9 #eadfc6 #d3c6ab', '#4a4539 #3d392f #302c25'],
  wd: ['#c9a57a #b38e63 #9a774f', '#6d5a46 #5a4a39 #493c2e'],
  wh2: ['#f7f7f4 #e2e2dd #c7c8c3', '#c3c6c4 #a9acab #8d908f'],
  dk: ['#4b5055 #3c4145 #2f3337', '#3a3f44 #2c3035 #202327'],
  bl: ['#6fa3e0 #4a80c2 #35649f', '#5583b8 #41699b #315279'],
  rd1: ['#ea6c5e #d14e41 #ae3b31', '#bb574c #a1453a #83362d'],
  sf: ['#7fa8b4 #668f9c #507683', '#4c6d78 #3e5b65 #324b54'],
  tr: ['#8a6b4c #75593d #5f4730', '#54422f #463626 #382b1e'],
  or: ['#f0924e #d97735 #b35f27', '#b9713f #9a5c32 #7b4927'],
  gn: ['#5dbb7f #429c64 #337f50', '#3f8d5e #33744d #285d3d'],
  qy: ['#d3cfc4 #b9b4a7 #9c9789', '#4b4e50 #3c3f41 #2e3133'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#22302a'],
  win: ['#7fa9bf', '#f0d48a'],
  lf: ['#6ba45a', '#3e6641'],
  lf2: ['#4f8745', '#30523a'],
  shg: ['#a9bb8c', '#1a2520'],
  shp: ['#c9c4b8', '#282b2e'],
  ho: ['#22282d', '#0b0e10'],
  led: ['#7be08d', '#7be08d'],
  cb: ['#3b4a55', '#0b1116'],
  cbi: ['#fdfbf3', '#a9b6bd'],
};
export const sceneCss = (root: string): string =>
  palette(root, MAT, ONE) +
  Object.keys(ONE)
    .map((k) => `${root} .${k}{fill:var(--${k});stroke:none}`)
    .join('');

export type Item = [depth: number, svg: string];

export const tree = (I: Iso, x: number, y: number, k = 1): Item => {
  const [px, py] = I.pt(x, y, 0.35 * k),
    r = I.s * 0.42 * k;
  return [
    x + y,
    `<ellipse class="shg" cx="${f1(px + r * 0.3)}" cy="${f1(I.pt(x, y)[1])}" rx="${f1(r)}" ry="${f1(r * 0.5)}"/>` +
      I.cyl('tr', x, y, 0.06 * k, 0, 0.4 * k) +
      `<circle class="lf2" cx="${f1(px)}" cy="${f1(py - r * 0.75)}" r="${f1(r)}"/><circle class="lf" cx="${f1(px - r * 0.2)}" cy="${f1(py - r * 0.95)}" r="${f1(r * 0.76)}"/>`,
  ];
};
/** 三角屋根の家 */
export function house(I: Iso, m: string, x: number, y: number, d: number, w: number, h: number, roof = 'sf'): Item {
  const r = h + 0.75,
    e = 0.14,
    my = y + w / 2;
  return [
    x + y + d + w,
    I.top('shg', x, y + w, x + d + 0.15, y + w + 0.4) +
      I.box(m, x, y, 0, x + d, y + w, h) +
      I.pa(`${m} fx`, [I.pt(x + d, y, h), I.pt(x + d, y + w, h), I.pt(x + d, my, r)]) +
      I.pa(`${roof} ft`, [
        I.pt(x - e, y - e, h - 0.1),
        I.pt(x + d + e, y - e, h - 0.1),
        I.pt(x + d + e, my, r),
        I.pt(x - e, my, r),
      ]) +
      I.pa(`${roof} fy`, [
        I.pt(x - e, y + w + e, h - 0.1),
        I.pt(x + d + e, y + w + e, h - 0.1),
        I.pt(x + d + e, my, r),
        I.pt(x - e, my, r),
      ]) +
      `<g transform="${I.mX(x + d, y, h, 0.01)}"><rect class="win" x="${w * 18}" y="${h * 30}" width="${w * 24}" height="${h * 34}"/><rect class="win" x="${w * 58}" y="${h * 30}" width="${w * 24}" height="${h * 34}"/></g>`,
  ];
}
/** サーバの棚 n 台。中心は (x, y)、z は床の高さ。off なら灯を消す */
export function racks(
  I: Iso,
  x: number,
  y: number,
  n: number,
  o: { h?: number; z?: number; off?: boolean; mark?: string } = {},
): Item {
  const { h = 1.7, z = 0, off = false } = o,
    w = 0.82,
    y0 = y - (n * w) / 2;
  const one = (yy: number, k: number): string => {
    let s = '';
    for (let i = 0; i < 6; i++)
      s += `<rect class="hs ft" x="8" y="${10 + i * 26}" width="62" height="19" rx="2"/><circle ${off ? 'fill="#5a6168"' : `class="led dn-led" style="animation-delay:${-((i * 7 + k * 3) % 5) * 0.3}s"`} cx="17" cy="${19.5 + i * 26}" r="3.2"/><path d="M29 ${15 + i * 26}v9M36 ${15 + i * 26}v9M43 ${15 + i * 26}v9M50 ${15 + i * 26}v9M57 ${15 + i * 26}v9" stroke="var(--ho)" stroke-width="2.6"/>`;
    return (
      I.box('dk', x - 0.42, yy, z + 0.1, x + 0.36, yy + w - 0.04, z + h) +
      `<g transform="${I.mX(x + 0.361, yy, z + h, 0.01)} scale(1 ${((h - 0.1) / 1.66).toFixed(3)})">${s}</g>`
    );
  };
  let s = I.box(o.mark ?? 'qy', x - 0.8, y0 - 0.3, z, x + 0.85, y0 + n * w + 0.3, z + 0.1);
  for (let k = 0; k < n; k++) s += one(y0 + k * w, k);
  return [x + y + 0.1, s];
}
/** 看板の色で見分ける店。サイトの置き場所を表す */
export function shop(I: Iso, x: number, y: number, m: string, z = 0): Item {
  const d = 1.5,
    w = 2,
    x0 = x - d / 2,
    y0 = y - w / 2,
    x1 = x0 + d,
    h = 1.25;
  let aw = '';
  for (let k = 0; k < 5; k++) {
    const a = y0 + (w / 5) * k,
      b = a + w / 5;
    aw += I.pa(k % 2 ? 'wh2 ft' : `${m} ft`, [
      I.pt(x1, a, z + 0.92),
      I.pt(x1, b, z + 0.92),
      I.pt(x1 + 0.42, b, z + 0.68),
      I.pt(x1 + 0.42, a, z + 0.68),
    ]);
  }
  return [
    x + y,
    I.top('shp', x0 + 0.2, y0 + w, x1 + 0.2, y0 + w + 0.4, z) +
      I.box('wa', x0, y0, z, x1, y0 + w, z + h) +
      I.box(m, x0 - 0.06, y0 - 0.06, z + h, x1 + 0.06, y0 + w + 0.06, z + h + 0.2) +
      `<g transform="${I.mX(x1, y0, z + h, 0.01)}"><rect class="win" x="18" y="56" width="88" height="46"/><rect class="wd fx" x="130" y="52" width="44" height="73"/></g>` +
      aw,
  ];
}
/** 文字の幅の目安 [px]。半角は 0.56、全角は 1 */
export const tw = (s: string, px: number): number =>
  [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 0.56 : 1), 0) * px;
/** 封筒と、その上の吹き出し。shift は吹き出しを左右へ寄せる量 */
export function envelope([x, y]: Pt, color: string, label: string, k = 1, shift = 0): string {
  const w = 11 * k,
    h = w * 0.72,
    lw = tw(label, 12.5) + 18;
  return `<g transform="translate(${f1(x)} ${f1(y)})"><ellipse cy="13" rx="${f1(w * 0.9)}" ry="3.6" fill="#000" opacity=".2"/><rect x="${f1(-w)}" y="${f1(-h)}" width="${f1(2 * w)}" height="${f1(2 * h)}" rx="2.5" fill="${color}" stroke="#fff" stroke-width="1.8"/><path d="M${f1(-w + 1.5)} ${f1(-h + 1.5)}L0 1.5L${f1(w - 1.5)} ${f1(-h + 1.5)}" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>${
    label &&
    `<g transform="translate(0 ${f1(-h - 17)})"><path d="M-5 9L0 15L5 9z" fill="${color}"/><g transform="translate(${f1(shift)} 0)"><rect x="${f1(-lw / 2)}" y="-11" width="${f1(lw)}" height="21" rx="10.5" fill="${color}"/><text class="dn-lb" text-anchor="middle" y="4.5">${label}</text></g></g>`
  }</g>`;
}
/** 停止したサーバの × 印 */
export const crossMark = ([x, y]: Pt): string => {
  const d = 'M-9 -9L9 9M9 -9L-9 9';
  return `<g transform="translate(${f1(x)} ${f1(y)})"><path d="${d}" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="${d}" stroke="var(--warn)" stroke-width="3.6" stroke-linecap="round"/></g>`;
};
