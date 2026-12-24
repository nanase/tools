/** 図の動かない絵: 3 段の台に並ぶサーバ・家・キャッシュサーバ・サイト */
import { f1, type Iso, isoAt, type Vec3 } from '@lib/gfx/iso';
import { ADDR, HOMES, homeName, type Ks, ksName, ksOf, MOVED, MOVER, type Srv, srvName } from './core';
import { house, type Item, racks, sceneCss, shop, tree } from './parts';
import type { Site } from './story';

export interface Layout {
  narrow: boolean;
  W: number;
  H: number;
  I: Iso;
  /** 階層のサーバ */
  at: Record<Srv, Vec3>;
  ks: Record<Ks, Vec3>;
  home: Vec3[];
  site: Record<Site, Vec3>;
  /** サーバを載せる 3 段の台。奥行きは −y から y まで */
  deck: [x0: number, x1: number, y: number, z: number][];
  trees: [number, number][];
}
/** 台の高さ */
const ZS = [3.1, 2, 0.9];
/** xs は段ごとの左右の位置、g は com・net・org の間隔 */
const mk = (
  o: Pick<Layout, 'narrow' | 'W' | 'H' | 'I' | 'ks' | 'home' | 'site' | 'trees'> & { xs: number[]; g: number },
): Layout => {
  const { xs, g } = o;
  return {
    ...o,
    at: {
      '.': [xs[0], 0, ZS[0]],
      com: [xs[1], -g, ZS[1]],
      net: [xs[1], 0, ZS[1]],
      org: [xs[1], g, ZS[1]],
      'example.com': [xs[2], -g, ZS[2]],
      'example.net': [xs[2], 0, ZS[2]],
      'example.org': [xs[2], g, ZS[2]],
    },
    deck: [
      [xs[0] - 1.5, xs[0] + 2.1, 2.4, ZS[0]],
      [xs[1] - 2.7, xs[1] + 3, g + 2, ZS[1]],
      [xs[2] - 1.9, xs[2] + 3, g + 2, ZS[2]],
    ],
  };
};
/** 図の座標から、地面の上の位置を求める */
const on =
  (ox: number, oy: number, k: number) =>
  (px: number, py: number): Vec3 => {
    const sum = (2 * (py - oy)) / k,
      dif = (ox - px) / (k * Math.cos(Math.PI / 6));
    return [(sum + dif) / 2, (sum - dif) / 2, 0];
  };
const w = on(568, 338, 29),
  n = on(190, 178, 15);
const xy = (ps: Vec3[]): [number, number][] => ps.map((p) => [p[0], p[1]]);
export const WIDE = mk({
  narrow: false,
  W: 1120,
  H: 680,
  I: isoAt(568, 338, 29),
  xs: [-9.6, -4.4, 0.8],
  g: 4.4,
  ks: { k0: w(345, 440), k1: w(545, 535) },
  home: [w(112, 450), w(236, 572), w(417, 609)],
  site: { org: w(1030, 295), net: w(1030, 432), neo: w(1030, 574), blog: w(838, 452), www: w(838, 592) },
  trees: xy([
    w(560, 40),
    w(400, 92),
    w(330, 130),
    w(1080, 200),
    w(34, 560),
    w(100, 640),
    w(690, 560),
    w(930, 520),
    w(660, 640),
    w(940, 372),
  ]),
});
export const NARROW = mk({
  narrow: true,
  W: 400,
  H: 604,
  I: isoAt(190, 178, 15),
  xs: [-9.6, -4.4, 0.8],
  g: 4.8,
  ks: { k0: n(62, 250), k1: n(172, 458) },
  home: [n(38, 354), n(116, 394), n(74, 514)],
  site: { org: n(335, 282), net: n(335, 362), blog: n(335, 442), www: n(222, 546), neo: n(335, 546) },
  trees: xy([n(40, 50), n(80, 90), n(24, 170), n(240, 330), n(250, 420), n(24, 420), n(28, 575), n(130, 570)]),
});
const own = (name: string): [string, string] => [name, ADDR[name]];
/** サイトの名前とアドレス */
const SITE: Record<Site, [name: string, addr: string]> = {
  www: own(MOVER),
  neo: ['引っ越し先', MOVED],
  blog: own('blog.example.com'),
  net: own('www.example.net'),
  org: own('www.example.org'),
};

