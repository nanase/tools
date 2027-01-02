/** 機器・木・封筒・マークの絵。投影は lib/gfx/iso.ts、色の調子はネットワークのほかのページにそろえる */
import { f1, type Iso, type Pt, palette } from '@lib/gfx/iso';
import type { Id, Mark } from './core';

const MAT: Record<string, readonly [string, string]> = {
  po: ['#c6cbce #a6acb0 #878d92', '#7a8085 #646a6f #4f5459'],
  hs: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  wh: ['#ece9e2 #dedad0 #c6c1b5', '#55595d #44484c #35393d'],
  wa: ['#fbf5e6 #e9ddc3 #d3c6ab', '#5a5446 #48422f #383327'],
  wb: ['#eef3f6 #d2dde6 #b6c4cf', '#4a545d #38424b #2a323a'],
  fo: ['#dcbe93 #b8946a #9c7a54', '#5a4b3c #453a30 #382f27'],
  fb: ['#cfd9dc #a8b6bb #8b9aa0', '#3b464c #2f393f #262e33'],
  wd: ['#c9a57a #b38e63 #9a774f', '#6d5a46 #5a4a39 #493c2e'],
  wh2: ['#ffffff #e6e6e1 #c9cac5', '#d3d6d4 #b3b6b5 #949796'],
  dk: ['#4b5055 #3c4145 #2f3337', '#454b51 #353a3f #262a2e'],
  bl: ['#6fa3e0 #4a80c2 #35649f', '#5583b8 #41699b #315279'],
  gn: ['#93b48a #789a70 #61825a', '#46603f #394f34 #2d402a'],
  rd: ['#d98f7c #c0745f #a35d4a', '#7a4b3f #653d33 #513129'],
  qy: ['#d3cfc4 #b9b4a7 #9c9789', '#4b4e50 #3c3f41 #2e3133'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#22302a'],
  shg: ['#00000018', '#00000050'],
  scr: ['#1b2a38', '#0d161e'],
  lf: ['#6ba45a', '#3e6641'],
  lf2: ['#4f8745', '#30523a'],
  ho: ['#22282d', '#0b0e10'],
  cb: ['#3b4a55', '#0b1116'],
  cbi: ['#fdfbf3', '#a9b6bd'],
  pp: ['#ffffff', '#eef0ec'],
  sky: ['#9fd0ea', '#79b2d2'],
};
export const sceneCss = (root: string): string =>
  palette(root, MAT, ONE) +
  Object.keys(ONE)
    .map((k) => `${root} .${k}{fill:var(--${k});stroke:none}`)
    .join('');

/** 小さな絵。画面と紙に出す、山と太陽の写真 */
const photo = (w: number, h: number): string =>
  `<rect class="sky" width="${w}" height="${h}"/><circle cx="${w * 0.76}" cy="${h * 0.28}" r="${h * 0.13}" fill="#f6c34a"/><path d="M0 ${h}V${h * 0.74}L${w * 0.32} ${h * 0.34}L${w * 0.55} ${h * 0.66}L${w * 0.72} ${h * 0.5}L${w} ${h * 0.78}V${h}z" fill="#4e8a5a"/>`;
/** 画面に出す Web ページ */
const lines = (w: number, h: number, c = '#7be08d'): string =>
  `<path d="M${w * 0.1} ${h * 0.24}h${w * 0.3}M${w * 0.1} ${h * 0.46}h${w * 0.62}M${w * 0.1} ${h * 0.68}h${w * 0.48}" stroke="${c}" stroke-width="${h * 0.08}" fill="none"/>`;

/** 机の上などに置いた機器。(x, y) は床の中心、z は床の高さ。arq-got の部分はデータが届いた後だけ表示する */
export function device(I: Iso, id: Id, x: number, y: number): string {
  let s = '';
  if (id === 'pc') {
    const z = 0.72;
    s += I.top('shg', x - 0.4, y - 0.9, x + 0.75, y + 1.15);
    for (const [a, b] of [
      [-0.5, -0.95],
      [0.45, -0.95],
      [-0.5, 0.87],
      [0.45, 0.87],
    ])
      s += I.box('wd', x + a, y + b, 0, x + a + 0.08, y + b + 0.08, z);
    s += I.box('wd', x - 0.56, y - 1, z, x + 0.58, y + 1, z + 0.07);
    const t = z + 0.07;
    s +=
      I.box('po', x - 0.12, y - 0.5, t, x + 0.42, y + 0.5, t + 0.05) +
      I.top('dk ft', x - 0.06, y - 0.42, x + 0.22, y + 0.42, t + 0.051) +
      I.box('po', x - 0.18, y - 0.5, t + 0.03, x - 0.12, y + 0.5, t + 0.72) +
      `<g transform="${I.mX(x - 0.119, y - 0.45, t + 0.68, 0.01)}"><rect class="scr" width="90" height="58"/>${lines(90, 58)}<g class="arq-got"><rect class="pp" width="90" height="58"/><g transform="translate(8 8)">${photo(40, 30)}</g><path d="M54 12h28M54 21h28M54 30h20M8 47h70" stroke="#6b757c" stroke-width="4"/></g></g>`;
  } else if (id === 'pr') {
    const z = 0.6;
    s +=
      I.top('shg', x - 0.4, y - 0.7, x + 0.7, y + 0.95) +
      I.box('wd', x - 0.5, y - 0.75, 0, x + 0.5, y + 0.75, z) +
      '<g class="arq-bd">' +
      I.box('dk', x - 0.36, y - 0.55, z, x + 0.36, y + 0.55, z + 0.14) +
      I.box('wh2', x - 0.38, y - 0.57, z + 0.14, x + 0.38, y + 0.57, z + 0.5) +
      I.box('wh', x - 0.26, y - 0.44, z + 0.5, x + 0.2, y + 0.44, z + 0.55) +
      `<g transform="${I.mX(x + 0.381, y - 0.57, z + 0.5, 0.01)}"><rect class="ho" x="16" y="17" width="82" height="12"/><circle class="arq-led" cx="104" cy="7" r="3.4"/></g>` +
      `<g class="arq-got">${I.top('shg', x + 0.38, y - 0.36, x + 0.98, y + 0.4, z + 0.24)}<g transform="${I.mW([x + 0.38, y - 0.36, z + 0.27], [0, 0.01, 0], [0.01, 0, -0.0004])}"><rect class="pp" width="72" height="62"/><g transform="translate(9 7)">${photo(54, 34)}</g><path d="M9 48h54M9 55h36" stroke="#6b757c" stroke-width="3"/></g></g></g>`;
  } else if (id === 'tv') {
    const z = 0.42;
    s +=
      I.top('shg', x - 0.3, y - 1.2, x + 0.6, y + 1.45) +
      I.box('wd', x - 0.36, y - 1.2, 0, x + 0.36, y + 1.2, z) +
      I.box('dk', x - 0.16, y - 0.4, z, x + 0.18, y + 0.4, z + 0.06) +
      I.box('dk', x - 0.05, y - 0.98, z + 0.12, x + 0.05, y + 0.98, z + 1.24) +
      `<g transform="${I.mX(x + 0.051, y - 0.93, z + 1.18, 0.01)}"><rect class="scr" width="186" height="100"/><g class="arq-got">${photo(186, 100)}</g></g>`;
  } else if (id === 'nas') {
    const z = 0.45;
    s +=
      I.top('shg', x - 0.4, y - 0.55, x + 0.7, y + 0.85) +
      I.box('wd', x - 0.5, y - 0.6, 0, x + 0.5, y + 0.6, z) +
      I.box('dk', x - 0.36, y - 0.4, z, x + 0.36, y + 0.4, z + 0.76) +
      `<g transform="${I.mX(x + 0.361, y - 0.4, z + 0.76, 0.01)}">${[0, 1, 2, 3].map((i) => `<rect class="hs ft" x="${8 + i * 14}" y="9" width="11" height="54" rx="1.5"/><path d="M${10.5 + i * 14} 16h6" stroke="var(--ho)" stroke-width="2.4"/>`).join('')}<circle class="arq-led" cx="71" cy="14" r="3.2"/><circle class="arq-led arq-blink" cx="71" cy="25" r="3.2"/><g class="arq-got"><rect x="66" y="36" width="10" height="27" rx="2" fill="#7be08d"/></g></g>`;
  } else if (id === 'rt') {
    const z = 0.45;
    s +=
      I.top('shg', x - 0.3, y - 0.6, x + 0.6, y + 0.9) +
      I.box('wd', x - 0.4, y - 0.65, 0, x + 0.4, y + 0.65, z) +
      `<g class="arq-bd">${router(I, x, y, z)}</g>`;
  } else s += racks(I, x, y);
  return s;
}
/** ルータ。円柱の上に 4 方向の矢印を描く、ネットワーク図の記号の形 */
function router(I: Iso, x: number, y: number, z: number): string {
  const r = 0.5,
    h = z + 0.3;
  const arrow = (a: number, out: boolean): string => {
    const ux = Math.cos(a),
      uy = Math.sin(a),
      q = (t: number, s: number): string =>
        I.pt(x + ux * t - uy * s, y + uy * t + ux * s, h)
          .map(f1)
          .join(' '),
      [t0, t1] = out ? [0.1, 0.4] : [0.4, 0.1],
      k = out ? -0.12 : 0.12;
    return `M${q(t0, 0)}L${q(t1, 0)}M${q(t1 + k, 0.08)}L${q(t1, 0)}L${q(t1 + k, -0.08)}`;
  };
  return `${I.cyl('bl', x, y, r, z, h)}<path d="${arrow(0, true)}${arrow(Math.PI, true)}${arrow(Math.PI / 2, false)}${arrow(-Math.PI / 2, false)}" fill="none" stroke="#fff" stroke-width="${f1(I.s * 0.045)}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
/** スイッチ（ハブ）。前面にポートとランプが並ぶ平たい箱 */
export function hub(I: Iso, x: number, y: number, z = 0.02): string {
  return (
    I.top('shg', x - 0.4, y - 0.8, x + 0.65, y + 1.05) +
    I.box('hs', x - 0.45, y - 0.9, z, x + 0.45, y + 0.9, z + 0.26) +
    `<g transform="${I.mX(x + 0.451, y - 0.9, z + 0.26, 0.01)}">${[0, 1, 2, 3, 4].map((i) => `<rect class="ho" x="${14 + i * 32}" y="10" width="21" height="13" rx="1"/><circle class="arq-led arq-blink" style="animation-delay:-${(i * 0.37) % 1.5}s" cx="${24 + i * 32}" cy="5.4" r="2.4"/>`).join('')}</g>`
  );
}
/** サーバの棚 */
function racks(I: Iso, x: number, y: number): string {
  const h = 1.7,
    w = 0.82;
  const one = (yy: number, k: number): string => {
    let s = '';
    for (let i = 0; i < 6; i++)
      s += `<rect class="hs ft" x="8" y="${10 + i * 26}" width="62" height="19" rx="2"/><circle class="arq-led arq-blink" style="animation-delay:${-((i * 7 + k * 3) % 5) * 0.3}s" cx="17" cy="${19.5 + i * 26}" r="3.2"/><path d="M29 ${15 + i * 26}v9M36 ${15 + i * 26}v9M43 ${15 + i * 26}v9M50 ${15 + i * 26}v9M57 ${15 + i * 26}v9" stroke="var(--ho)" stroke-width="2.6"/>`;
    return `${I.box('dk', x - 0.42, yy, 0.1, x + 0.36, yy + w - 0.04, h)}<g transform="${I.mX(x + 0.361, yy, h, 0.01)} scale(1 ${((h - 0.1) / 1.66).toFixed(3)})">${s}</g>`;
  };
  return I.box('qy', x - 0.8, y - w - 0.3, 0, x + 0.85, y + w + 0.3, 0.1) + one(y - w, 0) + one(y, 1);
}
export const tree = (I: Iso, x: number, y: number, k = 1): string => {
  const [px, py] = I.pt(x, y, 0.35 * k),
    r = I.s * 0.3 * k;
  return `<ellipse class="shg" cx="${f1(px + r * 0.3)}" cy="${f1(I.pt(x, y)[1])}" rx="${f1(r)}" ry="${f1(r * 0.5)}"/>${I.cyl('wd', x, y, 0.05 * k, 0, 0.4 * k)}<circle class="lf2" cx="${f1(px)}" cy="${f1(py - r * 0.75)}" r="${f1(r)}"/><circle class="lf" cx="${f1(px - r * 0.2)}" cy="${f1(py - r * 0.95)}" r="${f1(r * 0.76)}"/>`;
};
export const plant = (I: Iso, x: number, y: number, k: number): string => {
  const [a, b] = I.pt(x, y, 0.75 * k),
    r = I.s * 0.34 * k;
  return `${I.cone('rd', x, y, 0.16 * k, 0.22 * k, 0, 0.36 * k)}<circle class="lf2" cx="${f1(a)}" cy="${f1(b)}" r="${f1(r)}"/><circle class="lf" cx="${f1(a - r * 0.2)}" cy="${f1(b - r * 0.25)}" r="${f1(r * 0.72)}"/>`;
};
/** ラベルの幅 [px]。文字の幅は半角を 0.6、全角を 1 として見積もる */
export const pillW = (s: string): number =>
  [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 0.6 : 1), 0) * 12.5 + 18;
/** 図の上に出す文字のラベル。中心は (0, 0) */
export const pill = (text: string, color: string, shift = 0): string => {
  const w = pillW(text);
  return `<g transform="translate(${f1(shift)} 0)"><rect x="${f1(-w / 2)}" y="-11" width="${f1(w)}" height="21" rx="10.5" fill="${color}"/><text class="arq-lb" text-anchor="middle" y="4.5">${text}</text></g>`;
};
/** ラベルの下の、指す先を示す三角 */
export const tail = (color: string): string => `<path d="M-5 9L0 15L5 9z" fill="${color}"/>`;
/** 封筒と、その上のラベル。shift はラベルを左右へ寄せる量 */
export function envelope([x, y]: Pt, color: string, label: string, k = 1, shift = 0): string {
  const w = 12 * k,
    h = w * 0.72;
  return `<g transform="translate(${f1(x)} ${f1(y)})"><ellipse cy="14" rx="${f1(w * 0.9)}" ry="3.6" fill="#000" opacity=".2"/><rect x="${f1(-w)}" y="${f1(-h)}" width="${f1(2 * w)}" height="${f1(2 * h)}" rx="2.5" fill="${color}" stroke="#fff" stroke-width="1.8"/><path d="M${f1(-w + 1.5)} ${f1(-h + 1.5)}L0 1.5L${f1(w - 1.5)} ${f1(-h + 1.5)}" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>${
    label && `<g transform="translate(0 ${f1(-h - 17)})">${tail(color)}${pill(label, color, shift)}</g>`
  }</g>`;
}
const MARK: Readonly<Record<Mark, string>> = {
  ok: 'M-5 0.5L-1.5 4L5.5 -4',
  none: 'M-4.5 0H4.5',
  no: 'M-4 -4L4 4M4 -4L-4 4',
};
/** 機器の上の ✓・−・× */
export function mark([x, y]: Pt, m: Mark, k = 1): string {
  const c = m === 'ok' ? 'var(--arq-rep)' : 'var(--ink-3)';
  return `<g transform="translate(${f1(x)} ${f1(y)}) scale(${k})"><circle r="11" fill="${c}" stroke="#fff" stroke-width="2"/><path d="${MARK[m]}" fill="none" stroke="var(--surface)" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}
