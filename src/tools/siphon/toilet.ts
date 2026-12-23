/** サイフォンの断面図: サイフォン式トイレ（便器・排水路・タンクの中の部品・床の排水管） */

import { COL, type Ctx, clipBelow, label, sAtZ, TAU, tubeSeg } from './fig';
import { drain, jet, layer, lin, path, pick, pipe, rand, reseed, smooth, splash } from './kit';
import type { Pt } from './model';
import { TOI } from './scenes';
import {
  block,
  cast,
  facet,
  halfPipe,
  hollow,
  lathe,
  lit,
  mix,
  type P3,
  pool3,
  prism,
  px,
  quad,
  rectSurf,
  round,
  solid,
  stage,
  tone,
} from './solid';

/* ---------- トイレ ---------- */
const BOWL = smooth(TOI.bowl, 6);
const NECK: Pt[] = [
  [-0.012, 0.183],
  [0.018, 0.153],
  [0.039, 0.119],
  [0.058, 0.108],
  [0.092, 0.135],
  [0.0755, 0.16],
  [0.0705, 0.205],
];
const BODY: Pt[] = [
  ...smooth(
    [
      [-0.338, 0.4],
      [-0.336, 0.36],
      [-0.318, 0.31],
      [-0.275, 0.243],
      [-0.21, 0.175],
      [-0.15, 0.118],
      [-0.122, 0.07],
      [-0.118, 0.025],
      [-0.126, 0.0],
    ],
    8,
  ),
  [0.36, 0],
  [0.36, 0.4],
];
/** 便鉢の高さ z での左右の端 */
function bowlAt(z: number): [number, number] {
  let l = 0,
    r = 0;
  for (let i = 0; i + 1 < BOWL.length; i++) {
    const [a, b] = [BOWL[i], BOWL[i + 1]];
    if (a[1] >= z && b[1] < z) l = a[0] + ((b[0] - a[0]) * (a[1] - z)) / (a[1] - b[1]);
    if (a[1] < z && b[1] >= z) r = a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
  }
  return [l, r];
}
/** 高さ z の便鉢のふち（半分のだ円）。左の端から右の端へ */
function ring(z: number, n: number, grow = 0): P3[] {
  const [l, r] = z >= 0.4 ? [-0.3, 0.11] : bowlAt(z),
    a = (r - l) / 2 + grow,
    b = 0.15 * ((r - l) / 0.41) ** 0.8 + grow;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = Math.PI - (i / n) * Math.PI;
    return [(l + r) / 2 + Math.cos(t) * a, Math.sin(t) * b, z] as const;
  });
}
export function toilet(c: Ctx, W: number, H: number): void {
  const { g, V, S, v, small, phase } = c,
    [tx0, tx1, tz0, tz1] = TOI.tank,
    k = V.k,
    key = `toilet|${small}`,
    inner = Math.max(small ? 1.45 : 5, S.c.d * k),
    sF = sAtZ(S, 0.004, S.L, S.s[S.ic]),
    WHITE = '#f3f6f6',
    TD = 0.15,
    CUT = '#cfd6d4';
  layer(g, W, H, `${key}|room`, 0.72, (q) => {
    const s = solid(q, c, 0.42, 0.26);
    stage(q, W, H);
    const X0 = -0.52,
      YB = 0.42,
      zBot = -0.15;
    /* 奥の壁のタイル */
    const wz = 0.72;
    quad(
      s,
      [
        [X0, YB, 0],
        [0.56, YB, 0],
        [0.56, YB, wz],
        [X0, YB, wz],
      ],
      '#c3d7d8',
    );
    const T = 0.12;
    reseed(3);
    for (let x = 0.56 - T; x > X0 - T; x -= T)
      for (let z = 0; z < wz - 0.01; z += T) {
        const a = Math.max(x, X0) + 0.003,
          col = mix('#dbe9e9', '#cde0e2', rand());
        quad(
          s,
          [
            [a, YB, z + 0.003],
            [x + T - 0.003, YB, z + 0.003],
            [x + T - 0.003, YB, z + T - 0.003],
            [a, YB, z + T - 0.003],
          ],
          col,
          false,
        );
      }
    block(s, X0, 0.56, YB, YB + 0.03, wz, wz + 0.012, '#eef2f0');
    /* 床: タイル・モルタル・コンクリート */
    block(s, X0, 0.66, 0, YB, zBot, -0.036, '#9aa3a6', '#a9b1b2');
    block(s, X0, 0.66, 0, YB, -0.036, -0.014, '#c8bfae', '#d3cab8');
    block(s, X0, 0.66, 0, YB, -0.014, 0, '#a9c0c4', '#7f9ba1');
    if (!small) {
      q.strokeStyle = 'rgba(82,112,120,.4)';
      q.lineWidth = 1;
      q.beginPath();
      for (let x = X0 + T; x < 0.56; x += T) {
        q.moveTo(...px(s, [x, 0, 0]));
        q.lineTo(...px(s, [x, YB, 0]));
      }
      for (let y = T; y < YB; y += T) {
        q.moveTo(...px(s, [X0, y, 0]));
        q.lineTo(...px(s, [0.56, y, 0]));
      }
      q.stroke();
      reseed(9);
      for (let i = 0; i < 70; i++) {
        q.fillStyle = ['#8d9699', '#c2c8c8', '#7e888c'][i % 3];
        q.beginPath();
        q.ellipse(
          V.X(X0 + 0.02 + rand() * 1.14),
          V.Z(-0.05 - rand() * 0.09),
          2 + rand() * 3.4,
          1.4 + rand() * 2,
          rand() * 3,
          0,
          TAU,
        );
        q.fill();
      }
      cast(s, -0.2, 0.36, 0, 0.17, 0.3, 0, 0.15);
    }
    /* 右の壁 */
    block(s, 0.56, 0.66, 0, YB, 0, 0.84, '#c9c4b8', '#d9d4c8');
    quad(
      s,
      [
        [0.56, 0, 0],
        [0.572, 0, 0],
        [0.572, 0, 0.84],
        [0.56, 0, 0.84],
      ],
      '#9db6ba',
      false,
    );
    /* 排水管 */
    q.save();
    q.beginPath();
    q.rect(0, V.Z(0), W, V.Z(zBot) - V.Z(0));
    q.clip();
    halfPipe(s, 0.297, 0.029, 0.007, zBot - 0.1, 0, '#8b98a0', '#5e6b74');
    q.restore();
  });
  layer(g, W, H, `${key}|obj`, 0.16, (q) => {
    const s = solid(q, c, 0.42, 0.26);
    /* ふた → 便器の順（奥の物から） */
    const lid = (y: number): number => 0.165 * Math.sqrt(Math.max(0, 1 - y * y));
    const n = 14;
    for (let i = n - 1; i >= 0; i--) {
      const za = 0.43 + (0.38 * i) / n,
        zb2 = 0.43 + (0.38 * (i + 1)) / n;
      facet(
        s,
        [
          [0.142, 0, za],
          [0.142, lid(i / n), za],
          [0.142, lid((i + 1) / n), zb2],
          [0.142, 0, zb2],
        ],
        WHITE,
      );
      const ya = lid(i / n),
        yb = lid((i + 1) / n);
      if ((zb2 - za) * -1 + (ya - yb) * s.dz > 0)
        quad(
          s,
          [
            [0.118, ya, za],
            [0.142, ya, za],
            [0.142, yb, zb2],
            [0.118, yb, zb2],
          ],
          tone(WHITE, 1.1),
        );
    }
    quad(
      s,
      [
        [0.118, 0, 0.43],
        [0.142, 0, 0.43],
        [0.142, 0, 0.81],
        [0.118, 0, 0.81],
      ],
      '#dfe5e4',
      false,
    );
    /* 便器の外: 右の面と上の面 */
    const deck = 0.17;
    facet(
      s,
      [
        [0.36, 0, 0],
        [0.36, deck, 0],
        [0.36, deck, 0.4],
        [0.36, 0, 0.4],
      ],
      WHITE,
    );
    const plan = ring(0.4, 24, 0.036);
    quad(s, [...plan.slice(0, 13), [0.36, plan[12][1], 0.4], [0.36, 0, 0.4]], tone(WHITE, lit(0, 0, 1)));
    /* 手前の切り口: 釉をかけた白いふちと素地 */
    path(q, V, BODY);
    q.fillStyle = '#fbfdfd';
    q.fill();
    q.save();
    q.clip();
    path(q, V, BODY);
    q.fillStyle = CUT;
    q.fill();
    q.strokeStyle = '#fbfdfd';
    q.lineWidth = small ? 1.4 : 9;
    q.stroke();
    q.restore();
    for (const [a, b] of [
      [-0.33, -0.302],
      [0.116, 0.2],
    ]) {
      const h = round(a, 0.368, b, 0.392, 0.008);
      path(q, V, h);
      q.strokeStyle = '#fbfdfd';
      q.lineWidth = small ? 0.8 : 4;
      q.stroke();
      hollow(s, h, 0.12, '#9fb0b7');
    }
    /* 排水路の溝と便鉢の口 */
    q.lineCap = 'butt';
    q.strokeStyle = '#fbfdfd';
    q.fillStyle = '#fbfdfd';
    q.lineWidth = inner + (small ? 1.2 : 9);
    tubeSeg(q, V, S, 0.02, sF);
    q.save();
    q.beginPath();
    q.rect(-9, V.Z(0.4), W + 18, 0.4 * k - 1);
    q.clip();
    q.lineWidth = small ? 1.2 : 9;
    path(q, V, NECK);
    q.stroke();
    path(q, V, BOWL);
    q.stroke();
    q.restore();
    /* 便鉢の奥の面: 高さごとの半分のだ円をつなぐ */
    const N = small ? 10 : 26,
      M = small ? 8 : 22;
    for (let j = M - 1; j >= 0; j--) {
      const a = ring(0.152 + (0.248 * j) / M, N),
        b = ring(0.152 + (0.248 * (j + 1)) / M, N);
      for (let i = N - 1; i >= 0; i--) facet(s, [a[i], a[i + 1], b[i + 1], b[i]], '#edf3f3');
    }
    const cav = lin(q, V.X(0), V.Z(0.2), V.X(0.12), V.Z(0.1), [
      [0, '#d3dee0'],
      [1, '#a3b4bb'],
    ]);
    path(q, V, NECK);
    q.fillStyle = cav;
    q.fill();
    q.strokeStyle = cav;
    q.lineWidth = inner;
    tubeSeg(q, V, S, 0.02, sF);
    if (!small) {
      for (const [f, a] of [
        [0.8, 0.12],
        [0.55, 0.14],
        [0.3, 0.16],
      ]) {
        q.strokeStyle = `rgba(255,255,255,${a})`;
        q.lineWidth = inner * f;
        tubeSeg(q, V, S, 0.05, sF);
      }
    }
    /* 便座: 半分の輪 */
    const zs0 = 0.403,
      zs1 = 0.424,
      ro = ring(0.4, 24, 0.045),
      ri = ring(0.4, 24, -0.004),
      at = (p: P3, z: number): P3 => [p[0], p[1], z];
    for (let i = 0; i < 24; i++) {
      facet(s, [at(ri[i], zs0), at(ri[i + 1], zs0), at(ri[i + 1], zs1), at(ri[i], zs1)], '#e3eaea');
      quad(s, [at(ro[i], zs1), at(ro[i + 1], zs1), at(ri[i + 1], zs1), at(ri[i], zs1)], tone(WHITE, lit(0, 0, 1)));
    }
    for (const [a, b] of [
      [-0.345, -0.296],
      [0.106, 0.15],
    ]) {
      path(q, V, round(a, zs0, b, zs1, 0.008));
      q.fillStyle = '#c3cdcd';
      q.fill();
    }

    /* タンク */
    const tk = round(tx0, tz0, tx1, tz1, 0.014);
    /* 洗浄管 */
    halfPipe(s, 0.2775, 0.017, 0.006, 0.4, tz0 + 0.004, '#8b98a0', '#5e6b74');
    prism(s, tk, 0, TD, WHITE, CUT);
    q.save();
    path(q, V, tk);
    q.clip();
    path(q, V, tk);
    q.strokeStyle = '#fbfdfd';
    q.lineWidth = small ? 1 : 5;
    q.stroke();
    q.restore();
    hollow(s, round(tx0 + 0.012, tz0 + 0.012, tx1 - 0.012, tz1 + 0.01, 0.008), TD - 0.012, '#dfe8ea');
    block(s, tx0 - 0.01, tx1 + 0.01, 0, TD + 0.008, tz1, tz1 + 0.025, WHITE, '#d5dcdb');
  });

  const s = solid(g, c, 0.42, 0.26),
    flushing = S.flushT >= 0 && S.t - S.flushT < (S.c.flushDur ?? 0);
  /* 便器の水 */
  if (S.h1 > 0.16)
    pool3(s, BOWL, S.h1, ring(Math.min(S.h1, 0.39), 20), phase, {
      amp: S.q > 1e-6 || S.qin > 1e-4 ? 1.8 : 0.5,
      small,
      alpha: 0.96,
      end: pick('#5fbfd1', '#2a8ba2'),
    });
  if (S.qin > 0 && !small) {
    /* 縁から便鉢の奥の面を伝って落ちる水 */
    const p = Math.min(1, S.qin / 1.2e-3);
    g.save();
    g.lineCap = 'round';
    const hi = ring(0.385, 12),
      lo = ring(Math.min(0.36, Math.max(S.h1, 0.17)), 12),
      mi = ring((0.385 + Math.min(0.36, Math.max(S.h1, 0.17))) / 2, 12);
    for (let i = 0; i <= 12; i++) {
      const [a, b, d] = [px(s, hi[i]), px(s, mi[i]), px(s, lo[i])];
      for (const [w, col, al, sp] of [
        [3 + 7 * p, pick('#8fdbe6', '#4fb5c9'), 0.34, 0],
        [1.2, '#ffffff', 0.8, 30],
      ] as const) {
        g.globalAlpha = al * (0.35 + 0.65 * p);
        g.strokeStyle = col;
        g.lineWidth = w;
        g.setLineDash(sp ? [8, 11] : []);
        g.lineDashOffset = -phase * sp - i * 5;
        g.beginPath();
        g.moveTo(...a);
        g.quadraticCurveTo(2 * b[0] - (a[0] + d[0]) / 2, 2 * b[1] - (a[1] + d[1]) / 2, ...d);
        g.stroke();
      }
    }
    g.restore();
    if (p > 0.4) splash(g, V.X(-0.05), V.Z(S.h1) - 4, 10, 14, phase, 0.8);
  }
  g.save();
  g.beginPath();
  g.rect(0, 0, W, V.Z(-0.15));
  g.clip();
  drain(g, V, S, -0.5, phase, small);
  pipe(g, V, S, phase, small, { wall: '', wallW: 0, air: 'rgba(0,0,0,0)', gloss: false });
  const nk = clipBelow(NECK, S.h1);
  if (nk.length > 2) {
    path(g, V, nk);
    g.fillStyle = pick('#5fbfd1', '#2a8ba2');
    g.fill();
  }
  if (!small && S.h1 > 0.16) {
    const rgb = pick('95,191,209', '42,139,162');
    g.lineCap = 'butt';
    g.lineWidth = inner;
    g.strokeStyle = lin(g, V.X(0.05), V.Z(0.14), V.X(0.145), V.Z(0.1), [
      [0, `rgba(${rgb},1)`],
      [1, `rgba(${rgb},0)`],
    ]);
    tubeSeg(g, V, S, 0.012, 0.12);
  }
  g.restore();

  /* タンクの中 */
  let f = 1;
  if (S.flushT >= 0) {
    const u = S.t - S.flushT,
      d = S.c.flushDur ?? 1;
    f = u < d ? 1 - u / d : Math.min(1, (u - d) / (S.c.refillDur ?? 20));
  }
  const empty = tz0 + 0.035,
    lv = empty + (0.74 - empty) * f,
    M: string = pick('#c9d2d7', '#8b979f'),
    BR: string = pick('#d9ac52', '#a67f35'),
    mouth = round(tx0 + 0.012, tz0 + 0.012, tx1 - 0.012, tz1 + 0.01, 0.008);
  g.save();
  path(g, V, mouth);
  g.clip();
  const parts = (): void => {
    lathe(
      s,
      0.272,
      0,
      [
        [0.009, tz0 + 0.012],
        [0.009, 0.762],
      ],
      M,
      12,
    );
    lathe(
      s,
      0.46,
      0,
      [
        [0.006, 0.5],
        [0.006, tz1],
      ],
      BR,
      10,
    );
    block(s, 0.444, 0.476, -0.01, 0.012, 0.688, 0.714, BR);
  };
  g.save();
  pool3(s, mouth, lv, rectSurf(tx0 + 0.012, tx1 - 0.012, lv, TD - 0.012), phase, {
    amp: f < 1 ? 1.2 : 0.4,
    small,
    alpha: 0.8,
  });
  g.restore();
  parts();
  block(s, 0.25, 0.348, 0, 0.03, tz0 + 0.012, tz0 + 0.019, M);
  /* ゴムの弁（洗浄の間は開く） */
  g.save();
  g.translate(V.X(0.288), V.Z(tz0 + 0.024));
  g.rotate(flushing ? -0.72 : 0);
  g.fillStyle = pick('#c2602f', '#96481f');
  g.beginPath();
  g.roundRect(0, -0.004 * k, 0.062 * k, 0.008 * k, 0.003 * k);
  g.fill();
  g.fillStyle = pick('#ee8a4e', '#c4693a');
  g.beginPath();
  g.ellipse(0.034 * k, -0.004 * k, 0.019 * k, 0.013 * k, 0, Math.PI, TAU);
  g.fill();
  g.restore();
  if (!small) {
    const e: Pt = flushing ? [0.314, tz0 + 0.062] : [0.322, tz0 + 0.036];
    g.strokeStyle = pick('#7b8991', '#5f6c74');
    g.lineWidth = 1.5;
    g.setLineDash([2.4, 1.6]);
    path(g, V, [[0.3, 0.772], [flushing ? 0.306 : 0.314, 0.62], e], false);
    g.stroke();
    g.setLineDash([]);
  }
  /* 浮き玉: 長さの決まった腕の先。水面に浮き、水が抜けると止め（腕の角度 50°）で空中に止まる */
  const piv: Pt = [0.46, 0.7],
    arm = 0.075,
    dz = Math.min(arm * Math.sin(0.87), Math.max(-arm * 0.3, piv[1] - (lv + 0.012))),
    fl: Pt = [piv[0] - Math.sqrt(arm * arm - dz * dz), piv[1] - dz],
    ball: Pt[] = Array.from({ length: 13 }, (_, i) => {
      const t = -Math.PI / 2 + (i / 12) * Math.PI;
      return [Math.max(0.0004, Math.cos(t) * 0.022), fl[1] + Math.sin(t) * 0.022];
    });
  g.strokeStyle = BR;
  g.lineWidth = small ? 0.8 : 3;
  path(g, V, [piv, fl], false);
  g.stroke();
  lathe(s, fl[0], 0, ball, pick('#ee8a3c', '#c26d2c'), small ? 8 : 18);
  if (!small && f < 1 && !flushing) jet(g, V, 0.46, 0.5, lv, 3.2, phase);
  g.restore();
  /* レバー */
  lathe(
    s,
    tx0 - 0.002,
    -0.004,
    [
      [0.002, 0.747],
      [0.011, 0.752],
      [0.011, 0.768],
      [0.002, 0.773],
    ],
    M,
    small ? 6 : 14,
  );
  g.save();
  g.translate(V.X(tx0 + 0.004), V.Z(0.76));
  g.rotate(flushing ? 0.5 : 0);
  const lh = small ? 1 : 7;
  g.fillStyle = tone(M, 1.4);
  g.fillRect(-0.062 * k, -lh / 2, 0.066 * k, lh / 2);
  g.fillStyle = tone(M, 0.78);
  g.fillRect(-0.062 * k, 0, 0.066 * k, lh / 2);
  g.restore();
  if (small) return;
  label(g, 'タンク', V.X((tx0 + tx1) / 2 + 0.03), V.Z(tz1 - 0.035), { align: 'center', color: COL.ink2 });
  label(g, '排水路', V.X(0.19), V.Z(0.06), { align: 'center', color: COL.ink2, size: 12 });
  label(g, '排水管', V.X(0.342), V.Z(-0.118), { color: COL.ink2, size: 12 });
  label(g, `${v.tv.toFixed(1)} L`, V.X((tx0 + tx1) / 2 + 0.055), V.Z(tz0 + 0.12), {
    align: 'center',
    color: COL.ink2,
    size: 12,
    mono: true,
  });
}
