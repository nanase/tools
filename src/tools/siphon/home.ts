/** サイフォンの断面図: 灯油ポンプと水槽の水換え */

import { COL, type Ctx, type G, label, streamW, TAU } from './fig';
import { add, isDark, jet, layer, lin, path, pick, pipe, rand, reseed, splash } from './kit';
import type { Pt, Siphon } from './model';
import { AQ, KER } from './scenes';
import {
  block,
  cast,
  type Glass,
  glassBack,
  glassEdge,
  glassWater,
  halfDisc,
  halfLathe,
  halfPipe,
  hollow,
  lathe,
  mix,
  type P3,
  pool3,
  prism,
  puddle,
  px,
  quad,
  rectSurf,
  round,
  shade,
  solid,
  stage,
  tone,
  WATER,
} from './solid';

/* ---------- 灯油ポンプ ---------- */
/** あふれた水の広がり（0〜1）。あふれ始めてから 2 分で広がりきる */
const spread = (S: Siphon): number => Math.min(1, (S.t - (S.ev.find((e) => e.k === 'over')?.t ?? 0)) / 120);

export function kerosene(c: Ctx, W: number, H: number): void {
  const { g, V, S, v, small, phase } = c,
    Sz = v.kst / 100,
    [c0, c1, ch] = KER.ct,
    [n0, n1, nh] = KER.ctNeck,
    [k0, k1, kh] = KER.neck,
    T0 = Sz,
    T1 = Sz + KER.h,
    key = `kerosene|${small}|${v.kst}`,
    D = KER.D / 2,
    CD = KER.ctD / 2,
    RED = '#e0503c',
    STEEL = '#b9c6cf';
  layer(g, W, H, `${key}|obj`, 0.3, (q) => {
    const s = solid(q, c);
    if (!isDark() || !small) stage(q, W, H);
    /* 床の板 */
    if (!small) {
      block(s, -0.16, 1.06, -0.09, 0.42, -0.05, 0, '#d9b98d', '#b98f5c');
      for (let i = 1; i < 5; i++) {
        const y = -0.09 + (0.51 * i) / 5;
        q.strokeStyle = 'rgba(134,94,48,.45)';
        q.lineWidth = 1;
        q.beginPath();
        q.moveTo(...px(s, [-0.16, y, 0]));
        q.lineTo(...px(s, [1.06, y, 0]));
        q.stroke();
      }
      cast(s, -0.02, 0.36, 0, 0.17, Sz + 0.1);
      cast(s, c0, c1, 0, CD, ch);
    } else block(s, -0.1, 0.96, -0.05, 0.3, -0.05, 0, '#d9b98d', '#b98f5c');
    /* 台: 板を打ちつけた木箱 */
    const rows = Math.max(1, Math.round(Sz / 0.095)),
      hh = (Sz - 0.022) / rows;
    block(s, -0.005, 0.345, 0.006, 0.17, 0, Sz - 0.02, '#a9794a');
    for (let i = 0; i < rows; i++)
      block(s, -0.008, 0.348, 0, 0.17, hh * i + 0.004, hh * (i + 1) - 0.002, i % 2 ? '#d6a469' : '#dcae76');
    block(s, -0.02, 0.36, -0.006, 0.18, Sz - 0.022, Sz, '#e9c491');
    if (!small) {
      /* 天板に落ちる影は天板の上だけ */
      q.save();
      q.beginPath();
      for (const p of [
        [-0.02, -0.006, Sz],
        [0.36, -0.006, Sz],
        [0.36, 0.18, Sz],
        [-0.02, 0.18, Sz],
      ] as P3[])
        q.lineTo(...px(s, p));
      q.clip();
      cast(s, 0, KER.w, 0, D, 0.12, Sz, 0.2);
      q.restore();
    }
    /* ポリタンク */
    const body = round(0, T0, KER.w, T1, 0.025),
      e = small ? 0.01 : 0.008;
    prism(s, body, 0, D, RED, '#c53a29');
    hollow(s, round(e, T0 + e, KER.w - e, T1 - e, 0.018), D - 0.006, '#f3a596', () => {
      if (small) return;
      /* 奥の壁の X 形の補強 */
      for (const [a, b] of [
        [0.05, 0.29],
        [0.29, 0.05],
      ]) {
        const y = D - 0.01,
          sg = Math.sign(b - a);
        quad(
          s,
          [
            [a, y, T0 + 0.05],
            [a + sg * 0.022, y, T0 + 0.05],
            [b, y, T1 - 0.08],
            [b - sg * 0.022, y, T1 - 0.08],
          ],
          '#f9c0b3',
        );
      }
    });
    /* 取っ手 */
    const hd = round(0.15, T1 - 0.004, 0.32, T1 + 0.07, 0.022),
      hi = round(0.176, T1 + 0.006, 0.294, T1 + 0.046, 0.012);
    prism(s, hd, 0, 0.022, RED, null);
    path(q, V, hd);
    q.save();
    q.beginPath();
    for (const p of [hd, hi]) add(q, V, p);
    q.fillStyle = '#c53a29';
    q.fill('evenodd');
    q.restore();
    q.save();
    path(q, V, hi);
    q.clip();
    q.fillStyle = pick('#e8efef', '#8d98a0');
    q.fill();
    hollow(s, hi, 0.022, '#c94533');
    const back = hi.map(([x, z]) => [x, 0.022, z] as const);
    quad(s, back, small ? '#dfe6e6' : pick('#e9f0f0', '#2a3640'), false);
    q.restore();
    halfPipe(s, (k0 + k1) / 2, (k1 - k0) / 2 - 0.004, 0.006, T1 - 0.004, T1 + kh, '#ee7a68', '#c53a29');

    /* カートリッジタンク */
    const cb = round(c0, 0, c1, ch, 0.02),
      ce = small ? 0.009 : 0.006;
    prism(s, cb, 0, CD, STEEL, '#74838f');
    hollow(s, round(c0 + ce, ce, c1 - ce, ch - ce, 0.015), CD - 0.004, '#d5dee3', () => {
      if (small) return;
      const y = CD - 0.006,
        r = round(c0 + 0.045, 0.04, c1 - 0.045, ch - 0.045, 0.012).map(([x, z]) => [x, y, z] as const);
      quad(s, r, '#e6edf0');
    });
    const ph = round(0.71, ch - 0.004, 0.84, ch + 0.05, 0.015),
      pi = round(0.73, ch + 0.004, 0.82, ch + 0.034, 0.008);
    prism(s, ph, 0, 0.018, '#4d5a64', null);
    q.beginPath();
    for (const p of [ph, pi]) add(q, V, p);
    q.fillStyle = '#3a454e';
    q.fill('evenodd');
    hollow(s, pi, 0.018, '#46525c');
    q.save();
    path(q, V, pi);
    q.clip();
    quad(
      s,
      pi.map(([x, z]) => [x, 0.018, z] as const),
      pick('#e9f0f0', '#2a3640'),
      false,
    );
    q.restore();
    halfPipe(s, (n0 + n1) / 2, (n1 - n0) / 2, 0.005, ch - 0.004, ch + nh, '#c6d1d8', '#74838f');
  });

  const s = solid(g, c),
    tip = S.pts[S.pts.length - 1],
    inner0 = Math.max(small ? 1.45 : 5, S.c.d * V.k),
    fall = S.q > 1e-9 && S.h2 < S.zOut,
    jw = streamW(S, inner0) * 1.1,
    amp = S.q > 1e-9 ? 1 : 0.4,
    e = small ? 0.01 : 0.008,
    ce = small ? 0.009 : 0.006;
  const mouth = round(e, T0 + e, KER.w - e, T1 - e, 0.018);
  g.save();
  path(g, V, mouth);
  g.clip();
  pool3(s, mouth, S.h1, rectSurf(e, KER.w - e, S.h1, D - 0.006), phase, { amp, small });
  g.restore();
  if (S.dst) {
    const m2 = round(c0 + ce, ce, c1 - ce, ch - ce, 0.015),
      h2 = Math.max(S.h2, ce + 0.004);
    g.save();
    path(g, V, m2);
    g.clip();
    pool3(s, m2, h2, rectSurf(c0 + ce, c1 - ce, h2, CD - 0.004), phase, {
      amp,
      small,
      hit: fall ? { x: V.X(tip[0]), w: jw } : undefined,
    });
    g.restore();
    /* 本体が満ちた後は給油口の筒を上る */
    const zn = Math.min(S.h2, ch + nh);
    if (zn > ch - ce) {
      g.fillStyle = WATER.face()[0][1];
      g.fillRect(V.X(n0 + 0.005), V.Z(zn), (n1 - n0 - 0.01) * V.k, (zn - ch + ce) * V.k + 0.5);
      g.fillStyle = COL.ch2;
      g.fillRect(V.X(n0 + 0.005), V.Z(zn) - 0.6, (n1 - n0 - 0.01) * V.k, small ? 0.6 : 1.6);
    }
  }
  if (fall) {
    const z = Math.max(S.h2, 0.008);
    jet(g, V, tip[0], tip[1], z, jw, phase);
    if (!small) splash(g, V.X(tip[0]), V.Z(z), jw, (z - 0.004) * V.k, phase, 0.9);
  }
  if (S.over) {
    const w = 0.05 + 0.15 * spread(S);
    puddle(solid(g, c), [c1, 1.06, -0.09, 0.42], c1 + 0.05 + w * 0.3, 0.04, w * 0.6 + 0.05, 0.08);
    g.strokeStyle = pick('#7fd0de', '#2f93a9');
    g.lineWidth = 3;
    path(
      g,
      V,
      [
        [n1 + 0.004, ch + nh],
        [n1 + 0.012, ch],
        [c1 - 0.016, ch],
        [c1 + 0.002, ch - 0.02],
        [c1 + 0.004, 0.004],
      ],
      false,
    );
    g.stroke();
  }
  /* ポンプの管 */
  pipe(g, V, S, phase, small, {
    wall: pick('#93a6b1', '#a9bcc6'),
    wallW: 2.4,
    air: pick('#eef4f5', '#36454f'),
    gloss: true,
    minW: 7,
  });
  const x = KER.pipeX,
    zb = Sz + 0.44,
    open = S.broken && S.ev[S.ev.length - 1]?.k === 'stop',
    capZ = Sz + 0.512 + (open ? 0.018 : 0);
  layer(g, W, H, `${key}|pump|${open}`, 0.16, (q) => {
    const s2 = solid(q, c),
      prof: Pt[] = [];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30,
        u = t * 2 - 1;
      prof.push([
        0.031 *
          Math.sqrt(Math.max(0.03, 1 - u * u * 0.94)) *
          (small ? 1 : 0.9 + 0.13 * Math.abs(Math.sin(t * Math.PI * 5))),
        zb + u * 0.06,
      ]);
    }
    lathe(
      s2,
      x,
      0,
      [
        [0.013, zb - 0.07],
        [0.013, zb - 0.055],
      ],
      '#e8ecec',
      16,
    );
    lathe(s2, x, 0, prof, '#e8503a', small ? 12 : 26);
    lathe(
      s2,
      x,
      0,
      [
        [0.013, zb + 0.055],
        [0.013, zb + 0.066],
      ],
      '#e8ecec',
      16,
    );
    if (open)
      lathe(
        s2,
        x,
        0,
        [
          [0.004, zb + 0.06],
          [0.004, capZ],
        ],
        '#e8ecec',
        10,
      );
    lathe(
      s2,
      x,
      0,
      [
        [0.0125, capZ],
        [0.0125, capZ + 0.018],
      ],
      '#e8503a',
      16,
    );
    lathe(
      s2,
      tip[0],
      0,
      [
        [0.0095, tip[1] + 0.02],
        [0.0095, tip[1] + 0.064],
      ],
      '#eef2f2',
      14,
    );
  });
  if (small) return;
  label(g, 'ポリタンク', V.X(0.2), V.Z(T1 - 0.034), { align: 'center', color: COL.ink2 });
  label(g, 'カートリッジタンク', V.X(c1 - 0.012), V.Z(ch * 0.62), { align: 'right', color: COL.ink2, size: 12 });
  label(g, open ? '空気弁（開）' : '空気弁', V.X(x - 0.022), V.Z(capZ + 0.012), {
    color: COL.ink2,
    size: 12,
    align: 'right',
  });
  label(g, '台', V.X(0.17), V.Z(Sz / 2), { align: 'center', color: COL.ink2 });
}

