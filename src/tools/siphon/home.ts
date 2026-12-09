/** サイフォンの断面図: 身近な物の例（灯油ポンプ・水槽の水換え・教訓茶碗・トイレ） */

import {
  COL,
  type Ctx,
  floor,
  label,
  line,
  paint,
  poly,
  rnd,
  rr,
  stream,
  streamW,
  TAU,
  tube,
  vesselWater,
} from './fig';
import type { Pt } from './model';
import { AQ, CUP, KER, TOI } from './scenes';

/** 灯油ポンプ: 台・ポリタンク・ポンプ・カートリッジタンク */
export function kerosene({ g, V, S, v, small, phase }: Ctx): void {
  const Sz = v.kst / 100,
    [c0, c1, ch] = KER.ct,
    [n0, n1, nh] = KER.ctNeck;
  floor(g, V, -0.06, 0.92, 0);
  /* 台 */
  rr(g, V, -0.02, 0, 0.36, Sz, 0.004);
  paint(g, COL.wood, COL.wall, 1.2);
  if (!small)
    line(
      g,
      V,
      [
        [-0.02, Sz - 0.025],
        [0.36, Sz - 0.025],
      ],
      COL.wall,
      1,
    );
  /* ポリタンク: 外形（取っ手・給油口）と中 */
  const T0 = Sz,
    T1 = Sz + KER.h;
  rr(g, V, 0, T0, KER.w, T1, 0.025);
  paint(g, COL.body, COL.wall, 1.4);
  const [k0, k1, kh] = KER.neck;
  rr(g, V, k0, T1 - 0.01, k1, T1 + kh, 0.004);
  paint(g, COL.body, COL.wall, 1.4);
  /* 取っ手（握る穴つき） */
  g.beginPath();
  g.roundRect(V.X(0.15), V.Z(T1 + 0.07), V.X(0.32) - V.X(0.15), (0.075 + 0.002) * V.k, 0.02 * V.k);
  g.roundRect(V.X(0.17), V.Z(T1 + 0.05), V.X(0.3) - V.X(0.17), 0.04 * V.k, 0.012 * V.k);
  paint(g, COL.body, COL.wall, 1.4);
  poly(g, V, S.src.poly);
  paint(g, COL.screen, null);
  rr(g, V, k0 + 0.004, T1 - 0.012, k1 - 0.004, T1 + kh, 0);
  paint(g, COL.screen, null);
  vesselWater(g, V, S.src.poly, S.h1, S.src.z0);
  /* カートリッジタンク（給油口を上に向けて床に置く） */
  rr(g, V, c0, 0, c1, ch, 0.02);
  paint(g, COL.body, COL.wall, 1.4);
  rr(g, V, n0 - 0.004, ch - 0.01, n1 + 0.004, ch + nh, 0.003);
  paint(g, COL.body, COL.wall, 1.4);
  g.beginPath();
  g.roundRect(V.X(0.71), V.Z(ch + 0.05), V.X(0.84) - V.X(0.71), 0.055 * V.k, 0.015 * V.k);
  g.roundRect(V.X(0.73), V.Z(ch + 0.035), V.X(0.82) - V.X(0.73), 0.03 * V.k, 0.008 * V.k);
  paint(g, COL.body, COL.wall, 1.4);
  if (S.dst) {
    poly(g, V, S.dst.poly);
    paint(g, COL.screen, null);
    vesselWater(g, V, S.dst.poly, S.h2, S.dst.z0);
  }
  /* あふれた灯油が床に広がる */
  if (S.over) {
    const w = Math.min(0.2, 0.05 + S.t * 0.0004);
    rr(g, V, n1, 0, n1 + w + 0.15, 0.004, 0.002);
    paint(g, COL.water, null);
    line(
      g,
      V,
      [
        [n1 + 0.002, ch + nh],
        [n1 + 0.03, ch + nh - 0.02],
        [c1 + 0.01, 0.12],
        [c1 + 0.02, 0.004],
      ],
      COL.water,
      2.2,
    );
  }
  /* ポンプ: 吸い上げの管・ふくらみ・空気弁 */
  const inner = tube(g, V, S, COL.wall, COL.screen, phase, small, 6);
  const x = KER.pipeX,
    zb = Sz + 0.44,
    open = S.broken && S.ev[S.ev.length - 1]?.k === 'stop';
  g.beginPath();
  g.ellipse(V.X(x), V.Z(zb), 0.03 * V.k, 0.06 * V.k, 0, 0, TAU);
  paint(g, null, COL.wall, 1.6);
  if (!small) {
    g.strokeStyle = COL.wall;
    g.lineWidth = 1;
    g.beginPath();
    for (const dz of [-0.035, -0.012, 0.012, 0.035]) {
      const hw = 0.03 * Math.sqrt(1 - (dz / 0.06) ** 2);
      g.moveTo(V.X(x - hw), V.Z(zb + dz));
      g.lineTo(V.X(x + hw), V.Z(zb + dz));
    }
    g.stroke();
  }
  const capZ = Sz + 0.512 + (open ? 0.018 : 0);
  rr(g, V, x - 0.012, capZ, x + 0.012, capZ + 0.02, 0.003);
  paint(g, COL.body, COL.wall, 1.4);
  /* ノズル */
  const tip = S.pts[S.pts.length - 1];
  rr(g, V, tip[0] - 0.008, tip[1], tip[0] + 0.008, tip[1] + 0.06, 0.002);
  paint(g, null, COL.wall, 1.2);
  if (S.q > 1e-9 && S.h2 < S.zOut) stream(g, V, tip[0], tip[1], Math.max(S.h2, 0.005), streamW(S, inner));
  if (!small) {
    label(g, 'ポリタンク', V.X(0.22), V.Z(T1 - 0.03), { align: 'center', color: COL.ink2 });
    label(g, 'カートリッジタンク', V.X((c0 + c1) / 2 + 0.03), V.Z(ch * 0.62), {
      align: 'center',
      color: COL.ink2,
      size: 12,
    });
    label(g, open ? '空気弁（開）' : '空気弁', V.X(x + 0.02), V.Z(capZ + 0.012), { color: COL.ink2, size: 12 });
    label(g, '台', V.X(0.17), V.Z(Sz / 2), { align: 'center', color: COL.ink2 });
  }
}

