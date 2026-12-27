/** 動かない絵: 4 軒の家と送れる数の庭・ルータ・待ち行列の棚の土台・細い回線・川・サーバ */
import { f1, type Iso, isoAt, type Pt, type Vec3 } from '@lib/gfx/iso';
import { house, type Item, racks, router, sceneCss, tower, tree, wave } from './art';

export interface Lay {
  narrow: boolean;
  W: number;
  H: number;
  I: Iso;
  /** 送り手の家の中心 */
  home: [number, number][];
  /** 庭。手前と奥の端の y、1 ますの大きさ、横の数、縦の数 */
  yf: number;
  yb: number;
  tile: number;
  cols: number;
  rows: number;
  /** 家からルータまでの道 */
  way: [number, number][][];
  /** ルータ・棚の出口・回線の両端・向こうのルータ・サーバの y（x は 0） */
  rt: number;
  out: number;
  cell: number;
  l0: number;
  l1: number;
  r2: number;
  sv: number;
  river: [number, number];
  /** 確認の戻り道。サーバの手前からルータまで */
  back: [number, number][];
  /** 破棄されたパケットの置き場所。奥の端の y と手前の端の x、1 ますの大きさ。奥行き 5 個・横 3 個 */
  pit: { x: number; y: number; c: number };
}
/** 確認の戻り道の x */
const RX = -1.3;
const YF = -7.9,
  ways = (xs: number[], rt: number): [number, number][][] =>
    xs.map((x) => {
      const lane = Math.abs(x) < 2.4 ? -7.1 : -6.6;
      return [
        [x, YF],
        [x, lane],
        [Math.sign(x) * 0.5, lane],
        [0, rt],
      ];
    });
const mk = (xs: number[], o: Pick<Lay, 'narrow' | 'W' | 'H' | 'I' | 'l1' | 'r2' | 'sv' | 'river' | 'tile'>): Lay => ({
  ...o,
  home: xs.map((x) => [x, -11.7]),
  yf: YF,
  yb: YF - o.tile * 6 - 0.2,
  cols: 5,
  rows: 6,
  way: ways(xs, -5.9),
  rt: -5.9,
  out: -0.95,
  back: [
    [RX, o.sv - 0.8],
    [RX, -5.3],
    [-0.45, -5.9],
  ],
  pit: { x: 1.15, y: -5, c: 0.5 },
  cell: 0.45,
  l0: -0.65,
});
export const WIDE = mk([-4.8, -1.6, 1.6, 4.8], {
  narrow: false,
  W: 1120,
  H: 690,
  I: isoAt(624, 402, 35),
  l1: 6.6,
  r2: 7.2,
  sv: 9.9,
  river: [1.4, 5.2],
  tile: 0.46,
});
export const NARROW = mk([-3.75, -1.25, 1.25, 3.75], {
  narrow: true,
  W: 400,
  H: 312,
  I: isoAt(266, 184, 17.6),
  l1: 3.6,
  r2: 4.2,
  sv: 6.4,
  river: [0.4, 2.9],
  tile: 0.4,
});

