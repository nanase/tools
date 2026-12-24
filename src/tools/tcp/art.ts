/** 動かない絵の部品: 建物・木・ルータ・サーバの棚。投影は lib/gfx/iso.ts、色の調子は ping と traceroute のページにそろえる */
import { f1, type Iso, palette, type Vec3 } from '@lib/gfx/iso';
import { ROOFS } from './colors';

const MAT: Record<string, readonly [string, string]> = {
  hs: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  wh: ['#ece9e2 #dedad0 #c6c1b5', '#484b4e #3a3d40 #2d3033'],
  wa: ['#f4ecd9 #eadfc6 #d3c6ab', '#4a4539 #3d392f #302c25'],
  wb: ['#e6edf2 #d2dde6 #b6c4cf', '#3c454d #313a42 #262d33'],
  wc: ['#f0ddd0 #e2c8b7 #cbab97', '#4d4039 #40352f #332a25'],
  gl: ['#cfe2ec #a9c9d9 #86aabd', '#3b5361 #2f4552 #243742'],
  dk: ['#4b5055 #3c4145 #2f3337', '#3a3f44 #2c3035 #202327'],
  bl: ['#6fa3e0 #4a80c2 #35649f', '#5583b8 #41699b #315279'],
  sf: ['#7fa8b4 #668f9c #507683', '#4c6d78 #3e5b65 #324b54'],
  tr: ['#8a6b4c #75593d #5f4730', '#54422f #463626 #382b1e'],
  ...ROOFS,
  qy: ['#d3cfc4 #b9b4a7 #9c9789', '#4b4e50 #3c3f41 #2e3133'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#22302a'],
  gr2: ['#a8bf87', '#1c2823'],
  pv: ['#dfdbd1', '#33373a'],
  sea: ['#9fcbe0', '#12283a'],
  sea2: ['#83b8d3', '#0e2030'],
  sd: ['#eedfb4', '#5c5440'],
  wv: ['#d9eef6', '#2c5068'],
  win: ['#7fa9bf', '#f0d48a'],
  win2: ['#94b9cb', '#5b6b73'],
  lf: ['#6ba45a', '#3e6641'],
  lf2: ['#4f8745', '#30523a'],
  shg: ['#a9bb8c', '#1a2520'],
  shp: ['#c9c4b8', '#282b2e'],
  ho: ['#22282d', '#0b0e10'],
  led: ['#7be08d', '#7be08d'],
  scr: ['#1b2a38', '#0d161e'],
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
/** 窓の並んだ建物 */
export function tower(
  I: Iso,
  m: string,
  x: number,
  y: number,
  d: number,
  w: number,
  h: number,
  o: { rows: number; cx: number; cy: number; top?: string },
): Item {
  const cells = (n: number, W: number): string => {
    let s = '';
    const gx = W / n,
      gz = h / (o.rows + 0.5);
    for (let r = 0; r < o.rows; r++)
      for (let c = 0; c < n; c++)
        s += `<rect class="${(r * 7 + c * 5 + Math.round(x * 3)) % 4 ? 'win' : 'win2'}" x="${f1((c + 0.2) * gx * 100)}" y="${f1((r + 0.35) * gz * 100)}" width="${f1(gx * 60)}" height="${f1(gz * 55)}"/>`;
    return s;
  };
  return [
    x + y + d + w,
    I.top('shp', x + d * 0.2, y + w, x + d + 0.12, y + w + 0.35) +
      I.box(m, x, y, 0, x + d, y + w, h) +
      `<g transform="${I.mX(x + d, y, h, 0.01)}">${cells(o.cy, w)}</g>` +
      `<g transform="${I.mW([x + d, y + w, h], [-0.01, 0, 0], [0, 0, -0.01])}">${cells(o.cx, d)}</g>` +
      (o.top ?? ''),
  ];
}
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
/** ルータ。円柱の上に 4 方向の矢印を描く、ネットワーク図の記号の形 */
export function router(I: Iso, [x, y]: Vec3, r = 0.62): string {
  const h = 0.36;
  const arrow = (a: number, out: boolean): string => {
    const ux = Math.cos(a),
      uy = Math.sin(a),
      q = (t: number, s: number) => I.pt(x + ux * t - uy * s, y + uy * t + ux * s, h),
      [t0, t1] = out ? [0.12, 0.5] : [0.5, 0.12],
      k = out ? -0.15 : 0.15;
    return `M${q(t0, 0).map(f1).join(' ')}L${q(t1, 0).map(f1).join(' ')}M${q(t1 + k, 0.1)
      .map(f1)
      .join(' ')}L${q(t1, 0).map(f1).join(' ')}L${q(t1 + k, -0.1)
      .map(f1)
      .join(' ')}`;
  };
  return (
    `<g class="tcp-rt">` +
    I.cyl('bl', x, y, r, 0, h) +
    `<path d="${arrow(0, true)}${arrow(Math.PI, true)}${arrow(Math.PI / 2, false)}${arrow(-Math.PI / 2, false)}" fill="none" stroke="#fff" stroke-width="${f1(I.s * 0.056)}" stroke-linecap="round" stroke-linejoin="round"/></g>`
  );
}

/** サーバの棚。ランプの列と通気口を描く */
export function racks(I: Iso, [x, y]: Vec3, narrow: boolean): Item {
  const h = narrow ? 1.5 : 1.9,
    one = (yy: number, main: boolean): string => {
      let s = '';
      for (let i = 0; i < 7; i++)
        s += `<rect class="${main ? 'hs' : 'dk'} ft" x="8" y="${10 + i * 25}" width="64" height="19" rx="2"/><circle class="led tcp-led" style="animation-delay:${-((i * 7) % 5) * 0.3}s" cx="17" cy="${19.5 + i * 25}" r="3"/><path d="M28 ${15 + i * 25}v9M34 ${15 + i * 25}v9M40 ${15 + i * 25}v9M46 ${15 + i * 25}v9M52 ${15 + i * 25}v9M58 ${15 + i * 25}v9" stroke="var(--ho)" stroke-width="2.6"/>`;
      return (
        I.box('dk', x - 0.45, yy, 0.08, x + 0.35, yy + 0.8, h) +
        `<g transform="${I.mX(x + 0.351, yy, h, 0.01)} scale(1 ${((h - 0.1) / 1.86).toFixed(3)})">${s}</g>`
      );
    };
  return [
    x + y + 0.1,
    I.box('qy', x - 1.1, y - 1.35, 0, x + 0.95, y + 1.35, 0.08) +
      one(y - 1.22, false) +
      one(y - 0.4, true) +
      one(y + 0.42, false),
  ];
}

export const wave = (I: Iso, x: number, y: number, k = 1): string => {
  const [a, b] = I.pt(x, y);
  return `<path d="M${f1(a)} ${f1(b)}q${5 * k} -4 ${10 * k} 0t${10 * k} 0" fill="none" stroke="var(--wv)" stroke-width="1.8" stroke-linecap="round"/>`;
};
