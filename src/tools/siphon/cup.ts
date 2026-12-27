/** サイフォンの断面図: 教訓茶碗（縦半分に切った杯と受け皿・中央の柱・急須） */
import { COL, type Ctx, clipBelow, type G, label, line, type View } from './fig';
import { jet, layer, lin, path, pick, type Stop, smooth, splash } from './kit';
import type { Pt } from './model';
import { CUP } from './scenes';
import {
  block,
  halfDisc,
  halfLathe,
  lathe,
  mix,
  pool3,
  px,
  quad,
  rod,
  shade,
  solid,
  stage,
  type Turn,
  tone,
  WATER,
} from './solid';

const { rim, foot, table: T, col: RC } = CUP;
/** 杯の外側と内側の [半径, 高さ]。内側はモデルの容器と同じ */
const OUT: Pt[] = [
    [0.031, foot],
    [0.0305, foot + 0.0025],
    ...smooth(
      [
        [0.026, foot + 0.005],
        [0.014, foot + 0.011],
        [0.0118, foot + 0.018],
        [0.016, -0.0095],
        [0.03, -0.0055],
        [0.037, 0.004],
        [0.0415, 0.021],
        [0.0455, 0.047],
        [0.049, rim + 0.002],
      ],
      4,
    ),
  ],
  IN: Pt[] = [
    [0, 0],
    [0.031, 0],
    [0.036, 0.02],
    [0.041, 0.05],
    [0.0435, 0.066],
    [0.044, rim + 0.002],
  ];
/** 受け皿 */
const DISH = T + 0.0025,
  DOUT: Pt[] = [
    [0.05, T],
    [0.072, T + 0.0006],
    [0.087, T + 0.0115],
  ],
  DIN: Pt[] = [
    [0, DISH],
    [0.066, DISH],
    [0.081, T + 0.0115],
  ];
/** 左右対称の切り口の輪郭（外側を左の縁から右の縁へ、内側を右から左へ戻る） */
const section = (o: readonly Pt[], i: readonly Pt[]): Pt[] => [
  ...[...o].reverse().map(([r, z]) => [-r, z] as Pt),
  ...o,
  ...[...i].reverse(),
  ...i.map(([r, z]) => [-r, z] as Pt),
];
const A0 = 0.0062,
  T0 = 0.0034,
  BORE = 0.0024;
/** 急須の注ぎ口の先（急須の中心から）と、注ぐときの傾き */
const TIP: Pt = [0.066, 0.028],
  TILT = 0.5;
/** 注ぐ水が落ちる所の x */
export const POUR_X = -0.022;
const turned = ([x, z]: Pt, a: number): Pt => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];

/** 陶器の切り口: 素地の色と、内側に沿った白い釉薬の線 */
function cutFace(g: G, V: View, pts: readonly Pt[], clay: string, w: number): void {
  g.save();
  path(g, V, pts);
  g.fillStyle = clay;
  g.fill();
  g.clip();
  g.strokeStyle = '#fbf8f0';
  g.lineWidth = w;
  g.stroke();
  g.restore();
}

