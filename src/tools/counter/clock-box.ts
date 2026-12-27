/**
 * 上の図: ふたを開けた置き時計。木の箱の中の基板に、上を切り開いた分周の IC・カウンタの IC・水晶を載せ、
 * 手前の板に 7 セグメントの時刻を出す。寸法は基板の上の長さで、投影して画面の座標にする
 */

import { F32, STAGES, stF } from './model';
import { arrow, Cam, digit7, LAMP_DEFS, lamp, lin, type P2, plane, poly, rd, stage, txt, type V3 } from './solid';

const PHI = 0.98,
  AL = 0.56;
const WOOD = ['#8a6242', '#6d4a31', '#4a3222'] as const;
const CHIP = ['#34393d', '#1b1e20', '#25292c'] as const;

/** 幅 W [px] の図。wt は波形を出す 6 段の先頭 */
export function clockBox(W: number, wt: number): { s: string; H: number } {
  const wide = W >= 730,
    cols = W >= 530 ? 8 : 4,
    rows = 16 / cols,
    T = W >= 530 ? 20 : 11,
    m = wide ? 24 : 9,
    rim = wide ? 18 : 9,
    cr = wide ? 142 : 0;
  const cw = Math.min(88, (W - 14 - 2 * T - 2 * m - 2 * rim - cr) / cols),
    cd = wide ? 58 : 74,
    /* 段の中のランプと数字の位置、列の間 */
    zLamp = wide ? 19 : 25,
    zText = wide ? 50.5 : 62,
    rg = wide ? 10 : 12;
  const icW = cols * cw + 2 * rim,
    inW = icW + 2 * m + cr,
    X0 = -inW / 2,
    X1 = inW / 2,
    ix0 = X0 + m + cr,
    ix1 = ix0 + icW;
  /* 表示の板 */
  const dw = Math.min(50, (inW - 16) / 8.9),
    dh = dw * 1.72,
    pad = wide ? 11 : 14,
    hp = dh + 2 * pad,
    yT = hp * Math.cos(AL) + 8,
    a = hp * Math.sin(AL),
    yB = yT - (wide ? 34 : 44);
  const back = 0.67 * (yT - yB);
  /* 奥行き（手前が 0） */
  const zc1 = -a - back - (wide ? 15 : 20),
    zc0 = zc1 - (wide ? 35 : 42),
    iz1 = zc0 - (wide ? 35 : 42),
    icD = rows * cd + (rows - 1) * rg + 2 * rim,
    iz0 = iz1 - icD,
    zb = iz0 - (wide ? 42 : 102);
  const cam = new Cam(PHI, 3400, W / 2, 0);
  const topY = cam.p([0, yT, zb - T])[1];
  cam.cy = 10 - topY;
  const P = cam.p;
  let s = `<defs>${LAMP_DEFS}${lin('cta-ac', [
    [0, '#30282a'],
    [0.5, '#1c1719'],
    [1, '#141113'],
  ])}${lin('cta-can', [
    [0, '#8d969c'],
    [0.3, '#dfe5e8'],
    [0.62, '#98a2a9'],
    [1, '#59636a'],
  ])}${lin('cta-q', [
    [0, '#eaf6fa'],
    [1, '#a9cddb'],
  ])}<radialGradient id="cta-sh"><stop offset=".55" stop-color="#000" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>`;
  const base = P([0, 0, 0])[1];
  s += `<ellipse cx="${W / 2}" cy="${rd(base + 1)}" rx="${rd(inW / 2 + T + 3)}" ry="12" fill="url(#cta-sh)"/>`;
  /* 箱の奥と内側 */
  s +=
    cam.front(WOOD[2], X0, X1, yB, yT, zb) +
    cam.side('#3b281b', X0, yB, yT, zb, -a) +
    cam.side('#3b281b', X1, yB, yT, zb, -a);
  s += cam.top(WOOD[0], X0 - T, X1 + T, yT, zb - T, zb);
  /* 基板 */
  s += cam.top('#1f5a4a', X0, X1, yB, zb, -a);
  s += cam.top('#184839', X0, X1, yB, zb, zb + 9);
  for (const [x, z] of [
    [X0 + 12, zb + 21],
    [X1 - 12, zb + 21],
    ...(wide
      ? ([
          [X0 + 14, zc1 - 4],
          [X1 - 14, zc1 - 4],
        ] as const)
      : []),
  ] as const) {
    const [sx, sy] = P([x, yB, z]);
    s += `<ellipse cx="${rd(sx)}" cy="${rd(sy)}" rx="6" ry="5" fill="#b9a05c"/><ellipse cx="${rd(sx)}" cy="${rd(sy - 1)}" rx="4.2" ry="3.4" fill="#cdd3d6"/><path d="M${rd(sx - 3)} ${rd(sy - 0.4)}l6 -1.4" stroke="#6b757b" stroke-width="1.2"/>`;
  }
  /* 段の位置（セルの左奥） */
  const cell = (i: number) => {
    const c = i % cols,
      r = Math.floor(i / cols);
    return { r, c, x: ix0 + rim + c * cw, z: iz0 + rim + r * (cd + rg) };
  };
  const yI = yB + 16,
    yW = yI - 9;
  const c0 = cell(0),
    zl = c0.z + zLamp;
  /* 影・水晶の発振回路の配線 */
  s += cam.top('#000', ix0 + 5, ix1 + 7, yB, iz0 + 6, iz1 + 9, 'opacity=".28"');
  const pin = (x: number, z: number, h: boolean) =>
    h ? cam.top('#c3cacd', x - 9, x, yB + 3, z - 4, z + 4) : cam.top('#c3cacd', x - 4, x + 4, yB + 3, z - 20, z);
  const cl = 88,
    cR = 17;
  let xa: P2, // 端子の出る側の、入力と出力の足
    xb: P2,
    body: { x0: number; x1: number; z: number };
  if (wide) {
    const x = X0 + 14;
    body = { x0: x, x1: x + cl, z: zl + 10 };
    xa = [x + cl + 14, zl - 4.7];
    xb = [x + cl + 14, zl + 11.3];
    s += cam.line('ct-tr', yB, [xa, [ix0 - 4, zl - 4.7]]) + cam.line('ct-tr', yB, [xb, [ix0 - 4, zl + 11.3]]);
    s += pin(ix0, zl - 3, true) + pin(ix0, zl + 13, true);
  } else {
    const x = X0 + 62;
    body = { x0: x, x1: x + cl, z: iz0 - 62 };
    xa = [c0.x + 10, iz0 - 71];
    xb = [c0.x + 36, iz0 - 52];
    s += cam.line('ct-tr', yB, [xa, [xa[0], iz0 - 4]]) + cam.line('ct-tr', yB, [xb, [xb[0], iz0 - 4]]);
    s += pin(xa[0], iz0, false) + pin(xb[0], iz0, false);
  }
  /* 抵抗器（出力の側） */
  const rx = wide ? (xb[0] + ix0) / 2 - 1 : xb[0],
    rz = wide ? xb[1] : iz0 - 27;
  s += wide
    ? cam.box(['#d5dadc', '#9aa3a8', '#9aa3a8'], rx - 10, rx + 10, yB, yB + 6, rz - 6, rz + 6) +
      cam.top('#23282b', rx - 6, rx + 6, yB + 6, rz - 6, rz + 6)
    : cam.box(['#d5dadc', '#9aa3a8', '#9aa3a8'], rx - 6, rx + 6, yB, yB + 6, rz - 11, rz + 11) +
      cam.top('#23282b', rx - 6, rx + 6, yB + 6, rz - 7, rz + 7);
  /* 水晶: 筒の手前を切り、中の音叉形の水晶を見せる */
  const can = (() => {
    const [x0, y] = P([body.x0, yB + cR, body.z]),
      [x1] = P([body.x1, yB + cR, body.z]),
      r = cR,
      d = wide ? 1 : -1,
      B = d > 0 ? x1 : x0, // 足の側
      E = d > 0 ? x0 : x1;
    const lead = (q: P2) => {
      const [qx, qy] = P([q[0], yB, q[1]]);
      return `<circle cx="${rd(qx)}" cy="${rd(qy)}" r="3.6" fill="#c9ae66"/>`;
    };
    const la = P([xa[0], yB, xa[1]]),
      lb = P([xb[0], yB, xb[1]]);
    const wire = (q: P2, dy: number) =>
      `<path d="M${rd(B)} ${rd(y + dy)}${d > 0 ? `L${rd(q[0])} ${rd(q[1])}` : `H${rd(q[0] + 6)}L${rd(q[0])} ${rd(q[1])}`}" fill="none" stroke="#dfe4e6" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    let g = `<ellipse cx="${rd((x0 + x1) / 2 + 4)}" cy="${rd(y + r * 0.8)}" rx="${rd((x1 - x0) / 2 + 3)}" ry="9" fill="#000" opacity=".3"/>`;
    g += lead(xa) + lead(xb) + wire(la, -5) + wire(lb, 6);
    g += `<path d="M${rd(B)} ${rd(y - r)}H${rd(E + d * 9)}q${-d * 9} 0 ${-d * 9} 9v${2 * r - 18}q0 9 ${d * 9} 9H${rd(B)}Z" fill="url(#cta-can)"/>`;
    g += `<rect x="${rd(Math.min(B, B - d * 7))}" y="${rd(y - r - 1)}" width="7" height="${2 * r + 2}" rx="1.5" fill="#7d878d"/>`;
    /* 切り口と中 */
    const wx0 = E + d * 9,
      wx1 = B - d * 10,
      wl = Math.min(wx0, wx1),
      ww = Math.abs(wx1 - wx0);
    g += `<rect x="${rd(wl - 2)}" y="${rd(y - r + 5)}" width="${rd(ww + 4)}" height="${2 * r - 8}" rx="5" fill="#eef2f3"/><rect x="${rd(wl)}" y="${rd(y - r + 7)}" width="${rd(ww)}" height="${2 * r - 12}" rx="3.5" fill="#20282d"/>`;
    const fx = (v: number) => rd(wx1 - d * v),
      yy = y + 1;
    g += `<path d="M${fx(0)} ${rd(yy - 6)}H${fx(ww - 6)}V${rd(yy - 1.6)}H${fx(17)}V${rd(yy + 1.6)}H${fx(ww - 6)}V${rd(yy + 6)}H${fx(0)}Z" fill="url(#cta-q)"/><path d="M${fx(2)} ${rd(yy - 3.8)}H${fx(ww - 16)}M${fx(2)} ${rd(yy + 3.8)}H${fx(ww - 16)}" stroke="#c79a3e" stroke-width="1.5"/>`;
    return g;
  })();
  /* 分周の IC: 上を切り開いて中を見せる */
  s += cam.front(CHIP[1], ix0, ix1, yB, yI, iz1);
  if (ix1 < 0) s += cam.side(CHIP[2], ix1, yB, yI, iz0, iz1);
  s += cam.top('#3d4347', ix0, ix1, yI, iz0, iz1);
  const e = 5;
  s += cam.top('#5b6368', ix0 + rim - e - 2, ix1 - rim + e + 2, yI, iz0 + rim - e - 2, iz1 - rim + e + 2);
  s += cam.top('#1f2a35', ix0 + rim - e, ix1 - rim + e, yI, iz0 + rim - e, iz1 - rim + e);
  s += cam.front('#141b22', ix0 + rim - e, ix1 - rim + e, yW, yI, iz0 + rim - e);
  /* 1 Hz の足にそろえて並べる */
  const xp = cell(STAGES).x + cw / 2;
  for (let x = xp - Math.floor((xp - ix0 - 10) / 44) * 44; x < ix1 - 8; x += 44)
    if (x !== xp) s += cam.front('#aab3b7', x - 3.5, x + 3.5, yB - 1, yB + 9, iz1 + 5);
  /* 段と、段をつなぐ線 */
  const num = wide ? 'ct-bn' : 'ct-bn ct-bnl';
  let st = '',
    w = '';
  for (let i = 0; i <= STAGES; i++) {
    const q = cell(i),
      xc = q.x + cw / 2,
      zz = q.z + zLamp,
      area = (
        [
          [q.x + 2, q.z],
          [q.x + cw - 2, q.z],
          [q.x + cw - 2, q.z + cd],
          [q.x + 2, q.z + cd],
        ] as P2[]
      ).map(([x, z]) => P([x, yW, z])),
      [tx, ty] = P([xc, yW, q.z + zText]);
    let g = '';
    if (i === 0) {
      const [ax, ay] = P([xc - 13, yW, zz]),
        S = cw < 70 ? 0.9 : 1.05,
        xo = ax + 27 * S;
      const io = wide
        ? cam.line('w', yW, [
            [ix0 + rim - e, zz],
            [xc - 13, zz],
          ]) +
          cam.line('w', yW, [
            [ix0 + rim - e, zz + 16],
            [xc + 22, zz + 16],
            [xc + 22, zz],
          ])
        : cam.line('w', yW, [
            [xa[0], iz0 + rim - e],
            [xa[0], zz],
            [xc - 13, zz],
          ]) +
          cam.line('w', yW, [
            [xb[0], iz0 + rim - e],
            [xb[0], zz - 14],
            [xc + 22, zz - 14],
            [xc + 22, zz],
          ]);
      const [dx] = P([xc + 22, yW, zz]);
      g += io;
      g += `<path d="M${rd(ax)} ${rd(ay - 9 * S)}V${rd(ay + 9 * S)}L${rd(ax + 17 * S)} ${rd(ay)}Z" fill="#39495a" stroke="#d6dee3" stroke-width="1.5" stroke-linejoin="round"/><circle cx="${rd(ax + 20 * S)}" cy="${rd(ay)}" r="${rd(2.8 * S)}" fill="#39495a" stroke="#d6dee3" stroke-width="1.4"/>`;
      g += `<g data-l="0"><path class="w" d="M${rd(xo - 4)} ${rd(ay)}H${rd(dx)}"/><circle class="dot" cx="${rd(dx)}" cy="${rd(ay)}" r="2.6"/></g>`;
      g += txt(num, tx, ty + 1, String(F32)) + can;
    } else {
      const [lx, ly] = P([xc, yW, zz]);
      g += lamp(lx, ly, 10, `data-l="${i}"`, 9.4);
      g += txt(i === STAGES ? 'ct-bn ct-bn1' : num, tx, ty + 1, i === STAGES ? '1 Hz' : String(stF(i)));
    }
    st += stage(i, wt, area, g);
    if (i < STAGES) {
      const n = cell(i + 1),
        off = i ? 15 : 24,
        x2 = n.x + cw / 2 - 17;
      if (n.r === q.r)
        w +=
          cam.line('ct-au', yW, [
            [xc + off, zz],
            [x2 - 3, zz],
          ]) + arrow(P([x2, yW, zz]), 0);
      else {
        /* 右端から次の列の左端へ戻る線 */
        const xr = q.x + cw + 1,
          zm = n.z - rg / 2,
          xl = n.x - 1;
        w +=
          cam.line('ct-au', yW, [
            [xc + off, zz],
            [xr, zz],
            [xr, zm],
            [xl, zm],
            [xl, zz + cd + rg],
            [x2 - 3, zz + cd + rg],
          ]) + arrow(P([x2, yW, zz + cd + rg]), 0);
      }
    }
  }
  s += w + st;
  /* 基板の文字 */
  const [lx, ly] = P([ix0 + rim + cw, yB, iz0 - 22]);
  s += txt('ct-bs', lx, ly, 'T フリップフロップ 15 段', 'start');
  const [kx, ky] = wide ? P([body.x0, yB, zl - 33]) : P([body.x1 + 12, yB, body.z + 4]);
  s += txt('ct-bs', kx, ky, '水晶発振', 'start');
  /* カウンタの IC と桁上げ */
  const gap = dw * 0.32,
    colW = dw * 0.7,
    total = 6 * dw + 3 * gap + 2 * colW,
    xs: number[] = [];
  let x = -total / 2;
  for (let k = 0; k < 6; k++) {
    xs.push(x);
    x += dw + (k % 2 === 0 ? gap : k < 5 ? colW : 0);
  }
  const hw = dw * (wide ? 0.44 : 0.5),
    chips: [number, number, string, number[]][] = [
      [xs[0] + dw / 2 - hw, xs[1] + dw / 2 + hw, wide ? '24 進' : '24進', [0, 1]],
      ...([2, 3, 4, 5] as const).map((k): [number, number, string, number[]] => [
        xs[k] + dw / 2 - hw,
        xs[k] + dw / 2 + hw,
        wide ? (k % 2 ? '10 進' : '6 進') : k % 2 ? '10進' : '6進',
        [k],
      ]),
    ];
  /* 1 Hz を秒の 1 の位のカウンタへ */
  const l15 = cell(STAGES),
    xq = l15.x + cw / 2,
    xc5 = xs[5] + dw / 2;
  s += `<g data-ck="">${cam.line('ct-tr', yB, [
    [xq, iz1 + 6],
    [xq, iz1 + 17],
    [xc5, iz1 + 17],
    [xc5, zc0 - 12],
  ])}${arrow(P([xc5, yB, zc0 - 8]), Math.PI / 2)}</g>`;
  s += cam.front('#e2c98a', xq - 3.5, xq + 3.5, yB - 1, yB + 9, iz1 + 5);
  /* 「10進」が IC の幅に収まる大きさ。幅 412 px で 13 px になる */
  const fs = Math.min(13, dw * 0.4);
  for (const [cx0, cx1, name, ks] of chips) {
    /* 表示へ向かう 7 本の線 */
    for (const k of ks)
      for (let j = 0; j < 7; j++) {
        const xx = xs[k] + dw / 2 + ((j - 3) * dw * 0.8) / 7;
        s += cam.line('ct-tr ct-tr7', yB, [
          [xx, zc1],
          [xx, -a],
        ]);
        s += cam.front('#aab3b7', xx - 1.6, xx + 1.6, yB, yB + 7, zc1 + 4);
      }
    s += cam.top('#000', cx0 + 3, cx1 + 5, yB, zc0 + 5, zc1 + 6, 'opacity=".25"');
    s += cam.box(CHIP, cx0, cx1, yB, yB + 11, zc0, zc1);
    const [tx, ty] = P([(cx0 + cx1) / 2, yB + 11, (zc0 + zc1) / 2]);
    s += txt('ct-bc', tx, ty + 4.5, name, 'middle', fs < 13 ? `style="font-size:${rd(fs)}px"` : '');
  }
  for (let j = 0; j < 4; j++) {
    const A = chips[4 - j],
      B = chips[3 - j],
      zy = (zc0 + zc1) / 2;
    /* 狭い画面ではすき間に矢印だけを置く */
    if (wide)
      s +=
        cam.top('#c3cacd', A[0] - 5, A[0], yB + 2, zy - 3.5, zy + 3.5) +
        cam.top('#c3cacd', B[1], B[1] + 5, yB + 2, zy - 3.5, zy + 3.5);
    s += `<g class="ct-cy" data-cy="${j}">${cam.line('w', yB + 2, [
      [A[0] - (wide ? 5 : 1), zy],
      [B[1] + (wide ? 11 : 6), zy],
    ])}${arrow(P([B[1] + (wide ? 5 : 1), yB + 2, zy]), Math.PI, 'ah')}</g>`;
  }
  /* 箱の左右の木 */
  const sl = (v: number): V3 => [0, yT - v * Math.cos(AL), -a + v * Math.sin(AL)];
  for (const [u0, u1] of [
    [X0 - T, X0],
    [X1, X1 + T],
  ] as const) {
    s += cam.top(WOOD[0], u0, u1, yT, zb - T, -a);
    const b = sl(hp + 8);
    s += cam.face('#7a5438', [
      [u0, yT, -a],
      [u1, yT, -a],
      [u1, b[1], b[2]],
      [u0, b[1], b[2]],
    ]);
    for (const f of [0.22, 0.45, 0.7]) {
      const g = u0 + (u1 - u0) * f;
      s += cam.line('ct-gr', yT, [
        [g, zb - T],
        [g + 1.5, (zb - a) / 2],
        [g - 1, -a],
      ]);
      s += `<path class="ct-gr" d="M${[P([g - 1, yT, -a]), P([g + 1, b[1], b[2]])].map((q) => q.map(rd).join(' ')).join('L')}"/>`;
    }
  }
  /* 表示の板 */
  const v0 = sl(0),
    v1 = sl(hp + 8);
  s += cam.face('#3a3134', [
    [X0, v0[1], v0[2] - 5],
    [X1, v0[1], v0[2] - 5],
    [X1, v0[1], v0[2]],
    [X0, v0[1], v0[2]],
  ]);
  s += cam.face('url(#cta-ac)', [
    [X0, v0[1], v0[2]],
    [X1, v0[1], v0[2]],
    [X1, v1[1], v1[2]],
    [X0, v1[1], v1[2]],
  ]);
  const at = (X: number, v: number): P2 => {
    const q = sl(v);
    return P([X, q[1], q[2]]);
  };
  for (let k = 0; k < 6; k++)
    s += `<g transform="${plane(at(xs[k], pad), at(xs[k] + 1, pad), at(xs[k], pad + 1))}">${digit7(0, 0, dw, dh, k)}</g>`;
  for (const k of [1, 3])
    for (const f of [0.32, 0.68]) {
      const [cx, cy] = at(xs[k] + dw + colW / 2, pad + dh * f);
      s += `<circle class="col7" cx="${rd(cx)}" cy="${rd(cy)}" r="${rd(dw * 0.07)}"/>`;
    }
  /* 板に映る光（1 か所だけ） */
  if (wide)
    s += poly(
      [at(X0, 0), at(X0 + inW * 0.2, 0), at(X0 + inW * 0.09, hp + 8), at(X0, hp + 8)],
      '#fff',
      'opacity=".045"',
    );
  const by = at(0, hp + 8)[1];
  const iy = by + (wide ? 25 : 32);
  s += `<text class="lb" x="${rd(W / 2 - 14)}" y="${rd(iy)}" text-anchor="end">この 1 秒の振動回数</text><text class="v" data-in="" x="${rd(W / 2 + 36)}" y="${rd(iy)}" text-anchor="end">1</text><text class="sm" x="${rd(W / 2 + 40)}" y="${rd(iy)}">/ ${F32}</text>`;
  return { s: `<g class="ct-box">${s}</g>`, H: Math.round(iy + (wide ? 16 : 22)) };
}
