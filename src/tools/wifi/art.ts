/**
 * 端末・親機と、図のマークの絵。投影は lib/gfx/iso.ts。面の色の調子は、ネットワークのほかのページとそろえる。
 * 材質は po・wh2・dk が機器、wa・wb・wh が壁、fo・fb が床、wd・cl・gn・rd が家具
 */
import { f1, type Iso, type Pt, palette } from '@lib/gfx/iso';

const MAT: Record<string, readonly [string, string]> = {
  po: ['#c6cbce #a6acb0 #878d92', '#7a8085 #646a6f #4f5459'],
  wh: ['#ece9e2 #dedad0 #c6c1b5', '#55595d #44484c #35393d'],
  wa: ['#fbf5e6 #e9ddc3 #d3c6ab', '#5a5446 #48422f #383327'],
  wb: ['#eef3f6 #d2dde6 #b6c4cf', '#4a545d #38424b #2a323a'],
  fo: ['#dcbe93 #b8946a #9c7a54', '#5a4b3c #453a30 #382f27'],
  fb: ['#cfd9dc #a8b6bb #8b9aa0', '#3b464c #2f393f #262e33'],
  wd: ['#c9a57a #b38e63 #9a774f', '#6d5a46 #5a4a39 #493c2e'],
  wh2: ['#ffffff #e6e6e1 #c9cac5', '#d3d6d4 #b3b6b5 #949796'],
  dk: ['#4b5055 #3c4145 #2f3337', '#3a3f44 #2c3035 #202327'],
  cl: ['#a9bccb #8ba1b3 #72899c', '#4a5a68 #3b4956 #2f3b46'],
  gn: ['#93b48a #789a70 #61825a', '#46603f #394f34 #2d402a'],
  rd: ['#d98f7c #c0745f #a35d4a', '#7a4b3f #653d33 #513129'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#c3d3a8', '#1d2925'],
  gr2: ['#b4c698', '#19231f'],
  pv: ['#dfdbd1', '#2f3336'],
  shg: ['#00000018', '#00000050'],
  scr: ['#1b2a38', '#0d161e'],
  lf: ['#6ba45a', '#3e6641'],
  lf2: ['#4f8745', '#30523a'],
  hal: ['#ffffff', '#12181c'],
};
/** 面の色の CSS。root の中だけに適用する */
export const sceneCss = (root: string): string =>
  palette(root, MAT, ONE) +
  Object.keys(ONE)
    .map((k) => `${root} .${k}{fill:var(--${k});stroke:none}`)
    .join('') +
  /* 端末の台は、端末の色（currentColor）で塗る */
  `${root} .wi-puck.ft{fill:currentColor}${root} .wi-puck.fx{fill:color-mix(in srgb,currentColor 78%,#000)}${root} .wi-puck.fy{fill:color-mix(in srgb,currentColor 60%,#000)}`;

/** 端末ごとの色。赤は、ぶつかったときだけに使う */
export const HUE = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => `var(--wi-${k})`);

