/** サイフォンの断面図: 高さの限界（屋外の足場に渡した管と、上下の水槽）。人・木・4 階建ての建物は高さの手がかり */
import { COL, type Ctx, type G, label, line, TAU } from './fig';
import { layer, path, pick, pipe } from './kit';
import { HGT } from './scenes';
import {
  block,
  cast,
  facet,
  type Glass,
  glassBack,
  glassEdge,
  glassWater,
  lathe,
  type P3,
  px,
  quad,
  type Solid,
  solid,
  stage,
} from './solid';

const DEEP = 0.8,
  [l0, l1] = HGT.lower,
  GZ = HGT.ground,
  UPPER: Glass = { x0: 0.03, x1: 1.17, z0: 0.03, z1: 1.2, D: DEEP },
  LOWER: Glass = { x0: l0 + 0.03, x1: l1 - 0.03, z0: -1.4, z1: -0.1, D: DEEP };

/** 足場: 柱 4 本・横木・筋かい・板 */
function tower(s: Solid, top: number, small: boolean): void {
  const { g } = s,
    X = [1.42, 2.58],
    Y = [0.25, 1.35],
    n = Math.max(1, Math.round((top - GZ) / 1.7)),
    step = (top - GZ) / n,
    seg = (a: P3, b: P3, col: string, w: number): void => {
      g.strokeStyle = col;
      g.lineWidth = small ? w * 0.3 : w;
      g.beginPath();
      g.moveTo(...px(s, a));
      g.lineTo(...px(s, b));
      g.stroke();
    },
    FAR = pick('#aab8c0', '#5d6c75'),
    NEAR = pick('#7d909b', '#93a5af');
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = GZ + step * i,
      b = a + step;
    seg([X[0], Y[1], a], [X[1], Y[1], b], FAR, 1.4);
    seg([X[1], Y[0], a], [X[1], Y[1], b], FAR, 1.4);
  }
  for (const x of X) seg([x, Y[1], GZ], [x, Y[1], top], FAR, 2.4);
  for (let i = 1; i <= n; i++) {
    const z = GZ + step * i;
    if (!small) block(s, X[0], X[1], Y[0], Y[1], z - 0.05, z, '#d9b481', '#b98f5c');
    seg([X[0], Y[0], z], [X[1], Y[0], z], NEAR, 2.2);
  }
  for (let i = 0; i < n; i++) {
    const a = GZ + step * i;
    seg([X[i % 2], Y[0], a], [X[1 - (i % 2)], Y[0], a + step], NEAR, 1.8);
  }
  for (const x of X) seg([x, Y[0], GZ], [x, Y[0], top], NEAR, 3.4);
}
/** 背の高さ 1.7 m の人 */
function person(s: Solid, x: number, y: number): void {
  const at = (z: number): number => GZ + z;
  for (const d of [-0.09, 0.09])
    lathe(
      s,
      x + d,
      y,
      [
        [0.07, at(0)],
        [0.075, at(0.4)],
        [0.09, at(0.82)],
      ],
      '#4b5d70',
      10,
    );
  lathe(
    s,
    x,
    y,
    [
      [0.17, at(0.78)],
      [0.17, at(1)],
      [0.2, at(1.3)],
      [0.16, at(1.42)],
      [0.06, at(1.47)],
    ],
    '#e08b4a',
    14,
  );
  lathe(
    s,
    x,
    y,
    Array.from({ length: 9 }, (_, i) => {
      const t = -1.3 + (i / 8) * 2.8;
      return [Math.max(0.002, 0.115 * Math.cos(t)), at(1.585) + 0.125 * Math.sin(t)] as const;
    }),
    '#e8bd98',
    12,
  );
  lathe(
    s,
    x,
    y,
    [
      [0.122, at(1.6)],
      [0.118, at(1.66)],
      [0.07, at(1.715)],
      [0.004, at(1.73)],
    ],
    '#5a463a',
    12,
  );
}
/** 幹と、丸い葉のかたまり */
function tree(s: Solid, x: number, y: number, h: number): void {
  lathe(
    s,
    x,
    y,
    [
      [h * 0.035, GZ],
      [h * 0.025, GZ + h * 0.45],
    ],
    '#8a6240',
    8,
  );
  for (const [dx, dz, r] of [
    [0.13, 0.52, 0.2],
    [-0.12, 0.56, 0.21],
    [0.02, 0.76, 0.23],
  ])
    lathe(
      s,
      x + dx * h,
      y,
      Array.from({ length: 11 }, (_, i) => {
        const t = -1.5 + (i / 10) * 3;
        return [Math.max(0.002, r * h * Math.cos(t)), GZ + dz * h + r * h * Math.sin(t)] as const;
      }),
      '#6fa468',
      14,
    );
}
/** 1 階 2.9 m の 4 階建て */
function building(s: Solid, x0: number, x1: number): void {
  const F = 2.9,
    y0 = 0.6,
    y1 = 3.6,
    top = GZ + F * 4;
  block(s, x0, x1, y0, y1, GZ, top, '#dcdcd6', '#d3d5d0');
  block(s, x0 - 0.12, x1 + 0.12, y0 - 0.12, y1, top, top + 0.22, '#c5c9c6', '#b7bcb9');
  for (let f = 0; f < 4; f++) {
    const z = GZ + F * f;
    block(s, x0, x1, y0 - 0.05, y0, z - 0.04, z + 0.06, '#c5c9c6', '#bcc1be');
    for (let i = 0; i < 3; i++) {
      const a = x0 + 0.35 + i * ((x1 - x0 - 0.3) / 3),
        b = a + (x1 - x0 - 0.3) / 3 - 0.35;
      quad(
        s,
        [
          [a, y0, z + 0.95],
          [b, y0, z + 0.95],
          [b, y0, z + 2.25],
          [a, y0, z + 2.25],
        ],
        '#8fb0bf',
        false,
      );
      quad(
        s,
        [
          [a, y0, z + 1.6],
          [(a + b) / 2, y0, z + 2.25],
          [a, y0, z + 2.25],
        ],
        '#b4ccd6',
        false,
      );
    }
    for (let i = 0; i < 2; i++)
      facet(
        s,
        [
          [x1, y0 + 0.5 + i * 1.3, z + 0.95],
          [x1, y0 + 1.3 + i * 1.3, z + 0.95],
          [x1, y0 + 1.3 + i * 1.3, z + 2.25],
          [x1, y0 + 0.5 + i * 1.3, z + 2.25],
        ],
        '#8fb0bf',
      );
  }
}
/** 切れた水柱の上の面から出る泡。管の中を、間をあけて上る。slope は管が 1 px 上る間に右へ進む量 */
function boil(g: G, x: number, y: number, phase: number, r: number, slope: number): void {
  g.strokeStyle = COL.warn;
  g.fillStyle = COL.screen;
  g.lineWidth = 1.1;
  for (const [i, f] of [0.36, 0.22, 0.29].entries()) {
    const u = (phase * 0.4 + i / 3) % 1,
      d = 1 + u * 25;
    g.globalAlpha = 1 - u ** 4;
    g.beginPath();
    g.arc(x + slope * d, y - d, r * f, 0, TAU);
    g.fill();
    g.stroke();
  }
  g.globalAlpha = 1;
}