/** 水槽の水換え: 水槽台・ガラス・砂利・水換えホース・バケツ */
export function aquarium({ g, V, S, small, phase }: Ctx): void {
  floor(g, V, -0.06, 1.12, 0);
  /* 水槽台（扉 2 枚） */
  rr(g, V, 0, 0, 0.62, AQ.stand, 0.006);
  paint(g, COL.wood, COL.wall, 1.2);
  if (!small) {
    rr(g, V, 0.025, 0.04, 0.3, AQ.stand - 0.03, 0.004);
    paint(g, null, COL.wall, 1);
    rr(g, V, 0.32, 0.04, 0.595, AQ.stand - 0.03, 0.004);
    paint(g, null, COL.wall, 1);
    for (const hx of [0.285, 0.335])
      line(
        g,
        V,
        [
          [hx, 0.33],
          [hx, 0.41],
        ],
        COL.wall,
        2,
      );
  }
  /* 水槽: 下の枠・ガラス・上の枠 */
  const { x0, x1, glass } = AQ;
  rr(g, V, x0, AQ.stand, x1, AQ.stand + 0.015, 0.003);
  paint(g, COL.wall, null);
  vesselWater(g, V, S.src.poly, S.h1, S.src.z0);
  /* 砂利 */
  poly(g, V, [
    [x0 + glass, AQ.floor],
    [x1 - glass, AQ.floor],
    [x1 - glass, AQ.gravel],
    [x0 + glass, AQ.gravel],
  ]);
  paint(g, COL.rock, null);
  if (!small) {
    g.strokeStyle = COL.rock2;
    g.lineWidth = 1;
    for (let i = 0; i < 120; i++) {
      const x = x0 + glass + 0.004 + rnd(i) * (x1 - x0 - 2 * glass - 0.008),
        z = AQ.floor + 0.004 + rnd(i + 500) * (AQ.gravel - AQ.floor - 0.008),
        r = (0.003 + rnd(i + 900) * 0.004) * V.k;
      g.beginPath();
      g.ellipse(V.X(x), V.Z(z), r, r * 0.75, 0, 0, TAU);
      g.stroke();
    }
  }
  g.fillStyle = COL.wall;
  g.fillRect(V.X(x0), V.Z(AQ.rim), glass * V.k, (AQ.rim - AQ.stand) * V.k);
  g.fillRect(V.X(x1 - glass), V.Z(AQ.rim), glass * V.k, (AQ.rim - AQ.stand) * V.k);
  rr(g, V, x0 - 0.004, AQ.rim - 0.015, x1 + 0.004, AQ.rim, 0.003);
  paint(g, COL.wall, null);
  /* バケツ（取っ手つき） */
  const [b0, b1, t0, t1, bh] = AQ.bucket;
  if (S.dst) vesselWater(g, V, S.dst.poly, S.h2, S.dst.z0);
  poly(
    g,
    V,
    [
      [t0, bh],
      [b0, 0.006],
      [b1, 0.006],
      [t1, bh],
    ],
    false,
  );
  paint(g, null, COL.wall, 2.4);
  rr(g, V, t0 - 0.008, bh - 0.012, t0 + 0.004, bh + 0.004, 0.004);
  paint(g, COL.wall, null);
  rr(g, V, t1 - 0.004, bh - 0.012, t1 + 0.008, bh + 0.004, 0.004);
  paint(g, COL.wall, null);
  if (!small) {
    g.beginPath();
    g.ellipse(V.X((t0 + t1) / 2), V.Z(bh - 0.01), ((t1 - t0) / 2) * V.k, 0.13 * V.k, 0, Math.PI, TAU);
    paint(g, null, COL.grid2, 1.4);
  }
  /* 水換えホースの筒（吸い口） */
  const tip = S.pts[0],
    cx = AQ.cx;
  rr(g, V, cx - 0.016, tip[1], cx + 0.016, 1.1, 0.004);
  paint(g, null, COL.wall, 1.4);
  if (!small)
    line(
      g,
      V,
      [
        [cx - 0.016, tip[1] + 0.006],
        [cx + 0.016, tip[1] + 0.006],
      ],
      COL.wall,
      1,
      [2, 2],
    );
  const inner = tube(g, V, S, COL.wall, COL.screen, phase, small, 6);
  const out = S.pts[S.pts.length - 1];
  if (S.q > 1e-9 && S.h2 < S.zOut) stream(g, V, out[0], out[1], Math.max(S.h2, 0.006), streamW(S, inner));
  if (!small) {
    label(g, '水槽', V.X(0.05), V.Z(AQ.rim) - 12, { color: COL.ink2 });
    label(g, 'バケツ', V.X(b0 + 0.02), V.Z(bh * 0.8), { color: COL.ink2, size: 12 });
    label(g, '吸い口', V.X(cx + 0.024), V.Z(tip[1] + 0.02), { color: COL.ink2, size: 12 });
    label(g, '水槽台', V.X(0.31), V.Z(AQ.stand / 2), { align: 'center', color: COL.ink2 });
  }
}

