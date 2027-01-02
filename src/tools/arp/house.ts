/** 図の配置と動かない部分: 家の中の 5 台とスイッチ、家の外の Web サーバ。広い図と狭い図の 2 種類がある */
import { f1, type Iso, isoAt, type Pt, type Vec3 } from '@lib/gfx/iso';
import { device, hub, plant, sceneCss, tree } from './art';
import { HOSTS, type Id, jp, LAN } from './core';

export interface Layout {
  narrow: boolean;
  W: number;
  H: number;
  I: Iso;
  /** 床の広さ */
  A: number;
  B: number;
  at: Record<Id, readonly [number, number]>;
  sw: readonly [number, number];
  /** 機器からスイッチまでのケーブル（床の上） */
  way: Record<Id, Vec3[]>;
  tag: Record<Id, readonly [dx: number, dy: number]>;
}
const Z = 0.02;
const v = (...ps: [number, number][]): Vec3[] => ps.map(([x, y]) => [x, y, Z] as Vec3);
const COS = Math.cos(Math.PI / 6);
/** web は Web サーバを置く位置（図の座標）、tag は機器の足元から名前までのずれ */
function make(
  narrow: boolean,
  [W, H]: readonly [number, number],
  [ox, oy, s]: readonly [number, number, number],
  web: Pt,
  tag: Layout['tag'],
): Layout {
  const sum = (2 * (web[1] - oy)) / s,
    dif = (web[0] - ox) / (s * COS),
    at: Layout['at'] = {
      pc: [5.6, 1.5],
      pr: [1.1, 1.3],
      tv: [0.75, 4.9],
      nas: [6.1, 7.4],
      rt: [2.3, 8.7],
      web: [(sum - dif) / 2, (sum + dif) / 2],
    },
    sw = [3.4, 4.6] as const,
    [sx, sy] = sw;
  return {
    narrow,
    W,
    H,
    I: isoAt(ox, oy, s),
    A: 7,
    B: 9.8,
    at,
    sw,
    tag,
    way: {
      pc: v([at.pc[0] - 0.6, at.pc[1]], [at.pc[0] - 0.6, sy - 0.5], [sx + 0.5, sy - 0.5]),
      pr: v([at.pr[0] + 0.5, at.pr[1]], [sx - 0.1, at.pr[1]], [sx - 0.1, sy - 0.9]),
      tv: v([at.tv[0] + 0.36, sy], [sx - 0.45, sy]),
      nas: v([at.nas[0], at.nas[1] - 0.6], [at.nas[0], sy + 0.4], [sx + 0.5, sy + 0.4]),
      rt: v([at.rt[0], at.rt[1] - 0.6], [at.rt[0], at.rt[1] - 1.1], [sx + 0.15, at.rt[1] - 1.1], [sx + 0.15, sy + 0.9]),
      web: narrow
        ? v([at.web[0], at.web[1]], [at.web[0], 11.5], [at.rt[0], 11.5], [at.rt[0], at.rt[1] + 0.6])
        : v([at.web[0], at.web[1] + 1], [at.web[0], at.rt[1]], [at.rt[0] - 0.4, at.rt[1]]),
    },
  };
}
export const WIDE = make(false, [1120, 556], [368, 92, 50], [684, 158], {
  pc: [0, 60],
  pr: [-94, -4],
  tv: [82, -45],
  nas: [92, 6],
  rt: [6, 48],
  web: [0, -141],
});
export const NARROW = make(true, [400, 400], [172, 66, 26], [318, 330], {
  pc: [4, 34],
  pr: [-62, 2],
  tv: [40, -50],
  nas: [50, 4],
  rt: [2, 27],
  web: [0, 34],
});
/** マークを出す高さ */
const HEAD: Readonly<Record<Id, number>> = { pc: 1.95, pr: 1.6, tv: 2.1, nas: 1.75, rt: 1.35, web: 1.95 };
/** 機器の上の、マークを出す点 */
export const over = (L: Layout, id: Id): Pt => L.I.pt(L.at[id][0], L.at[id][1], HEAD[id]);

/** 経路の上の点。f は 0〜1、長さに比例して進む */
export function along(L: Layout, ps: readonly Vec3[], f: number, z = 0.3): Pt {
  const len = ps.slice(1).map((p, i) => Math.hypot(p[0] - ps[i][0], p[1] - ps[i][1]));
  let d = f * len.reduce((a, b) => a + b, 0),
    i = 0;
  while (i < len.length - 1 && d > len[i]) d -= len[i++];
  const k = Math.min(1, d / len[i]),
    a = ps[i],
    b = ps[i + 1];
  return L.I.pt(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, z);
}

