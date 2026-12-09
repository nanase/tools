/** サイフォンの断面図: 自然の例（間欠冷泉。川の名前と地層の寸法で 2 つの例に使う） */

import { COL, type Ctx, label, line, paint, poly, rnd, rough, stream, streamW, TAU, tube, vesselWater } from './fig';
import type { Pt } from './model';
import type { KUS } from './scenes';

/**
 * 間欠冷泉: 地表と木・地層と断層・割れ目・空洞・水路と脇道・崖の湧き口・川。
 * 水路は崖の面で終わり、湧き口の穴の床を流れて崖から川へ落ちる
 */
export function cave({ sc, g, V, S, small, phase }: Ctx, P: typeof KUS, river: string): void {
  const [x0, x1, z0, z1] = sc.view,
    span = x1 - x0,
    hgt = z1 - z0,
    op = S.pts[S.pts.length - 1],
    cl = P.cliff,
    surf = z1 - hgt * 0.13,
    tw = Math.max(small ? 3 : 7, S.c.d * V.k + (small ? 1.5 : 3)),
    half = tw / 2 / V.k,
    zf = op[1] - half,
    mt = zf + P.mouth,
    hx = cl - P.hole,
    fx = (z: number) => P.fault.x + P.fault.k * z;
  /* 地表の線（ゆるい起伏）と崖。崖は湧き口の高さで開く */
  const ground: Pt[] = [];
  for (let i = 0; i <= 24; i++) {
    const x = x0 - span * 0.5 + ((cl - 0.2 - (x0 - span * 0.5)) * i) / 24;
    ground.push([x, surf + Math.sin((x * 0.9) / (span / 9)) * hgt * 0.02 + (rnd(i + 40) - 0.5) * hgt * 0.01]);
  }
  const upper: Pt[] = [
      [cl - 0.2, surf],
      [cl - 0.05, surf - hgt * 0.12],
      [cl + 0.05, mt + hgt * 0.05],
      [cl, mt],
    ],
    lower: Pt[] = [
      [cl, zf],
      [cl, P.river + hgt * 0.02],
      [cl + 0.3, P.river],
    ];
  const rock: Pt[] = [...ground, ...upper, ...lower, [cl + 0.3, z0 - hgt], [x0 - span, z0 - hgt]];
  poly(g, V, rock);
  paint(g, COL.rock, null);
  /* 地層の線（断層の右側はずれる）と小さな割れ目 */
  if (!small) {
    g.save();
    poly(g, V, rock);
    g.clip();
    g.strokeStyle = COL.rock2;
    g.lineWidth = 1;
    const dz = hgt / 9;
    for (let j = -3; j < 11; j++) {
      const zz = z0 + dz * (j + 0.3);
      for (const side of [0, 1]) {
        g.beginPath();
        let pen = false;
        for (let i = 0; i <= 60; i++) {
          const x = x0 - span * 0.1 + (span * 1.2 * i) / 60,
            y = zz + Math.sin(x * 0.7 + j) * dz * 0.08 + (side ? P.fault.throw : 0);
          if (x > fx(y) !== (side === 1)) {
            pen = false;
            continue;
          }
          if (pen) g.lineTo(V.X(x), V.Z(y));
          else g.moveTo(V.X(x), V.Z(y));
          pen = true;
        }
        g.stroke();
      }
      for (let i = 0; i < 3; i++) {
        const x = x0 + span * rnd(j * 13 + i),
          a = rnd(j * 7 + i + 3),
          zA = zz + dz * (0.1 + a * 0.2),
          zB = zz + dz * (0.55 + rnd(j + i * 5) * 0.4);
        g.beginPath();
        g.moveTo(V.X(x), V.Z(zA));
        g.lineTo(V.X(x + span * (a - 0.5) * 0.012), V.Z((zA + zB) / 2));
        g.lineTo(V.X(x + span * (a - 0.3) * 0.008), V.Z(zB));
        g.stroke();
      }
    }
    /* 断層 */
    line(
      g,
      V,
      [
        [fx(surf + 1), surf + 1],
        [fx(z0 - 2), z0 - 2],
      ],
      COL.rock2,
      2.4,
    );
    g.restore();
  }
  /* 地表の針葉樹と草 */
  if (!small) {
    g.strokeStyle = COL.wall;
    g.lineWidth = 1.2;
    for (let i = 0; i < 7; i++) {
      const p = ground[3 + ((i * 7) % 19)],
        th = hgt * (0.07 + rnd(i + 70) * 0.05),
        w = th * 0.22;
      g.beginPath();
      g.moveTo(V.X(p[0]), V.Z(p[1]));
      g.lineTo(V.X(p[0]), V.Z(p[1] + th * 0.25));
      g.moveTo(V.X(p[0] - w), V.Z(p[1] + th * 0.25));
      g.lineTo(V.X(p[0]), V.Z(p[1] + th));
      g.lineTo(V.X(p[0] + w), V.Z(p[1] + th * 0.25));
      g.closePath();
      g.stroke();
    }
    g.beginPath();
    for (let i = 0; i < 40; i++) {
      const p = ground[Math.floor(rnd(i + 200) * (ground.length - 2)) + 1],
        x = p[0] + (rnd(i + 300) - 0.5) * span * 0.03,
        y = V.Z(p[1]);
      g.moveTo(V.X(x) - 2, y);
      g.lineTo(V.X(x) - 1, y - 4);
      g.moveTo(V.X(x) + 1, y);
      g.lineTo(V.X(x) + 2, y - 4);
    }
    g.stroke();
  }
  line(g, V, [...ground, ...upper], COL.wall, 1.5);
  line(g, V, lower.slice(0, 2), COL.wall, 1.5);
  /* 雨水がしみこむ割れ目 */
  const top = Math.max(...S.src.poly.map((p) => p[1])),
    cx = (S.src.poly[0][0] + S.src.poly[1][0]) / 2,
    xs = [-0.3, 0.05, 0.35].map((d) => cx + d * span * 0.3);
  for (const [i, xx] of xs.entries()) {
    const pts: Pt[] = [];
    for (let j = 0; j <= 5; j++) {
      const u = j / 5;
      pts.push([xx + (rnd(i * 9 + j) - 0.5) * span * 0.02 + (1 - u) * span * 0.01, surf - u * (surf - top + 0.1)]);
    }
    line(g, V, pts, COL.rock2, small ? 1 : 2);
  }
  /* 空洞 */
  const wall = rough(S.src.poly, hgt * 0.012, 7);
  poly(g, V, wall);
  paint(g, COL.air, null);
  vesselWater(g, V, wall, S.h1, Math.min(...wall.map((p) => p[1])));
  poly(g, V, wall);
  paint(g, null, COL.rock2, 1.6);
  /* 脇道（分かれてまた合わさる割れ目）。主な道が満ちていれば水 */
  const bw = Math.max(small ? 2 : 4, tw * 0.5);
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  for (const b of P.branches)
    for (const [col, w] of [
      [COL.rock2, bw],
      [S.full ? COL.water : COL.air, bw - 2],
    ] as const) {
      poly(g, V, b, false);
      g.strokeStyle = col;
      g.lineWidth = w;
      g.stroke();
    }
  /* 主な水路 */
  const inner = tube(g, V, S, COL.rock2, COL.air, phase, small, 7);
  g.lineJoin = 'round';
  /* 湧き口: 崖の面に開いた穴。床は水路の底と同じ高さで、奥の壁は水路の口より上だけ */
  g.beginPath();
  g.moveTo(V.X(cl + 0.05), V.Z(zf));
  g.lineTo(V.X(hx), V.Z(zf));
  g.lineTo(V.X(hx), V.Z(mt - P.mouth * 0.4));
  g.quadraticCurveTo(V.X(hx), V.Z(mt), V.X(cl + 0.05), V.Z(mt));
  g.closePath();
  g.fillStyle = COL.air;
  g.fill();
  g.beginPath();
  g.moveTo(V.X(cl), V.Z(zf));
  g.lineTo(V.X(hx - half), V.Z(zf));
  g.moveTo(V.X(hx), V.Z(op[1] + half));
  g.lineTo(V.X(hx), V.Z(mt - P.mouth * 0.4));
  g.quadraticCurveTo(V.X(hx), V.Z(mt), V.X(cl), V.Z(mt));
  paint(g, null, COL.rock2, 1.6);
  /* 川 */
  poly(g, V, [
    [cl + 0.05, P.river],
    [x1 + span, P.river],
    [x1 + span, z0 - hgt],
    [cl + 0.05, z0 - hgt],
  ]);
  paint(g, COL.water, null);
  line(
    g,
    V,
    [
      [cl + 0.05, P.river],
      [x1 + span, P.river],
    ],
    COL.ch2,
    1.5,
  );
  if (!small)
    for (let i = 0; i < 6; i++) {
      const x = cl + 0.4 + ((i * 0.37 + phase * 0.05) % 1) * (x1 - cl - 0.5),
        z = P.river - hgt * (0.03 + (i % 3) * 0.025);
      line(
        g,
        V,
        [
          [x, z],
          [x + span * 0.025, z],
        ],
        COL.ch2,
        1,
      );
    }
  /* 湧き口の床を流れ、崖から川へ落ちる水 */
  if (S.q > 1e-9) {
    const w = streamW(S, inner),
      film = Math.min(P.mouth * 0.3, w / V.k);
    poly(g, V, [
      [hx, zf],
      [cl, zf],
      [cl, zf + film],
      [hx, zf + film],
    ]);
    paint(g, COL.water, null);
    line(
      g,
      V,
      [
        [hx, zf + film],
        [cl, zf + film],
      ],
      COL.ch2,
      1.2,
    );
    if (!small) {
      g.fillStyle = COL.ch2;
      const sp = P.hole / 3;
      for (let x = hx + ((phase * 1.5) % 1) * sp; x < cl; x += sp) {
        g.beginPath();
        g.arc(V.X(x), V.Z(zf + film / 2), Math.max(1.2, inner * 0.28), 0, TAU);
        g.fill();
      }
    }
    stream(g, V, cl, zf + film / 2, P.river, w, span * 0.025);
  }
  /* しみこむ地下水 */
  if (S.qin > 0) {
    g.fillStyle = COL.ch2;
    const n = Math.min(6, 1 + Math.round(Math.log2(1 + (S.qin / (S.c.qfilm * 4)) * 2)));
    for (const [j, xx] of xs.entries())
      for (let i = 0; i < n; i++) {
        const u = (phase * 0.7 + i / n + j * 0.3) % 1,
          z = top - 0.1 - u * (top - 0.1 - S.h1);
        g.beginPath();
        g.arc(V.X(xx), V.Z(z), small ? 1 : 2, 0, TAU);
        g.fill();
      }
  }
  if (!small) {
    label(g, '空洞', V.X(cx), V.Z(top) + 14, { align: 'center', color: COL.ink2 });
    label(g, '湧き口', V.X(cl - P.hole / 2), V.Z(mt) - 12, { align: 'center', color: COL.ink2, size: 12 });
    label(g, river, V.X((cl + x1) / 2), V.Z(P.river - hgt * 0.1), { align: 'center', color: COL.ink2, size: 12 });
    label(g, '雨水がしみこむ割れ目', V.X(xs[2] + span * 0.03), V.Z(surf - hgt * 0.06), { color: COL.ink2, size: 12 });
    label(g, '断層', V.X(fx(z0 + hgt * 0.12)) + 6, V.Z(z0 + hgt * 0.12), { color: COL.ink2, size: 12 });
  }
}