export type Kind = 'pc' | 'phone' | 'tab' | 'game' | 'tv' | 'cam';
export const KINDS: readonly { k: Kind; name: string }[] = [
  { k: 'pc', name: 'ノート PC' },
  { k: 'phone', name: 'スマホ' },
  { k: 'tab', name: 'タブレット' },
  { k: 'game', name: 'ゲーム機' },
  { k: 'tv', name: 'テレビ' },
  { k: 'cam', name: 'カメラ' },
];
/** 色の付いた円い台に載せた端末。原点を (0, 0) とし、置く所へは transform で動かす。I の原点は (0, 0) にする */
export function device(I: Iso, kind: Kind, hue: string): string {
  const h = 0.12;
  let s = `<g style="color:${hue}">${I.cyl('wi-puck', 0, 0, 0.62, 0, h)}`;
  const scr = (x: number, y: number, z: number, w: number, hh: number): string =>
    `<g transform="${I.mX(x, y, z, 0.01)}"><rect class="scr" width="${w}" height="${hh}" rx="3"/><path d="M${w * 0.16} ${hh * 0.3}h${w * 0.5}M${w * 0.16} ${hh * 0.6}h${w * 0.66}" stroke="${hue}" stroke-width="${Math.max(5, hh * 0.13)}" stroke-linecap="round"/></g>`;
  if (kind === 'pc')
    s +=
      I.box('po', -0.18, -0.42, h, 0.36, 0.42, h + 0.05) +
      I.top('dk ft', -0.1, -0.35, 0.14, 0.35, h + 0.051) +
      I.box('po', -0.24, -0.42, h, -0.18, 0.42, h + 0.6) +
      scr(-0.179, -0.37, h + 0.56, 74, 48);
  else if (kind === 'phone')
    s +=
      I.box('wd', -0.1, -0.16, h, 0.14, 0.16, h + 0.08) +
      I.box('dk', -0.05, -0.2, h + 0.08, 0.02, 0.2, h + 0.86) +
      scr(0.021, -0.16, h + 0.82, 32, 70);
  else if (kind === 'tab')
    s +=
      I.box('wd', -0.12, -0.2, h, 0.16, 0.2, h + 0.07) +
      I.box('wh2', -0.06, -0.4, h + 0.07, 0.01, 0.4, h + 0.68) +
      scr(0.011, -0.35, h + 0.63, 70, 51);
  else if (kind === 'game')
    s +=
      I.box('dk', -0.2, -0.36, h, 0.24, 0.2, h + 0.2) +
      `<g transform="${I.mX(0.241, -0.36, h + 0.2, 0.01)}"><path d="M8 11h16" stroke="${hue}" stroke-width="5"/></g>` +
      I.box('wh2', 0.1, 0.24, h, 0.34, 0.46, h + 0.08);
  else if (kind === 'tv')
    s +=
      I.box('dk', -0.12, -0.2, h, 0.12, 0.2, h + 0.06) +
      I.box('dk', -0.05, -0.52, h + 0.1, 0.02, 0.52, h + 0.78) +
      scr(0.021, -0.48, h + 0.74, 96, 60);
  else {
    const [x, y] = I.pt(0.16, 0.05, h + 0.46);
    s +=
      I.cyl('wh2', 0, 0, 0.17, h, h + 0.1) +
      I.cyl('wh2', 0, 0, 0.06, h + 0.1, h + 0.3) +
      I.box('wh2', -0.16, -0.17, h + 0.28, 0.16, 0.17, h + 0.62);
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(I.s * 0.1)}" class="scr"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(I.s * 0.045)}" fill="${hue}"/>`;
  }
  return `${s}</g>`;
}
/** 親機。2 本のアンテナを立てた平たい箱 */
export function apArt(I: Iso, x: number, y: number, z: number, k = 1, cls = ''): string {
  const ant = (dy: number): string => {
    const [a, b] = I.pt(x - 0.14 * k, y + dy * k, z + 0.2 * k),
      [c, d] = I.pt(x - 0.18 * k, y + dy * 1.15 * k, z + 0.92 * k);
    return `<path d="M${f1(a)} ${f1(b)}L${f1(c)} ${f1(d)}" stroke="var(--dk-x)" stroke-width="${f1(I.s * 0.085 * k)}" stroke-linecap="round"/>`;
  };
  return (
    `<g class="${cls}">` +
    ant(-0.34) +
    ant(0.34) +
    I.box('wh2', x - 0.26 * k, y - 0.46 * k, z, x + 0.26 * k, y + 0.46 * k, z + 0.24 * k) +
    `<g transform="${I.mX(x + 0.261 * k, y - 0.46 * k, z + 0.24 * k, 0.01 * k)}"><circle cx="16" cy="12" r="4" fill="#2f9e5c"/><circle cx="30" cy="12" r="4" fill="#2f9e5c"/><circle cx="44" cy="12" r="4" fill="#2f9e5c"/></g></g>`
  );
}
/** 床に広がる円。中心と半径 [m] */
export const ring = (I: Iso, x: number, y: number, r: number, attr: string): string => {
  const [a, b] = I.pt(x, y);
  return `<ellipse cx="${f1(a)}" cy="${f1(b)}" rx="${f1(r * I.s * Math.sqrt(1.5))}" ry="${f1(r * I.s * Math.SQRT1_2)}" ${attr}/>`;
};
/** 点の列を閉じた、床の上の形の d */
export const poly = (I: Iso, ps: readonly { x: number; y: number }[]): string =>
  `M${ps.map((p) => I.pt(p.x, p.y).map(f1).join(' ')).join('L')}Z`;
/** 衝突のマーク */
export const burst = ([x, y]: Pt, r: number, f: number, col = 'var(--wi-bad)'): string => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + 0.2,
      k = 0.55 + 0.45 * f,
      p = (q: number): string => `${f1(x + Math.cos(a) * r * q * k)} ${f1(y + Math.sin(a) * r * q * k * 0.8)}`;
    d += `M${p(0.5)}L${p(1)}`;
  }
  return `<path d="${d}" stroke="${col}" stroke-width="${f1(r * 0.13)}" stroke-linecap="round" fill="none"/>`;
};
/** 角の丸いラベル。中心が (x, y) */
export const pill = (
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  txt: string,
  cls = 'wi-pl',
  stroke = 'none',
): string =>
  `<g transform="translate(${f1(x)} ${f1(y)})"><rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${h}" rx="${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/><text class="${cls}" text-anchor="middle" y="${f1(h * 0.24)}">${txt}</text></g>`;
/** 鉢植え */
export const plant = (I: Iso, x: number, y: number, k: number): string => {
  const [a, b] = I.pt(x, y, 0.75 * k),
    r = I.s * 0.34 * k;
  return `${I.cone('rd', x, y, 0.16 * k, 0.22 * k, 0, 0.36 * k)}<circle class="lf2" cx="${f1(a)}" cy="${f1(b)}" r="${f1(r)}"/><circle class="lf" cx="${f1(a - r * 0.2)}" cy="${f1(b - r * 0.25)}" r="${f1(r * 0.72)}"/>`;
};