export function cup(c: Ctx, W: number, H: number): void {
  const { g, V, S, v, small, phase, pour } = c,
    cz = v.cc / 100,
    capTop = cz + 0.004,
    annTop = capTop - 0.0016,
    k = V.k,
    GLAZE = '#476c96',
    CREAM = '#f3eee2',
    CLAY = pick('#cfc3af', '#b3a792'),
    key = `cup|${small}`;
  layer(g, W, H, `${key}|dish`, 0.3, (q) => {
    const s = solid(q, c);
    stage(q, W, H);
    block(s, -0.185, 0.128, -0.028, 0.125, T - 0.013, T, '#dcb887', '#b98f5c');
    if (!small)
      for (const y of [0.01, 0.048, 0.086]) {
        q.strokeStyle = 'rgba(134,94,48,.4)';
        q.lineWidth = 1;
        q.beginPath();
        q.moveTo(...px(s, [-0.185, y, T]));
        q.lineTo(...px(s, [0.128, y, T]));
        q.stroke();
      }
    /* 影は机の上の面だけに落とす */
    q.save();
    q.beginPath();
    for (const [x, y] of [
      [-0.185, -0.028],
      [0.128, -0.028],
      [0.128, 0.125],
      [-0.185, 0.125],
    ])
      q.lineTo(...px(s, [x, y, T]));
    q.clip();
    shade(s, 0.022, 0.03, 0.092, T, 0.2);
    q.restore();
    halfLathe(
      s,
      0,
      DOUT,
      DIN,
      () => GLAZE,
      (z) => (z > T + 0.0085 ? '#86a3c0' : CREAM),
      small ? 14 : 40,
    );
  });
  const s = solid(g, c);
  /* 受け皿にたまった水 */
  const pool = Math.min(0.0075, S.out / 0.012);
  if (pool > 0.0002) {
    const zp = DISH + pool,
      r = 0.066 + pool * 1.67;
    quad(s, halfDisc(0, r, zp, 28), WATER.top(), false);
    path(g, V, [
      [-r, zp],
      [-0.066, DISH],
      [0.066, DISH],
      [r, zp],
    ]);
    g.fillStyle = lin(g, 0, V.Z(zp), 0, V.Z(DISH), WATER.face());
    g.fill();
  }
  layer(g, W, H, `${key}|bowl`, 0.22, (q) => {
    const s2 = solid(q, c);
    cutFace(q, V, section(DOUT, DIN), CLAY, small ? 0.8 : 3.4);
    /* 青い線を 2 本めぐらせた内側 */
    const band: Pt[] = [];
    for (const [i, a] of IN.entries()) {
      const b = IN[i + 1];
      if (!b || i < 1) {
        band.push(a);
        continue;
      }
      const m = small ? 2 : 7;
      for (let j = 0; j < m; j++) band.push([a[0] + ((b[0] - a[0]) * j) / m, a[1] + ((b[1] - a[1]) * j) / m]);
    }
    halfLathe(
      s2,
      0,
      OUT,
      band,
      () => GLAZE,
      (z) => (!small && ((z > 0.0605 && z < 0.0635) || (z > 0.0555 && z < 0.057)) ? '#6d90b6' : CREAM),
      small ? 14 : 40,
    );
  });
  /* 杯の水 */
  const h = Math.min(S.h1, rim);
  if (h > 0.0004) {
    const wp = clipBelow(S.src.poly, h),
      r = Math.max(...wp.map((p) => p[0]));
    pool3(s, S.src.poly, h, halfDisc(0, r, h, 28), phase, { amp: S.qin > 0 ? 1.2 : 0.5, small, alpha: 0.9 });
  }
  /* 杯の切り口は水面より手前 */
  layer(g, W, H, `${key}|cut`, 0.22, (q) => cutFace(q, V, section(OUT, IN), CLAY, small ? 0.8 : 5));
  /* 中央の柱（かぶせた筒）と、中の管の切り口 */
  layer(g, W, H, `${key}|col|${v.cc}`, 0.22, (q) => {
    const s2 = solid(q, c),
      R = (x0: number, z0: number, x1: number, z1: number, f: string | CanvasGradient): void => {
        q.fillStyle = f;
        q.fillRect(V.X(x0), V.Z(z1), (x1 - x0) * k, (z1 - z0) * k);
      },
      cave = (r: number): CanvasGradient =>
        lin(q, V.X(-r), 0, V.X(r), 0, [
          [0, '#5d5547'],
          [0.45, '#8f8571'],
          [1, '#6f6655'],
        ]);
    halfLathe(
      s2,
      0,
      [
        [RC, 0],
        [RC, capTop - 0.003],
        [RC * 0.86, capTop - 0.0012],
        [RC * 0.5, capTop],
      ],
      [],
      () => CREAM,
      () => CREAM,
      18,
    );
    q.beginPath();
    q.roundRect(V.X(-RC), V.Z(capTop), 2 * RC * k, capTop * k, [0.003 * k, 0.003 * k, 0, 0]);
    q.fillStyle = CLAY;
    q.fill();
    q.save();
    q.clip();
    q.strokeStyle = '#fbf8f0';
    q.lineWidth = small ? 0.5 : 3;
    q.stroke();
    q.restore();
    /* 柱の中のすき間・下の入口・中の管 */
    R(-A0, 0, A0, annTop, cave(A0));
    for (const sg of [-1, 1]) R(Math.min(sg * A0, sg * RC), 0, Math.max(sg * A0, sg * RC), 0.0032, '#7d7462');
    R(-T0, foot, T0, cz - 0.002, tone(CLAY, 1.35));
    R(-BORE, foot, BORE, cz - 0.002, cave(BORE));
  });
  /* 柱と管の中の水。管が満ちている間、杯の水面より高い所は負圧の色 */
  const full = S.full,
    annH = full ? annTop : Math.min(S.h1, annTop),
    WET = pick('#5fbfd1', '#2a8ba2');
  const fill = (x0: number, z0: number, x1: number, z1: number, deep = false): void => {
    if (z1 <= z0) return;
    const f = (a: number, b: number, col: string): void => {
      if (b <= a) return;
      g.fillStyle = col;
      g.fillRect(V.X(x0), V.Z(b), (x1 - x0) * k, (b - a) * k);
      g.fillStyle = lin(g, V.X(x0), 0, V.X(x1), 0, SHEEN);
      g.fillRect(V.X(x0), V.Z(b), (x1 - x0) * k, (b - a) * k);
    };
    const cut = deep && !small ? Math.max(z0, Math.min(z1, S.h1)) : z1;
    f(z0, cut, WET);
    f(cut, z1, COL.low);
  };
  for (const sg of [-1, 1]) {
    fill(Math.min(sg * T0, sg * A0), 0, Math.max(sg * T0, sg * A0), annH, full);
    fill(Math.min(sg * A0, sg * RC), 0, Math.max(sg * A0, sg * RC), Math.min(0.0032, S.h1));
  }
  if (full) {
    fill(-T0, cz - 0.002, T0, annTop, true);
    fill(-BORE, foot, BORE, cz - 0.002, true);
  } else if (S.phi > 0.01 || S.q > 0) {
    g.save();
    g.beginPath();
    g.rect(V.X(-BORE), V.Z(cz - 0.002), 2 * BORE * k, (cz - 0.002 - foot) * k);
    g.clip();
    const n = 9,
      seg = (cz - 0.002 - foot) / n;
    for (let i = -1; i < n; i++) {
      const z = cz - 0.002 - (i + ((phase * 2) % 1)) * seg;
      fill(-BORE, z - seg * Math.max(0.15, S.phi), BORE, z);
    }
    g.restore();
  }
  /* 流れの光: すき間を上り、中の管を下る */
  if (!small && S.q > 1e-9 && (full || S.phi > 0.3)) {
    g.save();
    g.strokeStyle = 'rgba(250,255,255,.95)';
    g.lineCap = 'round';
    g.lineWidth = 2;
    g.setLineDash([5, 12]);
    g.lineDashOffset = -(phase % 1) * 17;
    path(
      g,
      V,
      [
        [0, cz],
        [0, foot + 0.001],
      ],
      false,
    );
    g.stroke();
    if (full) {
      g.lineWidth = 1.5;
      for (const sg of [-1, 1]) {
        path(
          g,
          V,
          [
            [(sg * (T0 + A0)) / 2, 0.002],
            [(sg * (T0 + A0)) / 2, annTop - 0.001],
          ],
          false,
        );
        g.stroke();
      }
    }
    g.restore();
  }
  /* 急須: 注ぐ間は右へ傾け、注ぎ口の先が杯の中の真上に来る位置に置く */
  const tilt = pour ? TILT : 0,
    tip0 = turned(TIP, TILT),
    pxc = POUR_X - tip0[0],
    pz = 0.11 - tip0[1];
  layer(g, W, H, `${key}|pot|${pour}`, 0.16, (q) => {
    const s2 = solid(q, c),
      tn: Turn = { x: pxc, z: pz, a: tilt },
      RED = '#b4583c',
      at = (p: readonly Pt[]): Pt[] =>
        p.map((o) => {
          const [x, z] = turned(o, tilt);
          return [pxc + x, pz + z];
        }),
      n = small ? 12 : 34;
    const hand = smooth(
      [
        [-0.029, 0.011],
        [-0.043, 0.016],
        [-0.054, 0.006],
        [-0.048, -0.009],
        [-0.03, -0.012],
      ],
      6,
    );
    rod(
      s2,
      at(hand),
      hand.map(() => 0.0032),
      RED,
      small ? 8 : 14,
    );
    const nose = smooth([[0.012, -0.005], [0.038, -0.006], [0.053, 0.008], TIP], 7);
    rod(
      s2,
      at(nose),
      nose.map((_, i) => 0.0125 - 0.0083 * Math.min(1, (i / (nose.length - 1)) * 1.25)),
      RED,
      small ? 8 : 18,
      0,
      '#4a2218',
    );
    const body: Pt[] = Array.from({ length: small ? 11 : 27 }, (_, i, a = small ? 10 : 26) => {
      const t = -1.25 + (i / a) * 2.42;
      return [0.034 * Math.cos(t), 0.026 * Math.sin(t)];
    });
    lathe(s2, 0, 0, body, RED, n, tn);
    /* ふた・つまみ */
    lathe(
      s2,
      0,
      0,
      [
        [0.0165, 0.0225],
        [0.0172, 0.0243],
        [0.0125, 0.0272],
        [0.004, 0.0288],
      ],
      mix(RED, '#ffffff', 0.06),
      n,
      tn,
    );
    lathe(
      s2,
      0,
      0,
      Array.from({ length: 9 }, (_, i) => {
        const t = -1.4 + (i / 8) * 2.9;
        return [Math.max(0.0002, 0.0048 * Math.cos(t)), 0.0332 + 0.0048 * Math.sin(t)] as Pt;
      }),
      RED,
      small ? 8 : 18,
      tn,
    );
  });
  if (pour && S.qin > 0) {
    const w = Math.max(2, Math.min(5.5, Math.sqrt(S.qin / 5e-6) * 3.4)),
      zEnd = Math.max(S.h1, 0.001),
      x = pxc + turned(TIP, tilt)[0];
    jet(g, V, x, pz + turned(TIP, tilt)[1], zEnd, w, phase, 0.004);
    if (!small) splash(g, V.X(x + 0.0052), V.Z(zEnd), w, Math.max(3, zEnd * k * 0.8), phase, 0.55);
  }
  if (small) return;
  const zl = Math.min(0.026, cz * 0.6);
  label(g, '中央の柱', V.X(-0.06), V.Z(zl), { align: 'right', color: COL.ink2, size: 12 });
  const lead: Pt[] = [
    [-0.058, zl],
    [-RC, zl],
  ];
  line(g, V, lead, COL.screen, 3);
  line(g, V, lead, COL.ink2, 1.2);
  label(g, '底の穴', V.X(0), V.Z(T) + 13, { align: 'center', color: COL.ink2, size: 12 });
  label(g, '急須', V.X(pxc), V.Z(pz - 0.042), { align: 'center', color: COL.ink2, size: 12 });
}
const SHEEN: Stop[] = [
  [0, 'rgba(10,50,80,.26)'],
  [0.45, 'rgba(255,255,255,.28)'],
  [1, 'rgba(10,50,80,.2)'],
];