/** root は包む要素のセレクタ。動く物は client.ts が #dn-x・#dn-pill・#dn-pk に描く */
export function mapSvg(L: Layout, root: string): string {
  const { I, narrow, W, H, at, deck, ks, home, site } = L;
  let s = '';
  const trees: Item[] = L.trees.map(([x, y]) => tree(I, x, y));
  const btn = (id: string, label: string, inner: string): string =>
    `<g class="dn-s" data-s="${id}" role="button" tabindex="0" aria-pressed="false" aria-label="${label}">${inner}</g>`;
  s += trees
    .filter((t) => t[0] < 0)
    .map((t) => t[1])
    .join('');
  const line = (a: Vec3, b: Vec3): string => {
    /* 段の縁を通って下の段へつなぐ */
    const B = b[0] === at.com[0] ? 1.9 : 1.2,
      A = deck[a[0] === at['.'][0] ? 0 : 1],
      y = a[0] === at['.'][0] ? 1.95 : a[1],
      p: Vec3[] = [
        [a[0] + 0.8, a[1], a[2] + 0.02],
        [a[0] + 0.8, y, a[2] + 0.02],
        [A[1], y, a[2] + 0.02],
        [A[1], y, b[2] + 0.02],
        [b[0] - B, y, b[2] + 0.02],
        [b[0] - B, b[1], b[2] + 0.02],
        [b[0], b[1], b[2] + 0.02],
      ];
    return `<path d="${I.path(p)}" fill="none" stroke="var(--ink-3)" stroke-width="${narrow ? 2.2 : 3.2}" stroke-linejoin="round" opacity=".75"/>`;
  };
  const rows: Srv[][] = [['.'], ['com', 'net', 'org'], ['example.com', 'example.net', 'example.org']];
  deck.forEach(([x0, x1, y, z], k) => {
    s += I.top('shg', x0 + 0.3, y, x1 + 0.4, y + 0.5) + I.box('qy', x0, -y, 0, x1, y, z);
    s += `<g transform="${I.mX(x1, -y, z, 0.01)}"><text class="dn-dk" x="${k === 1 ? 232 : narrow ? 30 : 45}" y="${f1(Math.min(z, 2) * 50 + 20)}" font-size="${narrow ? [64, 63, 72][k] : 58}">${['ルートサーバ', 'TLD サーバ', '権威サーバ'][k]}</text></g>`;
    if (k === 1) for (const c of rows[1]) s += line(at['.'], at[c]);
    if (k === 2) for (const u of rows[1]) s += line(at[u], at[`example.${u}` as Srv]);
    for (const n of rows[k]) {
      const [x, y2, z2] = at[n],
        [px, py] = I.pt(x + 1.5, y2 - 0.55, z2);
      s += btn(
        n,
        `${srvName(n)}を停止`,
        `${racks(I, x, y2, k === 0 ? 3 : k === 1 ? 2 : 1, { h: narrow ? 1.6 : 1.5, z: z2 })[1]}<text class="dn-nm dn-t" text-anchor="middle" x="${f1(px)}" y="${f1(py + (narrow ? 4 : 5))}">${k ? n : ''}</text>`,
      );
    }
  });
  const wire = (ps: Vec3[]): string => {
    const d = I.path(ps);
    return `<path d="${d}" fill="none" stroke="var(--cb)" stroke-width="${narrow ? 3.8 : 5}" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="var(--cbi)" stroke-width="${narrow ? 1.5 : 2}" stroke-linejoin="round"/>`;
  };
  home.forEach((h, i) => {
    const k = ks[ksOf(HOMES[i])];
    s += wire([[h[0], h[1], 0.02], narrow ? [k[0], h[1], 0.02] : [h[0], k[1], 0.02], [k[0], k[1], 0.02]]);
  });
  const tag = (p: Vec3, dy: number, n: string, sub = ''): string => {
    const [x, y] = I.pt(...p);
    return `<g text-anchor="middle" transform="translate(${f1(x)} ${f1(y + dy)})"><text class="dn-nm">${n}</text>${sub && `<text class="dn-ad" y="${narrow ? 12 : 15}">${sub}</text>`}</g>`;
  };
  const items: Item[] = trees.filter((t) => t[0] >= 0);
  home.forEach((h, i) => {
    items.push([
      h[0] + h[1],
      `<g class="dn-s dn-hm" data-h="${i}" role="button" tabindex="0" aria-label="${homeName(HOMES[i])} から開く">${house(I, 'wa', h[0] - 0.9, h[1] - 0.95, 1.8, 1.9, 1, 'sf')[1]}${tag(h, narrow ? 24 : 42, homeName(HOMES[i]))}</g>`,
    ]);
  });
  for (const k of ['k0', 'k1'] as const)
    items.push([
      ks[k][0] + ks[k][1],
      btn(
        k,
        `${ksName(k)} を停止`,
        racks(I, ks[k][0], ks[k][1], 2, { h: 1.7 })[1] + tag(ks[k], narrow ? 32 : 54, ksName(k)),
      ),
    ]);
  for (const k of Object.keys(site) as Site[]) {
    const [x, y] = site[k],
      one = (m: string, name: string, cls = ''): string =>
        `<g class="${cls}">${shop(I, x, y, m)[1]}${tag(site[k], narrow ? 28 : 46, name, SITE[k][1])}</g>`;
    items.push([
      x + y,
      `<g data-site="${k}">${k === 'www' ? one('gn', MOVER, 'dn-gn') + one('or', '引っ越し前', 'dn-or') : one(k === 'neo' ? 'gn' : 'bl', SITE[k][0])}</g>`,
    ]);
  }
  items.sort((a, b) => a[0] - b[0]);
  s += items.map((i) => i[1]).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="奥にルート・TLD・権威のサーバが 3 段に並び、手前に 3 軒の家と 2 台のキャッシュサーバ、右にサイトがある図"><style>${sceneCss(root)}</style><rect class="gr" width="${W}" height="${H}"/>${s}<g id="dn-x"></g><g id="dn-pill"></g><g id="dn-pk"></g></svg>`;
}
