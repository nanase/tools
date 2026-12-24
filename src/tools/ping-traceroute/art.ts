/** 経路の絵: 地面・海・建物・ルータ。投影は lib/gfx/iso.ts、色の調子はステートマシンの場面の絵にそろえる */
import { f1, type Iso, isoAt, type Pt, palette, type Vec3 } from '@lib/gfx/iso';

const MAT: Record<string, readonly [string, string]> = {
  po: ['#c6cbce #a6acb0 #878d92', '#7a8085 #646a6f #4f5459'],
  hs: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  wh: ['#ece9e2 #dedad0 #c6c1b5', '#484b4e #3a3d40 #2d3033'],
  wa: ['#f4ecd9 #eadfc6 #d3c6ab', '#4a4539 #3d392f #302c25'],
  wb: ['#e6edf2 #d2dde6 #b6c4cf', '#3c454d #313a42 #262d33'],
  wc: ['#f0ddd0 #e2c8b7 #cbab97', '#4d4039 #40352f #332a25'],
  gl: ['#cfe2ec #a9c9d9 #86aabd', '#3b5361 #2f4552 #243742'],
  fo: ['#d6b48a #b8946a #9c7a54', '#54463a #453a30 #382f27'],
  wd: ['#c9a57a #b38e63 #9a774f', '#6d5a46 #5a4a39 #493c2e'],
  wh2: ['#f7f7f4 #e2e2dd #c7c8c3', '#c3c6c4 #a9acab #8d908f'],
  dk: ['#4b5055 #3c4145 #2f3337', '#3a3f44 #2c3035 #202327'],
  bl: ['#6fa3e0 #4a80c2 #35649f', '#5583b8 #41699b #315279'],
  rd1: ['#ea6c5e #d14e41 #ae3b31', '#bb574c #a1453a #83362d'],
  sf: ['#7fa8b4 #668f9c #507683', '#4c6d78 #3e5b65 #324b54'],
  tr: ['#8a6b4c #75593d #5f4730', '#54422f #463626 #382b1e'],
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

export interface Layout {
  narrow: boolean;
  W: number;
  H: number;
  I: Iso;
  /** 経路の点。0 が PC、最後がサーバ */
  at: Vec3[];
  /** 名前の位置。経路の点からのずれ [px] と寄せ方 */
  tag: [dx: number, dy: number, anchor: 'start' | 'middle' | 'end'][];
  sea: [y0: number, y1: number];
}

export const WIDE: Layout = {
  narrow: false,
  W: 1120,
  H: 690,
  I: isoAt(566, 292, 32),
  at: [
    [5.6, -11.6, 0],
    [5.6, -8.9, 0],
    [1.8, -8.9, 0],
    [1.8, -5, 0],
    [-1.9, -5, 0],
    [-1.9, 4, 0],
    [-5.7, 4, 0],
    [-5.7, 7.7, 0],
    [-9.4, 7.7, 0],
  ],
  tag: [
    [-6, 62, 'middle'],
    [0, 34, 'middle'],
    /* 線が左右の下へ出るルータは、名前が線に掛からないよう下げる */
    [0, 46, 'middle'],
    [0, 34, 'middle'],
    [0, 34, 'middle'],
    [0, 34, 'middle'],
    [0, 46, 'middle'],
    [0, 34, 'middle'],
    [0, 52, 'middle'],
  ],
  sea: [-3.1, 2.2],
};
export const NARROW: Layout = {
  narrow: true,
  W: 400,
  H: 588,
  I: isoAt(118, 92, 24),
  at: [
    [0, 0, 0],
    [0, 4, 0],
    [4, 4, 0],
    [4, 8, 0],
    [8, 8, 0],
    [8, 16, 0],
    [12, 16, 0],
    [12, 20, 0],
    [16, 20, 0],
  ],
  tag: [
    /* PC の名前は出さない */
    [0, 0, 'middle'],
    [24, -4, 'start'],
    [-20, -4, 'end'],
    [24, -4, 'start'],
    [-24, 14, 'end'],
    [19, 14, 'start'],
    [-26, 6, 'end'],
    [19, 14, 'start'],
    [4, 40, 'middle'],
  ],
  sea: [9.6, 14.2],
};

type Item = [depth: number, svg: string];

const tree = (I: Iso, x: number, y: number, k = 1): Item => {
  const [px, py] = I.pt(x, y, 0.35 * k),
    r = I.s * 0.42 * k;
  return [
    x + y,
    `<ellipse class="shg" cx="${f1(px + r * 0.3)}" cy="${f1(I.pt(x, y)[1])}" rx="${f1(r)}" ry="${f1(r * 0.5)}"/>` +
      I.cyl('tr', x, y, 0.06 * k, 0, 0.4 * k) +
      `<circle class="lf2" cx="${f1(px)}" cy="${f1(py - r * 0.75)}" r="${f1(r)}"/><circle class="lf" cx="${f1(px - r * 0.2)}" cy="${f1(py - r * 0.95)}" r="${f1(r * 0.76)}"/>`,
  ];
};
const palm = (I: Iso, x: number, y: number, k = 1): Item => {
  const [px, py] = I.pt(x, y, 1.5 * k),
    [bx, by] = I.pt(x, y),
    l = I.s * 0.62 * k;
  return [
    x + y,
    `<ellipse class="shg" cx="${f1(bx + 5)}" cy="${f1(by)}" rx="${f1(l * 0.6)}" ry="${f1(l * 0.28)}"/>` +
      `<path d="M${f1(bx)} ${f1(by)}Q${f1(bx + 4)} ${f1((by + py) / 2)} ${f1(px)} ${f1(py)}" fill="none" stroke="var(--tr-x)" stroke-width="${f1(3.4 * k)}"/>` +
      [-150, -112, -68, -30, 8, 172]
        .map(
          (a, i) =>
            `<path class="${i % 2 ? 'lf' : 'lf2'}" transform="translate(${f1(px)} ${f1(py)}) rotate(${a})" d="M0 0Q${f1(l * 0.5)} ${f1(-l * 0.36)} ${f1(l)} ${f1(l * 0.12)}Q${f1(l * 0.5)} ${f1(-l * 0.04)} 0 0Z"/>`,
        )
        .join(''),
  ];
};
/** 窓の並んだ建物 */
function tower(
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
function house(I: Iso, m: string, x: number, y: number, d: number, w: number, h: number, roof = 'sf'): Item {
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
/** 電波を受ける皿の付いた鉄塔 */
const mast = (I: Iso, x: number, y: number, h: number): Item => {
  const p = (dx: number, dy: number, z: number) =>
    I.pt(x + dx, y + dy, z)
      .map(f1)
      .join(' ');
  let d = '';
  const w = 0.28;
  for (const [a, b] of [
    [1, 1],
    [1, -1],
    [-1, 1],
  ])
    d += `M${p(a * w, b * w, 0)}L${p(a * 0.05, b * 0.05, h)}`;
  for (let i = 0; i < 6; i++) {
    const k0 = 1 - i / 6,
      k1 = 1 - (i + 1) / 6,
      z0 = (h * i) / 6,
      z1 = (h * (i + 1)) / 6,
      a = w * k0 + 0.04,
      b = w * k1 + 0.04;
    d += `M${p(a, -a, z0)}L${p(b, b, z1)}M${p(-a, a, z0)}L${p(b, b, z1)}M${p(a, -a, z1)}`;
  }
  const [tx, ty] = I.pt(x, y, h);
  return [
    x + y,
    `<path d="${d}M${f1(tx)} ${f1(ty)}v-12" fill="none" stroke="var(--rd1-x)" stroke-width="1.5" stroke-linecap="round"/><circle class="wh2 ft" cx="${f1(tx - 5)}" cy="${f1(ty + 12)}" r="5.5"/><circle class="wh2 fy" cx="${f1(tx - 6)}" cy="${f1(ty + 12.5)}" r="2"/>`,
  ];
};

/** ルータ。円柱の上に 4 方向の矢印を描く、ネットワーク図の記号の形 */
export function router(I: Iso, [x, y]: Vec3, n: number): string {
  const r = 0.62,
    h = 0.36,
    [cx] = I.pt(x, y, h);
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
    `<g class="pg-rt" data-n="${n}"><ellipse class="pg-ring" cx="${f1(cx)}" cy="${f1(I.pt(x, y)[1])}" rx="${f1(I.s * 1.02)}" ry="${f1(I.s * 0.59)}"/>` +
    I.cyl('bl', x, y, r, 0, h) +
    `<path d="${arrow(0, true)}${arrow(Math.PI, true)}${arrow(Math.PI / 2, false)}${arrow(-Math.PI / 2, false)}" fill="none" stroke="#fff" stroke-width="${f1(I.s * 0.056)}" stroke-linecap="round" stroke-linejoin="round"/></g>`
  );
}

/** 机とノートパソコンのある部屋。壁は奥の 2 面だけ */
function home(I: Iso, [x, y]: Vec3, [rx, ry]: Vec3, narrow: boolean): Item[] {
  const x0 = x - 1.5,
    y0 = y - 1.7,
    x1 = narrow ? x + 1.6 : x + 1.7,
    y1 = narrow ? y + 1.7 : ry + 1.2,
    h = narrow ? 1.7 : 2;
  let planks = '';
  for (let k = x0 + 0.5; k < x1; k += 0.5)
    planks += I.path([
      [k, y0, 0.1],
      [k, y1, 0.1],
    ]);
  const wall =
    I.top('shg', x0 + 0.2, y1, x1 + 0.3, y1 + 0.35) +
    I.box('wh', x0 - 0.12, y0 - 0.12, 0, x1, y1, 0.1) +
    I.top('fo ft', x0, y0, x1, y1, 0.1) +
    `<path d="${planks}" fill="none" stroke="var(--fo-x)" stroke-width="1" opacity=".55"/>` +
    I.box('wa', x0 - 0.12, y0 - 0.12, 0.1, x0, y1, h) +
    I.box('wa', x0 - 0.12, y0 - 0.12, 0.1, x1, y0, h) +
    `<g transform="${I.mX(x0, y + 0.35, 1.72)}"><rect class="wh2 ft" width="1.1" height=".86"/><path class="win2" d="M.06 .06H.52V.8H.06zM.58 .06H1.04V.8H.58z"/></g>`;
  /* 机とノートパソコン。画面は手前（+X）を向く */
  const dx = x - 0.5,
    z = 0.68,
    legs = [
      [0, -0.8],
      [0.85, -0.8],
      [0, 0.72],
      [0.85, 0.72],
    ]
      .map(([a, b]) => I.box('wd', dx + a, y + b, 0.1, dx + a + 0.08, y + b + 0.08, z))
      .join('');
  const pc =
    I.box('wd', dx - 0.05, y - 0.85, z, dx + 0.98, y + 0.85, z + 0.07) +
    I.box('po', dx + 0.22, y - 0.42, z + 0.07, dx + 0.72, y + 0.42, z + 0.11) +
    I.top('dk ft', dx + 0.28, y - 0.35, dx + 0.52, y + 0.35, z + 0.111) +
    I.box('po', dx + 0.17, y - 0.42, z + 0.09, dx + 0.22, y + 0.42, z + 0.68) +
    `<g transform="${I.mX(dx + 0.221, y - 0.38, z + 0.65, 0.01)}"><rect class="scr" width="76" height="52"/><path d="M8 11h20M8 20h44M8 29h36M8 38h44" stroke="#7be08d" stroke-width="4" fill="none"/></g>`;
  const out: Item[] = [
    [x + y - 1.6, wall],
    [x + y, legs + pc],
  ];
  if (!narrow)
    out.push([
      rx + ry - 0.3,
      /* ルータを置く低い台 */
      I.box('wd', rx - 0.75, ry - 0.75, 0.1, rx + 0.75, ry + 0.75, 0.16),
    ]);
  return out;
}

/** サーバの棚。ランプの列と通気口を描く */
function racks(I: Iso, [x, y]: Vec3, narrow: boolean): Item {
  const h = narrow ? 1.5 : 1.9,
    one = (yy: number, main: boolean): string => {
      let s = '';
      for (let i = 0; i < 7; i++)
        s += `<rect class="${main ? 'hs' : 'dk'} ft" x="8" y="${10 + i * 25}" width="64" height="19" rx="2"/><circle class="led pg-led" style="animation-delay:${-((i * 7) % 5) * 0.3}s" cx="17" cy="${19.5 + i * 25}" r="3"/><path d="M28 ${15 + i * 25}v9M34 ${15 + i * 25}v9M40 ${15 + i * 25}v9M46 ${15 + i * 25}v9M52 ${15 + i * 25}v9M58 ${15 + i * 25}v9" stroke="var(--ho)" stroke-width="2.6"/>`;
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

const wave = (I: Iso, x: number, y: number, k = 1): string => {
  const [a, b] = I.pt(x, y);
  return `<path d="M${f1(a)} ${f1(b)}q${5 * k} -4 ${10 * k} 0t${10 * k} 0" fill="none" stroke="var(--wv)" stroke-width="1.8" stroke-linecap="round"/>`;
};
const ship = (I: Iso, x: number, y: number, k: number): string => {
  const p = (dx: number, dy: number, z: number): Pt => I.pt(x + dx * k, y + dy * k, z * k);
  return (
    `<path d="M${p(1.9, -0.3, 0).map(f1).join(' ')}l-16 -2M${p(1.9, 0.5, 0).map(f1).join(' ')}l-14 8" stroke="var(--wv)" stroke-width="1.6" fill="none" stroke-linecap="round"/>` +
    I.pa('dk fy', [p(-1.4, 0.32, 0), p(1.1, 0.32, 0), p(1.35, 0.32, 0.42), p(-1.7, 0.32, 0.42)]) +
    I.pa('dk fx', [p(1.1, 0.32, 0), p(1.1, -0.32, 0), p(1.35, -0.32, 0.42), p(1.35, 0.32, 0.42)]) +
    I.pa('rd1 ft', [
      p(-1.7, 0.32, 0.42),
      p(1.35, 0.32, 0.42),
      p(1.35, -0.32, 0.42),
      p(-1.7, -0.32, 0.42),
      p(-2, 0, 0.42),
    ]) +
    [
      ['bl', -1.2],
      ['wa', -0.62],
      ['rd1', -0.04],
    ]
      .map(([m, o]) =>
        I.box(
          m as string,
          x + (o as number) * k,
          y - 0.26 * k,
          0.42 * k,
          x + ((o as number) + 0.5) * k,
          y + 0.26 * k,
          0.78 * k,
        ),
      )
      .join('') +
    I.box('wh2', x + 0.66 * k, y - 0.24 * k, 0.42 * k, x + 1.02 * k, y + 0.24 * k, 1.12 * k)
  );
};

/** 動かない絵の全部 */
export function sceneSvg(L: Layout): string {
  const { I, at, W, H, narrow, sea } = L,
    far = narrow ? 34 : 44,
    coast = (y: number, sgn: number): string => {
      /* 入り江の凹凸を付けた海岸線 */
      const ps: Pt[] = [];
      for (let x = -far; x <= far; x += 0.5)
        ps.push(I.pt(x, y + sgn * (0.28 * Math.sin(x * 0.9) + 0.18 * Math.sin(x * 2.1 + 1))));
      return ps.map((p, i) => `${i ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`).join('');
    },
    rev = (d: string): string => d.slice(1).split('L').reverse().join('L'),
    band = (y0: number, y1: number): string => `${coast(y0, 1)}L${rev(coast(y1, 1))}Z`;
  const items: Item[] = [];
  const add = (...a: Item[]): void => void items.push(...a);
  const [pc, r1] = at;
  add(...home(I, pc, r1, narrow), racks(I, at[8], narrow));
  let waves = '';
  if (narrow) {
    add(
      house(I, 'wc', -6.4, 0.2, 1.6, 1.8, 0.9, 'rd1'),
      tower(I, 'wb', 8.2, 4.2, 1.1, 1.1, 1.8, { rows: 4, cx: 3, cy: 3 }),
      tower(I, 'gl', -3.6, 7.9, 1.1, 1.1, 1.5, { rows: 4, cx: 3, cy: 3 }),
      tree(I, 3.9, -0.6, 0.8),
      tree(I, 10.4, 6.4, 0.8),
      palm(I, 8, 19.2, 0.8),
      palm(I, 17.5, 16.4, 0.8),
      palm(I, 19.6, 17.6, 0.7),
      palm(I, 7, 21, 0.7),
      tower(I, 'wa', 8.2, 20.6, 1.3, 1.4, 1, { rows: 2, cx: 3, cy: 3 }),
    );
    waves =
      [
        [4, 11.4],
        [2, 12.6],
        [12, 12.2],
        [14.6, 11.2],
        [10.4, 13.2],
        [0, 11],
      ]
        .map(([x, y]) => wave(I, x, y, 0.8))
        .join('') + ship(I, 13.4, 12.1, 0.72);
  } else {
    add(
      house(I, 'wc', 1.5, -14.6, 1.9, 2, 1.05, 'rd1'),
      house(I, 'wb', -1.4, -13.6, 1.8, 1.9, 1.0),
      house(I, 'wa', -4.3, -13.1, 1.8, 2, 1.1, 'rd1'),
      house(I, 'wa', 9.6, -9.6, 1.9, 1.9, 1),
      tree(I, 0.9, -11.7, 0.9),
      tree(I, -1.9, -11.2),
      tree(I, 9, -11.3),
      tree(I, 8.8, -6.9, 0.9),
      tree(I, 6.2, -5.8),
      tree(I, 7.6, -5.2, 1.05),
      tower(I, 'wa', -1.3, -9.7, 1.5, 1.6, 1.7, { rows: 3, cx: 3, cy: 4 }),
      mast(I, -2, -10.6, 2.9),
      tower(I, 'wb', -3.4, -7.4, 1.3, 1.4, 2.6, { rows: 6, cx: 3, cy: 3 }),
      tower(I, 'gl', -5.3, -7.5, 1.3, 1.3, 3.3, { rows: 8, cx: 3, cy: 3 }),
      tower(I, 'wc', -5.4, -5.3, 1.2, 1.3, 2.2, { rows: 5, cx: 3, cy: 3 }),
      tower(I, 'wh', -7.7, -6.2, 1.4, 1.4, 2.8, { rows: 7, cx: 3, cy: 3 }),
      tower(I, 'wb', -7.6, -8.6, 1.3, 1.4, 2, { rows: 5, cx: 3, cy: 3 }),
      tree(I, -3.2, -4.4, 0.8),
      tree(I, 3.8, -4.1, 0.9),
      /* 海の向こう */
      palm(I, 1.4, 4.3, 1.1),
      palm(I, -4.3, 2.9, 0.95),
      palm(I, -8.4, 3.4),
      palm(I, 1.2, 7.4),
      palm(I, -10.8, 4.4, 0.9),
      tower(I, 'wa', -8.6, 4.6, 1.5, 1.7, 1.5, { rows: 3, cx: 3, cy: 4 }),
      tower(I, 'gl', -11.2, 3.6, 1.3, 1.4, 2.5, { rows: 6, cx: 3, cy: 3 }),
      tower(I, 'wh', -13.4, 5.2, 1.4, 1.5, 1.9, { rows: 5, cx: 3, cy: 3 }),
      tower(I, 'wc', -3.3, 6.6, 1.3, 1.4, 1.3, { rows: 3, cx: 3, cy: 3 }),
      house(I, 'wa', 0, 9.1, 1.9, 1.9, 0.95, 'rd1'),
      house(I, 'wb', -3.5, 10.8, 1.8, 1.9, 0.95),
      tree(I, -2, 9.4),
      palm(I, -5.2, 11.8, 0.9),
      palm(I, 2.6, 5.8, 0.9),
      tree(I, 3.6, 8.2),
    );
    waves =
      [
        [-6, -1.4],
        [-8.4, 0.2],
        [-10, -1.9],
        [2.2, -1.8],
        [3.4, 0.4],
        [6, -1.2],
        [0.6, 0.9],
        [-4.4, 0.6],
        [8.6, 0.5],
        [-12.4, 0],
        [10.4, -1.6],
      ]
        .map(([x, y]) => wave(I, x, y))
        .join('') + ship(I, 4.6, -0.5, 0.95);
  }
  items.sort((a, b) => a[0] - b[0]);
  const cable = at.slice(1).map((p) => [p[0], p[1], 0.02] as Vec3),
    first: Vec3[] = [
      [at[0][0], at[0][1], 0.12],
      [at[1][0], at[1][1], 0.12],
    ];
  const under = I.path([
      [at[4][0], sea[0] - 0.1, 0],
      [at[4][0], sea[1] + 0.1, 0],
    ]),
    line = (d: string): string =>
      `<path d="${d}" fill="none" stroke="var(--cb)" stroke-width="${narrow ? 5 : 6.5}" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="var(--cbi)" stroke-width="${narrow ? 2 : 2.6}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const land =
    line(I.path(cable.slice(0, 4))) +
    line(I.path(cable.slice(4))) +
    line(I.path([cable[3], [at[4][0], sea[0] - 0.1, 0.02]])) +
    line(I.path([[at[4][0], sea[1] + 0.1, 0.02], cable[4]]));
  const base = items.filter((i) => i[0] <= pc[0] + pc[1] - 1.55);
  const rest = items.filter((i) => !base.includes(i));
  return (
    `<rect class="gr" width="${W}" height="${H}"/>` +
    `<path class="sd" d="${band(sea[0] - 0.35, sea[1] + 0.35)}"/><path class="sea" d="${band(sea[0], sea[1])}"/><path class="sea2" d="${band(sea[0] + 1.1, sea[1] - 1.1)}"/>` +
    waves +
    `<path d="${under}" fill="none" stroke="var(--cb)" stroke-width="5" opacity=".45"/><path d="${under}" fill="none" stroke="var(--cbi)" stroke-width="2.4" stroke-dasharray="9 7" opacity=".9"/>` +
    base.map((i) => i[1]).join('') +
    land +
    line(I.path(first)) +
    rest.map((i) => i[1]).join('')
  );
}
