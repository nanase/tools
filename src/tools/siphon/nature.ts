/** サイフォンの断面図: 間欠冷泉（地表と木・地層と断層・割れ目・空洞・水路と脇道・崖の湧き口・川） */

import { COL, type Ctx, clipBelow, label, rnd, rough, streamW, TAU } from './fig';
import { jet, layer, lin, path, pick, pipe, rand, reseed, roofAt, splash } from './kit';
import type { Pt } from './model';
import type { KUS } from './scenes';
import {
  block,
  facet,
  hollow,
  lathe,
  mix,
  type P3,
  pool3,
  px,
  quad,
  rectSurf,
  type Solid,
  solid,
  stage,
  tone,
  WATER,
} from './solid';

/* ---------- 間欠冷泉 ---------- */
export function cave(c: Ctx, P: typeof KUS, river: string, W: number, H: number): void {
  const { sc, g, V, S, small, phase } = c,
    [x0, x1, z0, z1] = sc.view,
    k = V.k,
    span = x1 - x0,
    hgt = z1 - z0,
    op = S.pts[S.pts.length - 1],
    cl = P.cliff,
    surf = z1 - hgt * 0.13,
    tw = Math.max(small ? 3 : 7, S.c.d * k + (small ? 1.5 : 3)),
    half = tw / 2 / k,
    zf = op[1] - half,
    mt = zf + P.mouth,
    hx = cl - P.hole,
    fx = (z: number) => P.fault.x + P.fault.k * z,
    key = `cave|${sc.id}|${small}`,
    top = Math.max(...S.src.poly.map((p) => p[1])),
    cx = (S.src.poly[0][0] + S.src.poly[1][0]) / 2,
    xs = [-0.3, 0.05, 0.35].map((d) => cx + d * span * 0.3),
    wall = rough(S.src.poly, hgt * 0.012, 7),
    X0 = x0 - span * 0.012,
    X1 = x1 - span * 0.01,
    bank = X1 - span * 0.05,
    Z0 = z0 + hgt * 0.02,
    /** 奥行きと、空洞の奥行き */
    D = span * 0.31,
    CD = span * 0.17,
    DX = 0.34,
    DZ = 0.2,
    gz = (x: number, y: number): number =>
      surf + (Math.sin((x * 0.9) / (span / 9)) * 0.02 + Math.sin(y * (9 / span) * 1.5 + x * (4 / span)) * 0.012) * hgt;
  const tree = (s: Solid, x: number, y: number, z: number, h: number): void => {
    lathe(
      s,
      x,
      y,
      [
        [h * 0.03, z],
        [h * 0.03, z + h * 0.2],
      ],
      '#8a6240',
      8,
    );
    for (const [r, a, b] of [
      [0.2, 0.16, 0.56],
      [0.16, 0.38, 0.78],
      [0.11, 0.6, 1],
    ])
      lathe(
        s,
        x,
        y,
        [
          [h * r, z + h * a],
          [h * 0.004, z + h * b],
        ],
        '#3f8a58',
        small ? 8 : 12,
      );
  };
  layer(g, W, H, `${key}|obj`, 0.36, (q) => {
    const s = solid(q, c, DX, DZ);
    stage(q, W, H);
    const TONE = ['#d9caa6', '#c7b48c', '#e3d6b6', '#cdbb95', '#b9a57e', '#dccfab'],
      beds: number[] = [];
    reseed(12);
    for (let z = Z0 - hgt * 0.3; z < z1; z += hgt * (small ? 0.12 : 0.055 + rand() * 0.075)) beds.push(z);
    /* 川: 崖の右を奥へ流れる。先に描いて、あとの崖に隠させる */
    const bedZ = P.river - hgt * 0.055;
    block(s, cl - 0.05, X1, 0, D, Z0, bedZ, '#a38f68', '#b5a27b');
    quad(
      s,
      [
        [cl - 0.05, 0, P.river],
        [X1, 0, P.river],
        [X1, D, P.river],
        [cl - 0.05, D, P.river],
      ],
      pick('#9bdde6', '#58b4c6'),
      false,
    );
    facet(
      s,
      [
        [X1, 0, bedZ],
        [X1, D, bedZ],
        [X1, D, P.river],
        [X1, 0, P.river],
      ],
      '#5fbccd',
    );
    /* 向こう岸 */
    block(s, bank, X1, 0, D, Z0, P.river + hgt * 0.02, '#8fb36a', '#b5a27b');
    /* 崖の面（右の面）: 層ごとに少し出入りさせる */
    const bump = (j: number, y: number): number => (y > 0 ? (rnd(j * 7 + Math.round(y * 9)) - 0.5) * span * 0.004 : 0),
      NY = small ? 3 : 12;
    for (let j = 0; j < beds.length; j++) {
      const a = Math.max(P.river, beds[j] + P.fault.throw),
        b = Math.min(beds[j + 1] !== undefined ? beds[j + 1] + P.fault.throw : surf + hgt * 0.05, surf + hgt * 0.05);
      if (b <= a) continue;
      for (let i = NY - 1; i >= 0; i--) {
        const y0 = (D * i) / NY,
          y1 = (D * (i + 1)) / NY,
          at = (y: number, z: number): P3 => [cl + bump(j, y), y, Math.min(z, gz(cl, y))];
        const fz = tone(TONE[j % 6], 0.76 + rnd(i * 3 + j * 5) * 0.035);
        quad(s, [at(y0, a), at(y1, a), at(y1, b), at(y0, b)], fz);
      }
    }
    /* 地表: 草の面を細かい四角で */
    const NX = small ? 10 : 34,
      NZ = small ? 3 : 9;
    for (let j = NZ - 1; j >= 0; j--)
      for (let i = 0; i < NX; i++) {
        const xa = X0 + ((cl - X0) * i) / NX,
          xb = X0 + ((cl - X0) * (i + 1)) / NX,
          ya = (D * j) / NZ,
          yb = (D * (j + 1)) / NZ;
        const at = (x: number, y: number): P3 => [x, y, gz(x, y)];
        facet(s, [at(xa, ya), at(xb, ya), at(xb, yb), at(xa, yb)], mix('#86b765', '#77aa5b', rnd(i * 5 + j * 11)));
      }
    /* 木: 奥から順に。円すいを 3 段重ねる */
    if (!small) {
      reseed(6);
      const ts = Array.from({ length: 15 }, (_, i) => ({
        x: X0 + span * 0.02 + (cl - X0 - span * 0.05) * ((i * 0.618 + 0.09) % 1),
        y: D * (0.2 + 0.75 * rand()),
        h: hgt * (0.09 + rand() * 0.05),
      })).sort((a, b) => b.y - a.y);
      for (const t of ts) {
        q.fillStyle = 'rgba(24,52,30,.2)';
        const [a, b] = px(s, [t.x + t.h * 0.22, t.y, gz(t.x, t.y)]);
        q.beginPath();
        q.ellipse(a, b, t.h * 0.36 * k, t.h * 0.1 * k, -0.2, 0, TAU);
        q.fill();
        tree(s, t.x, t.y, gz(t.x, t.y), t.h);
      }
    }
    /* 手前の切り口: 地層。断層の右側はずれる */
    const ground: Pt[] = Array.from({ length: 41 }, (_, i) => {
      const x = X0 + ((cl - X0) * i) / 40;
      return [x, gz(x, 0)];
    });
    const front: Pt[] = [...ground, [cl, mt], [cl, zf], [cl, Z0], [X0, Z0]];
    q.save();
    path(q, V, front);
    q.clip();
    for (const side of [0, 1]) {
      q.save();
      path(
        q,
        V,
        side
          ? [
              [fx(z0 - hgt), z0 - hgt],
              [fx(z1 + hgt), z1 + hgt],
              [x1 + 9, z1 + hgt],
              [x1 + 9, z0 - hgt],
            ]
          : [
              [fx(z0 - hgt), z0 - hgt],
              [fx(z1 + hgt), z1 + hgt],
              [x0 - 9, z1 + hgt],
              [x0 - 9, z0 - hgt],
            ],
      );
      q.clip();
      const off = side ? P.fault.throw : 0;
      for (let j = beds.length - 1; j >= 0; j--) {
        q.beginPath();
        const zAt = (x: number): number => (beds[j + 1] ?? z1 + hgt) + off + Math.sin(x * 0.7 + j * 3) * hgt * 0.006;
        for (let i = 0; i <= 40; i++) {
          const x = X0 + ((cl - X0) * i) / 40;
          q.lineTo(V.X(x), V.Z(zAt(x)));
        }
        q.lineTo(W, H * 2);
        q.lineTo(0, H * 2);
        q.closePath();
        q.fillStyle = TONE[j % 6];
        q.fill();
        /* 層の上の縁の明るい面 */
        q.strokeStyle = tone(TONE[j % 6], 1.35);
        q.lineWidth = small ? 0.5 : 1.6;
        q.stroke();
        if (small) continue;
        for (let i = 0; i < 6; i++) {
          const x = X0 + (cl - X0) * rand(),
            zt = zAt(x),
            zb = (beds[j] ?? zt) + off;
          q.strokeStyle = tone(TONE[j % 6], 0.86);
          q.lineWidth = 1.2;
          q.beginPath();
          q.moveTo(V.X(x), V.Z(zt));
          q.lineTo(V.X(x) + 2, V.Z(zb));
          q.stroke();
        }
      }
      q.restore();
    }
    if (!small) {
      q.strokeStyle = '#8f7a52';
      q.lineWidth = 3.4;
      path(
        q,
        V,
        [
          [fx(surf + hgt * 0.1), surf + hgt * 0.1],
          [fx(z0 - hgt), z0 - hgt],
        ],
        false,
      );
      q.stroke();
    }
    /* 土 */
    path(q, V, ground, false);
    q.strokeStyle = '#8a6240';
    q.lineWidth = hgt * k * 0.05;
    q.stroke();
    q.strokeStyle = '#6a9c50';
    q.lineWidth = hgt * k * 0.014;
    q.stroke();
    q.restore();
    /* 雨水がしみこむ割れ目 */
    for (const [i, xx] of xs.entries()) {
      const pts: Pt[] = [];
      for (let j = 0; j <= 7; j++) {
        const u = j / 7;
        pts.push([
          xx + (rnd(i * 9 + j) - 0.5) * span * 0.013 + (1 - u) * span * 0.01,
          surf - u * (surf - roofAt(wall, xx) + 0.06),
        ]);
      }
      q.strokeStyle = '#6b5836';
      q.lineWidth = small ? 0.8 : 3;
      path(q, V, pts, false);
      q.stroke();
    }
    /* 空洞: 奥へくり抜いた部屋 */
    hollow(s, wall, CD, pick('#75644a', '#5d503b'), () => {
      if (small) return;
      const y = CD * 0.98,
        xl = Math.min(...S.src.poly.map((p) => p[0])),
        xr = Math.max(...S.src.poly.map((p) => p[0]));
      reseed(17);
      for (const back of [2, 1, 0])
        for (let i = 0; i < 9; i++) {
          const x = xl + (xr - xl) * (0.06 + ((i + rand() * 0.7) / 9) * 0.88),
            yy = (y * back) / 2 + 0.02 * span * rand(),
            roof = top - 0.02 - Math.abs((x - cx) / (xr - xl)) ** 2 * hgt * 0.16,
            L = hgt * (0.03 + rand() * 0.06),
            r = hgt * (0.008 + rand() * 0.006),
            col = back === 0 ? '#dccba4' : back === 1 ? '#c3b088' : '#ad9972';
          lathe(
            s,
            x,
            yy,
            [
              [r * 0.06, roof - L],
              [r * 0.4, roof - L * 0.55],
              [r, roof - L * 0.12],
              [r * 1.7, roof + hgt * 0.03],
            ],
            col,
            9,
          );
          if (i % 4 === 1 && back)
            lathe(
              s,
              x + 0.1,
              yy,
              [
                [r * 1.8, 0.02],
                [r, L * 0.35],
                [r * 0.3, L * 0.8],
                [r * 0.05, L],
              ],
              col,
              9,
            );
        }
    });
    /* 湧き口の穴 */
    const spring: Pt[] = [
      [cl + 0.001, zf],
      [cl + 0.001, mt],
      ...Array.from({ length: 8 }, (_, i) => {
        const t = Math.PI / 2 + (i / 7) * (Math.PI / 2);
        return [hx + (cl - hx) * (1 + Math.cos(t)), mt - P.mouth * 0.4 * (1 - Math.sin(t))] as Pt;
      }),
      [hx, zf],
    ];
    /* 崖の面に開いた口（奥行きの分だけ右の面にも見える） */
    const md = P.mouth * 0.55;
    q.fillStyle = '#5f5138';
    q.beginPath();
    for (let i = 0; i <= 12; i++) {
      const t = (i / 12) * (Math.PI / 2);
      q.lineTo(...px(s, [cl, md * Math.sin(t), zf + P.mouth * Math.cos(t)]));
    }
    q.lineTo(...px(s, [cl, 0, zf]));
    q.fill();
    hollow(s, spring, md, '#8f7c5a');
    /* 川の手前の切り口 */
    const rv: Pt[] = [
      [cl, P.river],
      [bank, P.river],
      [bank - 0.1, bedZ + 0.02],
      [cl, bedZ],
    ];
    path(q, V, rv);
    q.fillStyle = lin(q, 0, V.Z(P.river), 0, V.Z(bedZ), WATER.face());
    q.fill();
  });
  const s = solid(g, c, DX, DZ);
  /* 空洞の水 */
  const wl = clipBelow(wall, S.h1).map((p) => p[0]);
  g.save();
  path(g, V, wall);
  g.clip();
  if (wl.length > 2)
    pool3(s, wall, S.h1, rectSurf(Math.min(...wl), Math.max(...wl), S.h1, CD), phase, { amp: 0.6, small, alpha: 0.88 });
  g.restore();
  /* しみこむ地下水 */
  if (S.qin > 0) {
    const n = Math.min(6, 1 + Math.round(Math.log2(1 + (S.qin / (S.c.qfilm * 4)) * 2)));
    for (const [j, xx] of xs.entries())
      for (let i = 0; i < n; i++) {
        const u = (phase * 0.7 + i / n + j * 0.3) % 1,
          zr = Math.min(top - 0.1, roofAt(wall, xx) - 0.05),
          z = zr - u * (zr - S.h1),
          X = V.X(xx),
          Y = V.Z(z);
        g.fillStyle = pick('#d3f5fa', '#a6e8f3');
        g.beginPath();
        if (small) g.arc(X, Y, 0.8, 0, TAU);
        else {
          g.moveTo(X, Y - 7);
          g.quadraticCurveTo(X + 3.4, Y, X, Y + 2.8);
          g.quadraticCurveTo(X - 3.4, Y, X, Y - 7);
        }
        g.fill();
      }
  }
  const bw = Math.max(small ? 1 : 5, tw * 0.55);
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  for (const b of P.branches) {
    path(g, V, b, false);
    g.strokeStyle = S.full ? pick('#5fbfd1', '#2a8ba2') : pick('#7a6846', '#3f3626');
    g.lineWidth = bw - 1;
    g.stroke();
  }
  if (S.full && !small) {
    g.save();
    g.beginPath();
    g.rect(0, 0, W, V.Z(S.h1));
    g.clip();
    g.strokeStyle = COL.low;
    for (const b of P.branches) {
      path(g, V, b, false);
      g.stroke();
    }
    g.restore();
  }
  const inner = pipe(g, V, S, phase, small, {
    wall: pick('#efe4c6', '#a4977a'),
    wallW: small ? 0 : 1.6,
    air: pick('#6e5d3f', '#383021'),
    gloss: false,
    minW: 8,
  });
  /* 川の流れ: 奥から手前へ */
  if (!small) {
    g.save();
    g.beginPath();
    for (const p of [
      [cl, 0, P.river],
      [bank, 0, P.river],
      [bank, D, P.river],
      [cl, D, P.river],
    ] as P3[])
      g.lineTo(...px(s, p));
    g.clip();
    g.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const u = 1 - ((rnd(i + 61) + phase * 0.03) % 1),
        x = cl + (bank - cl) * (0.06 + 0.8 * rnd(i + 90)),
        l = 0.025 + rnd(i + 33) * 0.04,
        a = px(s, [x, D * u, P.river]),
        m = px(s, [x + (bank - cl) * 0.05, D * (u + l / 2), P.river]),
        b = px(s, [x, D * (u + l), P.river]);
      g.globalAlpha = 0.45 + rnd(i + 12) * 0.4;
      g.strokeStyle = i % 4 ? '#ffffff' : COL.ch2;
      g.lineWidth = i % 4 ? 1.5 : 1.1;
      g.beginPath();
      g.moveTo(...a);
      g.quadraticCurveTo(...m, ...b);
      g.stroke();
    }
    g.restore();
    g.strokeStyle = COL.ch2;
    g.lineWidth = 1.8;
    g.beginPath();
    for (let x = V.X(cl); x <= V.X(bank); x += 3) g.lineTo(x, V.Z(P.river) + Math.sin(x * 0.1 - phase * 1.4) * 0.7);
    g.stroke();
  }
  if (!small)
    layer(g, W, H, `${key}|bank`, 0.36, (q) => {
      const s2 = solid(q, c, DX, DZ);
      reseed(19);
      for (let i = 0; i < 4; i++)
        tree(s2, X1 - span * 0.024, D * (0.9 - i * 0.24), P.river + hgt * 0.02, hgt * (0.09 + rand() * 0.03));
    });
  if (S.q > 1e-9) {
    const w = streamW(S, inner),
      film = Math.min(P.mouth * 0.3, w / k),
      dx = span * 0.02;
    /* 穴の床の水 */
    quad(
      s,
      [
        [hx - half, 0, zf + film],
        [cl, 0, zf + film],
        [cl, P.mouth * 0.18, zf + film],
        [hx, P.mouth * 0.18, zf + film],
      ],
      WATER.top(),
      false,
    );
    path(g, V, [
      [hx - half, zf],
      [cl, zf],
      [cl, zf + film],
      [hx - half, zf + film],
    ]);
    g.fillStyle = pick('#6fcbda', '#2f93a9');
    g.fill();
    jet(g, V, cl - 0.01, zf + film / 2, P.river, w * 1.3, phase, dx);
    if (!small) splash(g, V.X(cl + dx * 1.3), V.Z(P.river) - 1, w * 1.6, 12, phase, 1.2);
  }
  if (small) return;
  label(g, '空洞', V.X(cx), V.Z(top) + Math.min(40, k * 0.6), { align: 'center', color: COL.ink2 });
  /* 狭い画面では、負圧と落差のラベルに重ならない位置へ移す */
  const nar = W < 560;
  /* 落差の数値は水面と湧き口の床の間を動くので、名前は床の下に置いて重なりを避ける */
  label(g, '湧き口', V.X(cl) - 6, V.Z(zf) + 17, {
    align: 'right',
    color: COL.ink2,
    size: 12,
  });
  label(g, river, V.X(bank) - (nar ? 0 : 8), nar ? V.Z(Z0) + 12 : V.Z(P.river - hgt * 0.03), {
    align: nar ? 'center' : 'right',
    color: COL.ink2,
    size: 12,
  });
  if (nar) {
    g.strokeStyle = COL.ink2;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(V.X(xs[1]), V.Z(surf) - 42);
    g.lineTo(V.X(xs[1]), V.Z(surf) - 2);
    g.stroke();
  }
  label(
    g,
    '雨水がしみこむ割れ目',
    nar ? V.X(xs[0]) - 8 : V.X(xs[2] + span * 0.03),
    nar ? V.Z(surf) - 50 : V.Z(surf - hgt * 0.07),
    {
      color: COL.ink2,
      size: 12,
    },
  );
  label(g, '断層', V.X(fx(z0 + hgt * 0.12)) + 6, V.Z(z0 + hgt * 0.12), { color: COL.ink2, size: 12 });
}