export function houseSvg(L: Layout, root: string): string {
  const { I, W, H, A, B, at, sw, way, narrow, tag } = L,
    h = 1.5,
    t = 0.1;
  const cable = (ps: readonly Vec3[]): string => {
    const d = I.path(ps);
    return `<path d="${d}" fill="none" stroke="var(--cb)" stroke-width="${narrow ? 4 : 6}" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="var(--cbi)" stroke-width="${narrow ? 1.6 : 2.4}" stroke-linejoin="round" stroke-linecap="round"/>`;
  };
  let planks = '';
  for (let x = 0.7; x < A; x += 0.7)
    planks += I.path([
      [x, 0, 0],
      [x, B, 0],
    ]);
  const label = `<g transform="${I.mX(A, 0, 0, 0.01)}"><text class="arq-net" x="${narrow ? 420 : 470}" y="${narrow ? 40 : 31}" font-size="${narrow ? 36 : 27}">家のネットワーク 192.0.2.0/24</text></g>`;
  const back =
    I.top('shg', 0.3, B, A + 0.4, B + 0.5) +
    I.top('shg', A, 0.3, A + 0.5, B) +
    I.box('wh', -t, -t, narrow ? -0.55 : -0.42, A, B, 0) +
    I.top('fo ft', 0, 0, A, B) +
    `<path d="${planks}" fill="none" stroke="var(--fo-x)" stroke-width="1" opacity=".5"/>` +
    I.top('fb ft', 1.7, 3.1, 5, 6.2, 0.004) +
    label +
    I.box('wb', -t, -t, 0, 0, B, h) +
    I.box('wa', -t, -t, 0, A, 0, h) +
    `<g transform="${I.mX(0.001, 7.2, 1.28, 0.01)}"><rect class="wh2 ft" width="150" height="82"/><path class="sky" d="M6 6H72V76H6zM78 6H144V76H78z"/></g>` +
    (narrow
      ? ''
      : `<g transform="${I.mY(4.7, 0.001, 1.26)}"><rect class="wh2 ft" width="1.3" height=".72"/><path class="sky" d="M.06 .06H.62V.66H.06zM.68 .06H1.24V.66H.68z"/></g>`);
  const name = (id: Id): string => {
    const [x, y] = I.pt(at[id][0], at[id][1]),
      [dx, dy] = tag[id],
      g = narrow ? 12 : 15;
    return `<g class="arq-tag" data-n="${id}" style="--halo:var(${id === 'web' ? '--gr' : id === 'tv' ? '--wb-t' : id === 'pr' ? '--wa-x' : '--fo-t'})" text-anchor="middle" transform="translate(${f1(x + dx)} ${f1(y + dy)})"><text class="arq-nm">${HOSTS[id].name}</text><text class="arq-ip" y="${g}">${HOSTS[id].ip}</text><text class="arq-pw" y="${id === 'pr' ? -g - 1 : 2 * g}">電源オフ</text></g>`;
  };
  const order: Id[] = ['web', 'pr', 'tv', 'pc', 'rt', 'nas'];
  const dev = (id: Id): string =>
    `<g class="arq-d" data-d="${id}" ${id === 'rt' ? '' : `role="button" tabindex="0" aria-label="${jp`${HOSTS[id].name}に送信`}"`}><ellipse class="arq-sel" cx="${f1(I.pt(...at[id])[0])}" cy="${f1(I.pt(...at[id])[1])}" rx="${f1(I.s * 1.35)}" ry="${f1(I.s * 0.78)}"/>${device(I, id, at[id][0], at[id][1])}</g>`;
  const [hx, hy] = I.pt(sw[0], sw[1]);
  const trees: [number, number][] = narrow
    ? [
        [366, 70],
        [40, 330],
        [96, 372],
        [232, 380],
      ]
    : [
        [46, 168],
        [980, 246],
        [40, 440],
        [130, 510],
        [690, 520],
        [470, 48],
        [812, 330],
      ];
  const T = trees.map(([x, y]) => tree(isoAt(x, y, narrow ? 22 : 44), 0, 0)).join('');
  return (
    `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="家の中でパソコン・プリンタ・テレビ・NAS・ルータがスイッチにつながり、ルータの先の家の外に Web サーバがある図"><style>${sceneCss(root)}</style><rect class="gr" width="${W}" height="${H}"/>${T}${narrow ? '' : cable(way.web.slice(0, 2).concat([[-0.1, at.rt[1], Z]])) + dev('web')}${back}` +
    LAN.map((i) => cable(way[i])).join('') +
    cable(
      narrow
        ? way.web
        : [
            [0, at.rt[1], Z],
            [at.rt[0] - 0.4, at.rt[1], Z],
          ],
    ) +
    plant(I, 6.4, 4.2, narrow ? 1 : 0.9) +
    order
      .slice(narrow ? 0 : 1, 3)
      .map(dev)
      .join('') +
    hub(I, sw[0], sw[1]) +
    order.slice(3).map(dev).join('') +
    `<text class="arq-nm" style="--halo:var(--fo-t)" text-anchor="middle" x="${f1(hx + (narrow ? 57 : 98))}" y="${f1(hy + (narrow ? 9 : 14))}">スイッチ</text>` +
    order.map(name).join('') +
    `<g id="arq-pk"></g></svg>`
  );
}