/** 教訓茶碗: 杯の断面（厚み・中央の柱・足の穴）・急須・受け皿 */
export function cup({ g, V, S, v, small, phase, pour }: Ctx): void {
  const c = v.cc / 100,
    capTop = c + 0.004,
    zb = 0,
    foot = CUP.foot;
  floor(g, V, -0.16, 0.11, CUP.table);
  /* 受け皿と、たまった水 */
  poly(g, V, [
    [-0.085, CUP.table + 0.012],
    [-0.07, CUP.table + 0.002],
    [0.07, CUP.table + 0.002],
    [0.085, CUP.table + 0.012],
    [0.08, CUP.table + 0.012],
    [0.066, CUP.table + 0.0045],
    [-0.066, CUP.table + 0.0045],
    [-0.08, CUP.table + 0.012],
  ]);
  paint(g, COL.body, COL.wall, 1.2);
  const pool = Math.min(0.0075, (S.out / 0.012) * 1.0);
  if (pool > 0.0002) {
    poly(g, V, [
      [-0.066 - pool * 1.9, CUP.table + 0.0045 + pool],
      [-0.066, CUP.table + 0.0045],
      [0.066, CUP.table + 0.0045],
      [0.066 + pool * 1.9, CUP.table + 0.0045 + pool],
    ]);
    paint(g, COL.water, null);
  }
  /* 杯の外形（陶器） */
  const outer: Pt[] = [
    [-0.049, CUP.rim + 0.002],
    [-0.045, 0.045],
    [-0.039, 0.012],
    [-0.033, -0.004],
    [-0.013, -0.006],
    [-0.011, foot + 0.012],
    [-0.03, foot + 0.003],
    [-0.031, foot],
    [0.031, foot],
    [0.03, foot + 0.003],
    [0.011, foot + 0.012],
    [0.013, -0.006],
    [0.033, -0.004],
    [0.039, 0.012],
    [0.045, 0.045],
    [0.049, CUP.rim + 0.002],
    [0.044, CUP.rim + 0.002],
    /* ここから内側の面を右の縁から左の縁へたどる（口は開けたまま） */
    [0.044, CUP.rim],
    [0.041, 0.05],
    [0.036, 0.02],
    [0.031, 0],
    [-0.031, 0],
    [-0.036, 0.02],
    [-0.041, 0.05],
    [-0.044, CUP.rim],
    [-0.044, CUP.rim + 0.002],
  ];
  poly(g, V, outer);
  paint(g, COL.body, COL.wall, 1.3);
  vesselWater(g, V, S.src.poly, S.h1, S.src.z0);
  /* 中央の柱（かぶせた筒）と、中の管 */
  rr(g, V, -CUP.col, zb, CUP.col, capTop, 0.003);
  paint(g, COL.body, COL.wall, 1.2);
  const a0 = 0.0062,
    t0 = 0.0034,
    bore = 0.0024;
  const annTop = capTop - 0.0016;
  for (const sg of [-1, 1]) {
    poly(g, V, [
      [sg * t0, zb],
      [sg * a0, zb],
      [sg * a0, annTop],
      [sg * t0, annTop],
    ]);
    paint(g, COL.screen, null);
  }
  poly(g, V, [
    [-a0, c - 0.0005],
    [a0, c - 0.0005],
    [a0, annTop],
    [-a0, annTop],
  ]);
  paint(g, COL.screen, null);
  /* 柱の下の入口の切り欠き */
  for (const sg of [-1, 1]) {
    poly(g, V, [
      [sg * a0, zb],
      [sg * CUP.col, zb],
      [sg * CUP.col, zb + 0.003],
      [sg * a0, zb + 0.003],
    ]);
    paint(g, COL.screen, null);
  }
  /* 中の管（足の穴まで通る） */
  poly(g, V, [
    [-t0, foot],
    [t0, foot],
    [t0, c - 0.002],
    [-t0, c - 0.002],
  ]);
  paint(g, COL.body, COL.wall, 1);
  poly(g, V, [
    [-bore, foot],
    [bore, foot],
    [bore, c - 0.002],
    [-bore, c - 0.002],
  ]);
  paint(g, COL.screen, null);
  /* 柱と管の中の水 */
  const full = S.full,
    annH = full ? annTop : Math.min(S.h1, annTop);
  g.fillStyle = COL.water;
  for (const sg of [-1, 1])
    if (annH > zb) g.fillRect(V.X(sg > 0 ? t0 : -a0), V.Z(annH), (a0 - t0) * V.k, (annH - zb) * V.k);
  if (full) {
    g.fillRect(V.X(-a0), V.Z(annTop), 2 * a0 * V.k, (annTop - c + 0.0005) * V.k);
    g.fillRect(V.X(-bore), V.Z(c - 0.002), 2 * bore * V.k, (c - 0.002 - foot) * V.k);
  } else if (S.phi > 0.01 || S.q > 0) {
    g.save();
    g.beginPath();
    g.rect(V.X(-bore), V.Z(c - 0.002), 2 * bore * V.k, (c - 0.002 - foot) * V.k);
    g.clip();
    const n = 9,
      seg = (c - 0.002 - foot) / n;
    for (let i = 0; i < n; i++) {
      const z = c - 0.002 - (i + ((phase * 2) % 1)) * seg;
      g.fillRect(V.X(-bore), V.Z(z), 2 * bore * V.k, seg * Math.max(0.15, S.phi) * V.k);
    }
    g.restore();
  }
  if (!small && S.q > 1e-9 && (full || S.phi > 0.3)) {
    g.fillStyle = COL.ch2;
    const sp = 0.009;
    for (let z = foot + ((phase * 1.4) % 1) * sp; z < c - 0.002; z += sp) {
      g.beginPath();
      g.arc(V.X(0), V.Z(z), 1.6, 0, TAU);
      g.fill();
    }
  }
  /* 足の穴から落ちる水 */
  if (S.q > 1e-9) stream(g, V, 0, foot, CUP.table + 0.0045 + pool, streamW(S, 2 * bore * V.k));
  /* 急須: 注ぐ間は右へ傾け、注ぎ口の先が杯の中の真上に来る位置に置く（寸法は m、画面の下向きが正） */
  const tilt = pour ? 0.5 : 0,
    tipL: Pt = [0.066, -0.028],
    rot = (p: Pt, a: number): Pt => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)],
    tip0 = rot(tipL, 0.5),
    px = -0.022 - tip0[0],
    pz = 0.11 + tip0[1];
  g.save();
  g.translate(V.X(px), V.Z(pz));
  g.rotate(tilt);
  const k = V.k;
  g.beginPath();
  g.moveTo(0.028 * k, -0.004 * k);
  g.quadraticCurveTo(0.052 * k, -0.006 * k, 0.062 * k, -0.03 * k);
  g.lineTo(0.068 * k, -0.026 * k);
  g.quadraticCurveTo(0.056 * k, 0.006 * k, 0.03 * k, 0.014 * k);
  paint(g, COL.body, COL.wall, 1.3);
  g.beginPath();
  g.ellipse(0, 0, 0.034 * k, 0.026 * k, 0, 0, TAU);
  paint(g, COL.body, COL.wall, 1.3);
  g.beginPath();
  g.ellipse(0, -0.026 * k, 0.017 * k, 0.004 * k, 0, 0, TAU);
  paint(g, COL.body, COL.wall, 1.2);
  g.beginPath();
  g.arc(0, -0.033 * k, 0.0045 * k, 0, TAU);
  paint(g, COL.body, COL.wall, 1.2);
  g.beginPath();
  g.moveTo(-0.031 * k, -0.01 * k);
  g.quadraticCurveTo(-0.058 * k, -0.004 * k, -0.032 * k, 0.012 * k);
  paint(g, null, COL.wall, 2.2);
  g.restore();
  if (pour && S.qin > 0) {
    const t = rot(tipL, tilt),
      sx = px + t[0],
      sz = pz - t[1],
      zEnd = Math.max(S.h1, 0.002);
    g.strokeStyle = COL.water;
    g.lineWidth = Math.max(1.5, Math.min(4, Math.sqrt(S.qin / 5e-6) * 2.5));
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(V.X(sx), V.Z(sz));
    g.bezierCurveTo(V.X(sx + 0.004), V.Z(sz), V.X(sx + 0.005), V.Z(sz - 0.01), V.X(sx + 0.005), V.Z(zEnd));
    g.stroke();
  }
  if (!small) {
    label(g, '中央の柱', V.X(0.05), V.Z(capTop + 0.012), { color: COL.ink2, size: 12 });
    line(
      g,
      V,
      [
        [0.048, capTop + 0.009],
        [CUP.col + 0.001, capTop - 0.002],
      ],
      COL.grid2,
      1,
    );
    label(g, '底の穴', V.X(0.022), V.Z(foot - 0.006), { color: COL.ink2, size: 12 });
    label(g, '急須', V.X(px), V.Z(pz - 0.042), { align: 'center', color: COL.ink2, size: 12 });
  }
}

