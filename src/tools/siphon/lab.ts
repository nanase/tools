/** サイフォンの断面図: 高さの限界 */

import { COL, type Ctx, label, line, paint, poly, rr, tube, vesselWater } from './fig';
import { HGT } from './scenes';

/** 高さの限界: 地面・上の水槽の台・穴の中の下の水槽・足場・目盛り */
export function height({ g, V, S, small, phase }: Ctx): void {
  const gz = HGT.ground;
  /* 地面と穴 */
  const [l0, l1, lz0] = HGT.lower;
  poly(g, V, [
    [-2.3, gz],
    [l0 - 0.08, gz],
    [l0 - 0.08, lz0 - 0.08],
    [l1 + 0.08, lz0 - 0.08],
    [l1 + 0.08, gz],
    [6.5, gz],
    [6.5, gz - 0.4],
    [-2.3, gz - 0.4],
  ]);
  paint(g, COL.rock, null);
  line(
    g,
    V,
    [
      [-2.3, gz],
      [l0 - 0.08, gz],
      [l0 - 0.08, lz0 - 0.08],
      [l1 + 0.08, lz0 - 0.08],
      [l1 + 0.08, gz],
      [6.5, gz],
    ],
    COL.wall,
    1.4,
  );
  /* 上の水槽の台 */
  rr(g, V, 0.05, gz, 1.15, 0, 0.02);
  paint(g, COL.wood, COL.wall, 1.2);
  /* 足場（頂上まで） */
  const top = S.zC;
  g.strokeStyle = COL.grid2;
  g.lineWidth = 1.2;
  g.beginPath();
  for (const x of [1.4, 2.6]) {
    g.moveTo(V.X(x), V.Z(gz));
    g.lineTo(V.X(x), V.Z(top - 0.05));
  }
  for (let z = gz; z < top - 0.05; z += 1.2) {
    const z2 = Math.min(top - 0.05, z + 1.2);
    g.moveTo(V.X(1.4), V.Z(z));
    g.lineTo(V.X(2.6), V.Z(z2));
    g.moveTo(V.X(1.4), V.Z(z2));
    g.lineTo(V.X(2.6), V.Z(z2));
  }
  g.stroke();
  /* 水槽 */
  for (const [vs, h] of [
    [S.src, S.h1],
    [S.dst, S.h2],
  ] as const) {
    if (!vs) continue;
    vesselWater(g, V, vs.poly, h, vs.z0);
    const xs = vs.poly.map((p) => p[0]),
      zs = vs.poly.map((p) => p[1]);
    poly(
      g,
      V,
      [
        [Math.min(...xs) - 0.03, Math.max(...zs) + 0.02],
        [Math.min(...xs) - 0.03, Math.min(...zs) - 0.03],
        [Math.max(...xs) + 0.03, Math.min(...zs) - 0.03],
        [Math.max(...xs) + 0.03, Math.max(...zs) + 0.02],
      ],
      false,
    );
    paint(g, null, COL.wall, 2.2);
  }
  tube(g, V, S, COL.wall, COL.screen, phase, small, 5);
  if (small) return;
  /* 目盛り（上の水面から） */
  const h0 = S.h1,
    rx = -0.5;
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
    label(g, `${m} m`, V.X(rx - 0.1), V.Z(h0 + m), {
      align: 'right',
      size: 12,
      color: COL.sink,
      mono: true,
      halo: false,
    });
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
  label(g, '上の水槽', V.X(0.6), V.Z(1.2) - 12, { align: 'center', color: COL.ink2 });
  label(g, '下の水槽', V.X((l0 + l1) / 2), V.Z(gz) - 12, { align: 'center', color: COL.ink2 });
}