export function height(c: Ctx, W: number, H: number): void {
  const { g, V, S, v, small, phase } = c,
    top = S.zC - 0.6;
  layer(g, W, H, `height|${small}|${v.ht}`, 0.4, (q) => {
    const s = solid(q, c, 0.42, 0.3);
    stage(q, W, H);
    block(s, small ? -1.4 : -7.2, small ? 6 : 11.4, -0.7, 4.2, GZ - 0.28, GZ, '#a3bf84', '#a98d62');
    if (!small) {
      /* 狭い幅で端だけがのぞく建物と木は描かない */
      if (V.X(9.4) < W) building(s, 8.1, 10.6);
      /* 狭い幅では左の端に入る所まで人を寄せる */
      const left = (6 - V.X(0)) / (V.X(1) - V.X(0)),
        man = Math.max(-2.8, left);
      if (left < -5) tree(s, -5.3, 2.4, 5.2);
      block(s, -0.35, 4.85, -0.25, 1.75, GZ, GZ + 0.03, '#d2d5d2', '#b4b9b7');
      cast(s, 0, 1.2, 0, DEEP, 1.2, GZ + 0.03);
      cast(s, l0, l1, 0, DEEP, 0.9, GZ + 0.03);
      cast(s, man - 0.15, man + 0.15, 0.4, 0.6, 1.3, GZ);
      person(s, man, 0.5);
    }
    tower(s, top, small);
    /* 上の水槽の台: 角材の枠と板 */
    block(s, 0.02, 1.18, 0, DEEP, GZ, -0.05, '#cf9c64', '#b98550');
    if (!small) {
      for (const [a, b, d, e] of [
        [0.02, 0.14, GZ, -0.05],
        [1.06, 1.18, GZ, -0.05],
        [0.14, 1.06, GZ, GZ + 0.12],
        [0.14, 1.06, -0.17, -0.05],
      ])
        block(s, a, b, -0.03, 0, d, e, '#e0b27c');
      path(
        q,
        V,
        [
          [0.16, GZ + 0.12],
          [1.04, -0.17],
        ],
        false,
      );
      q.strokeStyle = '#dcae78';
      q.lineWidth = 4;
      q.stroke();
    }
    block(s, 0, 1.2, -0.03, DEEP + 0.02, -0.05, 0.03, '#ecc895');
    for (const b of [UPPER, LOWER]) glassBack(s, b, pick('#d6e6ec', '#8ea9b6'));
  });
  const s = solid(g, c, 0.42, 0.3);
  glassWater(s, UPPER, S.h1, phase, small, 0.4);
  glassEdge(s, UPPER, small ? 0.6 : 1.8);
  if (S.dst) glassWater(s, LOWER, S.h2, phase, small, S.q > 1e-9 ? 0.6 : 0.3);
  glassEdge(s, LOWER, small ? 0.6 : 1.8);
  const inner = pipe(g, V, S, phase, small, {
    wall: pick('#8da1ac', '#b2c4cd'),
    wallW: small ? 0.5 : 1.8,
    air: pick('#fdfefe', '#26333c'),
    gloss: !small,
    minW: 7,
  });
  if (small) return;
  /* 水が沸騰して分かれた 2 本の水柱の上 */
  if (S.vapor)
    for (const [z, a, b] of [
      [S.h1 + S.lift, 0, S.ic],
      [S.outRef + S.lift, S.pts.length - 1, S.ic],
    ] as const) {
      const d = Math.sign(b - a);
      for (let i = a; i !== b; i += d) {
        const [p, r] = [S.pts[i], S.pts[i + d]];
        if (p[1] <= z && r[1] > z) {
          const m = (r[0] - p[0]) / (r[1] - p[1]);
          boil(g, V.X(p[0] + m * (z - p[1])), V.Z(z), phase, inner, m);
          break;
        }
      }
    }
  /* 目盛り（上の水面から） */
  const h0 = S.h1,
    rx = -0.5;
  g.lineCap = 'butt';
  g.strokeStyle = COL.sink;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(V.X(rx), V.Z(h0));
  g.lineTo(V.X(rx), V.Z(h0 + 13.5));
  for (let m = 0; m <= 13; m++) {
    g.moveTo(V.X(rx), V.Z(h0 + m));
    g.lineTo(V.X(rx + (m % 5 ? 0.1 : 0.22)), V.Z(h0 + m));
  }
  g.stroke();
  for (const m of [0, 5, 10])
    label(g, `${m} m`, V.X(rx - 0.1), V.Z(h0 + m), { align: 'right', size: 12, color: COL.sink, mono: true });
  const lim = h0 + S.lift;
  line(
    g,
    V,
    [
      [rx, lim],
      [6.4, lim],
    ],
    COL.warn,
    1.4,
    [5, 4],
  );
  label(g, `限界の高さ ${S.lift.toFixed(1)} m`, V.X(6.4), V.Z(lim) + 12, { align: 'right', size: 13, color: COL.warn });
  label(g, '上の水槽', V.X(-0.08), V.Z(0.4), { align: 'right', color: COL.ink2 });
  label(g, '下の水槽', V.X((l0 + l1) / 2 + 0.1), V.Z(GZ - 0.28) + 11, { align: 'center', color: COL.ink2 });
}