/** サイフォン式トイレ: 陶器の便器・排水路・タンクの中の部品・便座・床の排水管 */
export function toilet({ g, V, S, v, small, phase }: Ctx): void {
  const [tx0, tx1, tz0, tz1] = TOI.tank;
  /* 壁と床・床下の排水管 */
  line(
    g,
    V,
    [
      [0.56, -0.02],
      [0.56, 0.84],
    ],
    COL.wall,
    1.4,
  );
  floor(g, V, -0.42, 0.56, 0);
  rr(g, V, 0.268, -0.16, 0.326, 0.0, 0);
  paint(g, COL.screen, COL.wall, 1.4);
  rr(g, V, 0.25, -0.012, 0.344, 0.002, 0.002);
  paint(g, COL.wall, null);
  /* 便器の陶器 */
  poly(g, V, [
    [-0.335, 0.4],
    [-0.335, 0.372],
    [-0.315, 0.31],
    [-0.27, 0.235],
    [-0.2, 0.165],
    [-0.12, 0.105],
    [-0.08, 0.055],
    [-0.085, 0.0],
    [0.36, 0.0],
    [0.36, 0.4],
  ]);
  paint(g, COL.body, COL.wall, 1.4);
  /* 縁の中の通水路（前と後ろ） */
  rr(g, V, -0.33, 0.37, -0.295, 0.393, 0.008);
  paint(g, COL.screen, COL.wall, 1);
  rr(g, V, 0.11, 0.37, 0.2, 0.393, 0.008);
  paint(g, COL.screen, COL.wall, 1);
  poly(g, V, S.src.poly);
  paint(g, COL.screen, null);
  line(g, V, S.src.poly as Pt[], COL.wall, 1.2);
  vesselWater(g, V, S.src.poly, S.h1, S.src.z0);
  /* 排水路（陶器の中の管） */
  const inner = tube(g, V, S, COL.wall, COL.screen, phase, small, 6);
  if (S.q > 1e-9) stream(g, V, S.pts[S.pts.length - 1][0], S.zOut, -0.16, streamW(S, inner * 0.9));
  /* 便座とふた */
  rr(g, V, -0.345, 0.4, 0.12, 0.422, 0.008);
  paint(g, COL.body, COL.wall, 1.3);
  rr(g, V, 0.118, 0.43, 0.142, 0.81, 0.008);
  paint(g, COL.body, COL.wall, 1.3);
  /* タンク */
  rr(g, V, tx0, tz0, tx1, tz1, 0.012);
  paint(g, COL.body, COL.wall, 1.4);
  rr(g, V, tx0 - 0.008, tz1, tx1 + 0.008, tz1 + 0.025, 0.006);
  paint(g, COL.body, COL.wall, 1.4);
  rr(g, V, tx0 + 0.012, tz0 + 0.012, tx1 - 0.012, tz1 - 0.004, 0.006);
  paint(g, COL.screen, null);
  let f = 1;
  if (S.flushT >= 0) {
    const u = S.t - S.flushT,
      d = S.c.flushDur ?? 1;
    f = u < d ? 1 - u / d : Math.min(1, (u - d) / (S.c.refillDur ?? 20));
  }
  const full = 0.74,
    empty = tz0 + 0.035,
    lv = empty + (full - empty) * f;
  vesselWater(
    g,
    V,
    [
      [tx0 + 0.012, tz0 + 0.012],
      [tx1 - 0.012, tz0 + 0.012],
      [tx1 - 0.012, tz1],
      [tx0 + 0.012, tz1],
    ],
    lv,
    tz0 + 0.012,
  );
  /* 排水弁・オーバーフロー管・浮き玉 */
  const flushing = S.flushT >= 0 && S.t - S.flushT < (S.c.flushDur ?? 0);
  line(
    g,
    V,
    [
      [0.27, tz0 + 0.014],
      [0.27, 0.76],
    ],
    COL.wall,
    3,
  );
  if (flushing)
    line(
      g,
      V,
      [
        [0.29, tz0 + 0.03],
        [0.34, tz0 + 0.07],
      ],
      COL.wall,
      3,
    );
  else
    line(
      g,
      V,
      [
        [0.29, tz0 + 0.015],
        [0.35, tz0 + 0.015],
      ],
      COL.wall,
      3,
    );
  rr(g, V, 0.255, tz0 - 0.03, 0.3, tz0 + 0.012, 0);
  paint(g, COL.screen, COL.wall, 1.2);
  line(
    g,
    V,
    [
      [0.46, tz1 - 0.02],
      [0.46, 0.5],
    ],
    COL.wall,
    2,
  );
  /* 浮き玉: 長さの決まった腕の先。水面に浮き、水が抜けると止め（腕の角度 50°）で空中に止まる */
  const piv: Pt = [0.46, 0.7],
    arm = 0.075,
    dz = Math.min(arm * Math.sin(0.87), Math.max(-arm * 0.3, piv[1] - (lv + 0.012))),
    fl: Pt = [piv[0] - Math.sqrt(arm * arm - dz * dz), piv[1] - dz];
  line(g, V, [piv, fl], COL.wall, 1.6);
  g.beginPath();
  g.arc(V.X(fl[0]), V.Z(fl[1]), 0.02 * V.k, 0, TAU);
  paint(g, COL.body, COL.wall, 1.3);
  /* レバー */
  const lev = flushing ? 0.5 : 0;
  g.save();
  g.translate(V.X(tx0 + 0.01), V.Z(0.76));
  g.rotate(lev);
  g.fillStyle = COL.wall;
  g.fillRect(-0.06 * V.k, -2, 0.06 * V.k, 4);
  g.restore();
  /* 縁から流れ込む水 */
  if (S.qin > 0 && !small) {
    g.fillStyle = COL.ch2;
    const bowl = S.src.poly,
      n = 6;
    for (const side of [0, 1]) {
      const a = side ? bowl[bowl.length - 1] : bowl[0],
        b = side ? bowl[bowl.length - 3] : bowl[3];
      for (let i = 0; i < n; i++) {
        const u = (phase * 0.9 + i / n) % 1,
          z = a[1] - 0.03 - u * (a[1] - 0.03 - Math.max(S.h1, b[1]));
        const x = side ? 0.1 - (0.4 - z) * 0.18 : -0.28 + (0.4 - z) * 0.9;
        g.beginPath();
        g.arc(V.X(x), V.Z(z), 1.8, 0, TAU);
        g.fill();
      }
    }
  }
  if (!small) {
    label(g, 'タンク', V.X((tx0 + tx1) / 2), V.Z(tz1 - 0.04), { align: 'center', color: COL.ink2 });
    label(g, '排水路', V.X(0.2), V.Z(0.06), { align: 'center', color: COL.ink2, size: 12 });
    label(g, '排水管', V.X(0.34), V.Z(-0.12), { color: COL.ink2, size: 12 });
    label(g, `${v.tv.toFixed(1)} L`, V.X((tx0 + tx1) / 2), V.Z(tz0 + 0.08), {
      align: 'center',
      color: COL.ink2,
      size: 12,
      mono: true,
    });
  }
}