/* ---------- 水槽の水換え ---------- */
/** 手前で切った水槽の内側（砂利の面から縁まで） */
const TANK: Glass = { x0: AQ.x0 + AQ.glass, x1: AQ.x1 - AQ.glass, z0: AQ.gravel, z1: AQ.rim, D: AQ.D / 2 };
/** 水草の根もと [x, 奥行き, 高さ, 色] */
const WEED: readonly (readonly [number, number, number, string])[] = [
  [0.06, 0.09, 0.22, '#4f9a5c'],
  [0.075, 0.06, 0.25, '#63ae68'],
  [0.095, 0.1, 0.19, '#3f8a54'],
  [0.11, 0.05, 0.16, '#6fb76d'],
  [0.46, 0.1, 0.24, '#4f9a5c'],
  [0.485, 0.07, 0.2, '#63ae68'],
  [0.51, 0.09, 0.26, '#3f8a54'],
  [0.53, 0.05, 0.15, '#6fb76d'],
];
/** 魚 [泳ぐ範囲の中心, 幅, 底からの高さの割合, 速さ, 色] */
const FISH: readonly (readonly [number, number, number, number, string])[] = [
  [0.2, 0.09, 0.62, 0.21, '#ee7b36'],
  [0.26, 0.15, 0.36, 0.15, '#f0f3f0'],
  [0.45, 0.08, 0.22, 0.26, '#ee7b36'],
];
export function aquarium(c: Ctx, W: number, H: number): void {
  const { g, V, S, small, phase } = c,
    k = V.k,
    [b0, b1, t0, , bh] = AQ.bucket,
    bx = (b0 + b1) / 2,
    r0 = (b1 - b0) / 2,
    r1 = bx - t0,
    D = TANK.D,
    ST = AQ.stand,
    key = `aquarium|${small}`,
    WOOD = '#c98f58',
    GREEN = '#79b08c';
  layer(g, W, H, `${key}|obj`, 0.32, (q) => {
    const s = solid(q, c);
    stage(q, W, H);
    /* 床の板 */
    block(s, -0.16, 1.16, -0.09, 0.42, -0.045, 0, '#dcc6a4', '#b59a72');
    if (!small) {
      q.strokeStyle = 'rgba(134,104,64,.4)';
      q.lineWidth = 1;
      for (let i = 1; i < 5; i++) {
        const y = -0.09 + (0.51 * i) / 5;
        q.beginPath();
        q.moveTo(...px(s, [-0.16, y, 0]));
        q.lineTo(...px(s, [1.16, y, 0]));
        q.stroke();
      }
    }
    cast(s, 0, 0.62, 0, 0.16, 0.34);
    shade(s, bx + 0.07, 0.05, r0 * 1.12, 0);
    /* 水槽台: 台輪・箱・天板・扉 2 枚 */
    block(s, 0.012, 0.608, 0.012, 0.15, 0, 0.04, '#7d5733');
    block(s, 0, 0.62, 0, 0.16, 0.036, ST - 0.022, WOOD, '#a8733f');
    block(s, -0.01, 0.63, -0.012, 0.17, ST - 0.022, ST, '#e0ac74');
    for (const [a, b, h] of [
      [0.014, 0.306, 0.284],
      [0.314, 0.606, 0.336],
    ]) {
      block(s, a, b, -0.012, 0, 0.05, ST - 0.036, WOOD, '#d29a63');
      if (small) continue;
      /* 鏡板のくぼみと木目 */
      const e = 0.034,
        p = round(a + e, 0.05 + e, b - e, ST - 0.036 - e, 0.004);
      path(q, V, p);
      q.save();
      q.clip();
      q.fillStyle = '#c58a52';
      q.fill();
      reseed(Math.round(a * 1000) + 5);
      for (let i = 0; i < 15; i++) {
        const x = a + e + (b - a - 2 * e) * ((i + rand() * 0.8) / 15),
          w = 0.004 * (rand() - 0.5);
        q.strokeStyle = i % 2 ? 'rgba(120,72,30,.15)' : 'rgba(255,226,180,.14)';
        q.lineWidth = 0.8 + rand();
        q.beginPath();
        q.moveTo(V.X(x), V.Z(0.05));
        q.bezierCurveTo(V.X(x + w), V.Z(0.25), V.X(x - w), V.Z(0.45), V.X(x), V.Z(ST));
        q.stroke();
      }
      q.strokeStyle = 'rgba(92,54,22,.5)';
      q.lineWidth = 3;
      path(
        q,
        V,
        [
          [a + e, 0.05 + e],
          [a + e, ST - 0.036 - e],
          [b - e, ST - 0.036 - e],
        ],
        false,
      );
      q.stroke();
      q.restore();
      q.strokeStyle = 'rgba(255,232,196,.7)';
      q.lineWidth = 1.2;
      path(
        q,
        V,
        [
          [a + e, 0.05 + e],
          [b - e, 0.05 + e],
          [b - e, ST - 0.036 - e],
        ],
        false,
      );
      q.stroke();
      /* つまみ */
      lathe(
        s,
        h,
        -0.03,
        [
          [0.002, 0.402],
          [0.0085, 0.406],
          [0.0085, 0.416],
          [0.002, 0.42],
        ],
        '#e4e9ea',
        14,
      );
    }
    /* 水槽: 台の上のふち・奥の板・砂利 */
    block(s, AQ.x0 - 0.004, AQ.x1 + 0.004, 0, D + 0.006, ST, AQ.floor, '#55636d', '#3f4b54');
    glassBack(s, { ...TANK, z0: AQ.floor }, pick('#cfe5ee', '#7f9fb0'));
    const [gx0, gx1] = [TANK.x0, TANK.x1];
    block(s, gx0, gx1, 0, D, AQ.floor, AQ.gravel, '#cbb893', '#b8a47c');
    if (small) return;
    reseed(31);
    const stone = (x: number, y: number, r: number, w: number): void => {
      q.fillStyle = ['#d9c9a6', '#a9946c', '#e6dabd', '#94815f', '#c2ae85'][Math.floor(rand() * 5)];
      q.beginPath();
      q.ellipse(x, y, r, r * w, rand() * 2, 0, TAU);
      q.fill();
    };
    q.save();
    q.beginPath();
    q.rect(V.X(gx0), V.Z(AQ.gravel), (gx1 - gx0) * k, (AQ.gravel - AQ.floor) * k);
    q.clip();
    for (let i = 0; i < 340; i++)
      stone(V.X(gx0 + rand() * (gx1 - gx0)), V.Z(AQ.floor + rand() * (AQ.gravel - AQ.floor)), 1.2 + rand() * 1.7, 0.75);
    q.restore();
    for (let i = 0; i < 260; i++)
      stone(...px(s, [gx0 + 0.006 + rand() * (gx1 - gx0 - 0.012), rand() * D, AQ.gravel]), 1 + rand() * 1.2, 0.5);
    /* 石 */
    for (const [x, y, r, col] of [
      [0.25, 0.1, 0.036, '#8a9298'],
      [0.29, 0.07, 0.024, '#a3aab0'],
      [0.21, 0.07, 0.018, '#767f86'],
    ] as const)
      lathe(
        s,
        x,
        y,
        Array.from({ length: 7 }, (_, i) => {
          const t = (i / 6) * 1.5;
          return [r * Math.cos(t), AQ.gravel - 0.004 + r * 0.9 * Math.sin(t)] as Pt;
        }),
        col,
        9,
      );
  });
  const s = solid(g, c),
    flow = S.q > 1e-9,
    fall = flow && S.h2 < S.zOut,
    out = S.pts[S.pts.length - 1],
    tip = S.pts[0],
    jw = streamW(S, Math.max(small ? 1.45 : 5, S.c.d * k)) * 1.1;
  glassWater(s, TANK, S.h1, phase, small, flow ? 0.9 : 0.4);
  if (!small) {
    /* 水草と魚は水面の下だけ */
    const depth = S.h1 - AQ.gravel;
    g.save();
    g.beginPath();
    g.rect(V.X(TANK.x0), V.Z(S.h1), V.X(TANK.x1) - V.X(TANK.x0) + D * s.dx * k, V.Z(AQ.gravel) - V.Z(S.h1));
    g.clip();
    g.lineCap = 'round';
    for (const [i, [x, y, h0, col]] of WEED.entries()) {
      const h = Math.min(h0, depth * 0.94),
        [ax, ay] = px(s, [x, y, AQ.gravel]);
      g.strokeStyle = col;
      for (const d of [-1, 0, 1]) {
        const sway = Math.sin(phase * 0.35 + i * 1.3 + d) * 4 + d * 7,
          hh = h * k * (1 - Math.abs(d) * 0.22);
        g.lineWidth = 3.2 - Math.abs(d) * 0.6;
        g.beginPath();
        g.moveTo(ax + d * 1.5, ay);
        g.bezierCurveTo(ax + d * 2, ay - hh * 0.4, ax + sway * 1.4, ay - hh * 0.6, ax + sway, ay - hh);
        g.stroke();
      }
    }
    for (const [i, [x, w, u, sp, col]] of FISH.entries()) {
      const t = phase * sp + i * 2.1,
        z = AQ.gravel + 0.02 + Math.max(0, depth - 0.045) * u + Math.sin(t * 1.7) * 0.004,
        L = 0.03 * k * Math.min(1, 0.45 + depth * 3);
      g.save();
      g.translate(V.X(x + Math.sin(t) * w + 0.02), V.Z(z));
      g.scale(Math.cos(t) >= 0 ? 1 : -1, 1);
      fish(g, L, col, Math.sin(phase * 2.6 + i));
      g.restore();
    }
    g.restore();
  }
  glassEdge(s, { ...TANK, z0: AQ.floor }, small ? 0.7 : 2);
  /* 水槽の上のふち（切った手前には無い） */
  if (!small) {
    g.strokeStyle = pick('#4b5963', '#8a9aa5');
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.beginPath();
    for (const p of [
      [TANK.x0, 0, AQ.rim],
      [TANK.x0, D, AQ.rim],
      [TANK.x1, D, AQ.rim],
      [TANK.x1, 0, AQ.rim],
    ] as P3[])
      g.lineTo(...px(s, p));
    g.stroke();
  }
  if (S.over) puddle(s, [-0.16, 1.16, -0.09, 0.42], bx + 0.05, 0.05, 0.12 + 0.14 * spread(S), 0.09);
  /* バケツ */
  layer(g, W, H, `${key}|bucket`, 0.26, (q) => {
    const s2 = solid(q, c),
      w = small ? 0.012 : 0.007;
    /* 後ろへ倒した取っ手 */
    q.lineCap = 'round';
    for (const [a, b, col, lw] of [
      [0, 24, '#8c9aa3', small ? 0.8 : 3],
      [9, 15, '#d3c7a8', small ? 1.4 : 8],
    ] as const) {
      q.strokeStyle = col;
      q.lineWidth = lw;
      q.beginPath();
      for (let i = a; i <= b; i++) {
        const t = (i / 24) * Math.PI;
        q.lineTo(...px(s2, [bx + Math.cos(t) * r1, 0.09 * Math.sin(t), bh - 0.016 + 0.13 * Math.sin(t)]));
      }
      q.stroke();
    }
    halfLathe(
      s2,
      bx,
      [
        [r0 + w * 0.5, 0],
        [r1 + w * 0.7, bh - 0.02],
        [r1 + w * 1.7, bh - 0.018],
        [r1 + w * 1.7, bh],
      ],
      [
        [0, 0.006],
        [r0, 0.006],
        [r1, bh],
      ],
      () => GREEN,
      () => mix(GREEN, '#ffffff', 0.35),
      small ? 14 : 40,
    );
  });
  if (S.dst && S.h2 > 0.0065) {
    const u = (Math.min(S.h2, bh) - 0.006) / (bh - 0.006),
      h2 = Math.min(S.h2, bh);
    pool3(s, S.dst.poly, h2, halfDisc(bx, r0 + (r1 - r0) * u, h2, 28), phase, {
      amp: flow ? 1 : 0.4,
      small,
      hit: fall ? { x: V.X(out[0]), w: jw } : undefined,
    });
  }
  /* バケツの切り口は水面より手前 */
  layer(g, W, H, `${key}|rim`, 0.26, (q) => {
    const w = small ? 0.012 : 0.007;
    for (const sg of [-1, 1]) {
      path(q, V, [
        [bx + sg * r0, 0.006],
        [bx + sg * r1, bh],
        [bx + sg * (r1 + w * 1.7), bh],
        [bx + sg * (r1 + w * 1.7), bh - 0.018],
        [bx + sg * (r1 + w * 0.7), bh - 0.02],
        [bx + sg * (r0 + w), 0],
        [bx, 0],
        [bx, 0.006],
      ]);
      q.fillStyle = '#4f8463';
      q.fill();
    }
  });
  if (fall) {
    const z = Math.max(S.h2, 0.008);
    jet(g, V, out[0], out[1], z, jw, phase);
    if (!small) splash(g, V.X(out[0]), V.Z(z), jw, (z - 0.004) * k, phase, 0.9);
  }
  /* 吸い口の筒（透明） */
  if (!small) {
    const [xa, xb] = [V.X(AQ.cx - 0.017), V.X(AQ.cx + 0.017)],
      [ya, yb] = [V.Z(1.1), V.Z(tip[1])],
      ry = 3.2;
    g.save();
    g.beginPath();
    g.moveTo(xa, ya);
    g.lineTo(xa, yb);
    g.ellipse((xa + xb) / 2, yb, (xb - xa) / 2, ry, 0, Math.PI, 0, true);
    g.lineTo(xb, ya);
    g.ellipse((xa + xb) / 2, ya, (xb - xa) / 2, ry, 0, 0, Math.PI, true);
    g.fillStyle = lin(g, xa, 0, xb, 0, [
      [0, 'rgba(120,150,165,.5)'],
      [0.25, 'rgba(255,255,255,.55)'],
      [0.6, 'rgba(255,255,255,.12)'],
      [1, 'rgba(120,150,165,.5)'],
    ]);
    g.fill();
    g.strokeStyle = pick('rgba(96,122,136,.8)', 'rgba(190,210,220,.7)');
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  }
  pipe(g, V, S, phase, small, {
    wall: pick('#93a6b1', '#a9bcc6'),
    wallW: 2.2,
    air: pick('#eef4f5', '#36454f'),
    gloss: true,
    minW: 7,
  });
  if (small) return;
  lathe(
    s,
    AQ.cx,
    0,
    [
      [0.017, 1.094],
      [0.017, 1.106],
      [0.0125, 1.114],
    ],
    pick('#5f7682', '#7b909b'),
    16,
  );
  label(g, '水槽', V.X(0.05), V.Z(AQ.rim + D * s.dz) - 13, { color: COL.ink2 });
  label(g, 'バケツ', V.X(bx), V.Z(0) + 12, { align: 'center', color: COL.ink2, size: 12 });
  label(g, '吸い口', V.X(AQ.cx + 0.03), V.Z(tip[1] + 0.012), { color: COL.ink2, size: 12 });
  label(g, '水槽台', V.X(0.31), V.Z(ST * 0.3), { align: 'center', color: COL.ink2 });
}
/** 右を向いた魚。L は体の長さの半分 [px]、w は尾の振れ */
function fish(g: G, L: number, col: string, w: number): void {
  g.fillStyle = tone(col, 0.84);
  g.beginPath();
  g.moveTo(-L * 0.7, 0);
  g.quadraticCurveTo(-L * 1.2, -L * 0.1, -L * 1.5, -L * (0.42 - w * 0.1));
  g.quadraticCurveTo(-L * 1.25, w * L * 0.12, -L * 1.5, L * (0.42 + w * 0.1));
  g.quadraticCurveTo(-L * 1.2, L * 0.1, -L * 0.7, 0);
  g.moveTo(-L * 0.3, -L * 0.3);
  g.quadraticCurveTo(-L * 0.1, -L * 0.66, L * 0.3, -L * 0.28);
  g.fill();
  g.fillStyle = lin(g, 0, -L * 0.4, 0, L * 0.4, [
    [0, tone(col, 0.95)],
    [0.55, tone(col, 1.12)],
    [1, tone(col, 1.5)],
  ]);
  g.beginPath();
  g.moveTo(L, 0);
  g.quadraticCurveTo(L * 0.35, -L * 0.5, -L * 0.85, 0);
  g.quadraticCurveTo(L * 0.35, L * 0.5, L, 0);
  g.fill();
  g.fillStyle = '#1c2830';
  g.beginPath();
  g.arc(L * 0.62, -L * 0.07, Math.max(0.8, L * 0.09), 0, TAU);
  g.fill();
}