export function sceneSvg(L: Lay, root: string): string {
  const { I, W, H, home, way, river, narrow } = L,
    far = 44,
    coast = (y: number, s: number): Pt[] => {
      const ps: Pt[] = [];
      for (let x = -far; x <= far; x += 0.5)
        ps.push(I.pt(x, y + s * (0.22 * Math.sin(x * 0.9) + 0.12 * Math.sin(x * 2.1 + 1))));
      return ps;
    },
    area = (cls: string, a: number, b: number): string =>
      `<path class="${cls}" d="M${[...coast(a, 1), ...coast(b, 1).reverse()].map((p) => p.map(f1).join(' ')).join('L')}Z"/>`,
    cable = (ps: readonly (readonly [number, number])[], w: number): string => {
      const d = I.path(ps.map((p) => [p[0], p[1], 0.02] as Vec3));
      return `<path d="${d}" fill="none" stroke="var(--cb)" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="var(--cbi)" stroke-width="${w * 0.42}" stroke-linejoin="round" stroke-linecap="round"/>`;
    };
  const it: Item[] = [];
  home.forEach(([x, y], i) => {
    const [k, d] = house(I, ['wa', 'wb'][i % 2], x - 0.75, y - 0.85, 1.5, 1.7, 0.95, `c${i}`);
    it.push([k, `<g class="tcp-hm" data-n="${i}">${d}</g>`]);
  });
  it.push(racks(I, [0, L.sv, 0], narrow));
  const yard = home
    .map(([x]) => I.box('qy', x - (L.cols * L.tile) / 2 - 0.08, L.yb, 0, x + (L.cols * L.tile) / 2 + 0.08, L.yf, 0.1))
    .join('');
  let waves = '';
  if (narrow) {
    it.push(tree(I, -4, -5.4, 0.8), tree(I, 5.2, 4.6, 0.9), tree(I, 2.6, 5.4, 0.8), tree(I, -3.4, 4.4, 0.8));
    waves = [
      [-4, 1.6],
      [-6.4, 1.2],
      [3.6, 1.8],
      [6.4, 1.2],
    ]
      .map(([x, y]) => wave(I, x, y, 0.8))
      .join('');
  } else {
    it.push(
      tree(I, -8.6, -8.4, 0.9),
      tree(I, 6.4, -4.6),
      tree(I, 7.6, -3.8, 0.9),
      tree(I, -7.4, -0.6, 0.9),
      tower(I, 'wb', -4.6, 6.6, 1.4, 1.4, 2.8, { rows: 7, cx: 3, cy: 3 }),
      tower(I, 'wa', -7, 6.4, 1.5, 1.5, 1.7, { rows: 4, cx: 3, cy: 3 }),
      tower(I, 'wh', -4.8, 9, 1.4, 1.5, 1.9, { rows: 5, cx: 3, cy: 3 }),
      tree(I, -2.6, 6.8, 0.9),
      tree(I, 3.4, 7.2),
      tree(I, 2.6, 10.8, 0.9),
    );
    waves = [
      [-3, 2.6],
      [-5.4, 4],
      [-8.2, 2.8],
      [-11, 3.8],
      [2.8, 3.8],
      [5, 2.6],
      [7.6, 4],
      [-1.8, 4.3],
    ]
      .map(([x, y]) => wave(I, x, y))
      .join('');
  }
  it.sort((a, b) => a[0] - b[0]);
  const back = it.filter((i) => i[0] < -5.5 || narrow),
    front = it.filter((i) => !back.includes(i));
  return (
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="4 軒の家からのパケットが、ルータの待ち行列と細い回線を通ってサーバへ届く図"><style>${sceneCss(root)}</style>` +
    `<rect class="gr" width="${W}" height="${H}"/>${area('sd', river[0] - 0.3, river[1] + 0.3)}${area('sea', ...river)}${area('sea2', river[0] + 1.1, river[1] - 1.1)}${waves}` +
    `<path d="${I.path(L.back.map(([x, y]): Vec3 => [x, y, 0.02]))}" fill="none" stroke="var(--ackway)" stroke-width="${narrow ? 5 : 10}" stroke-linejoin="round" stroke-linecap="round"/>` +
    I.box('pv', L.pit.x - 0.06, L.pit.y - 0.06, 0, L.pit.x + L.pit.c * 3 + 0.06, L.pit.y + L.pit.c * 5 + 0.06, 0.05) +
    way.map((w) => cable(w, narrow ? 3.4 : 5)).join('') +
    cable(
      [
        [0, L.l1],
        [0, L.sv],
      ],
      narrow ? 4 : 6,
    ) +
    yard +
    [...back, ...front].map((i) => i[1]).join('') +
    router(I, [0, L.rt, 0], 0.72) +
    I.box('qy', -0.36, L.out - L.cell * 9.7, 0, 0.36, L.out + L.cell * 0.7, 0.1) +
    router(I, [0, L.r2, 0], 0.5) +
    '</svg>'
  );
}
