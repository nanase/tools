/** エネルギー準位の図。横は層の図と同じ並びで、縦がエネルギー */
import { line, text } from '@lib/gfx/figure-marks';
import { mix } from '@lib/num/mix';
import type { Area, Pt, Spot } from '@lib/ui/figure-notes';
import { Cell, inkOf } from './cell';
import { EML, ETL, HTL } from './device';
import { ball, css, EL, fill, type G, glow, HO, photon } from './draw';
import { LIGHT, type P2, type RGB } from './pixel';
import type { Space } from './space';

const { lo: LO, e0: E0, e1: E1, hi: HI } = Cell.EDGE;
/** 電極の線を描く高さ [eV]。計算の値（device.ts）とは、線が重ならないようにわずかに変えてある */
const PLATE = { anode: -5.4, cathode: -2.75 } as const;
/** 発光材料の準位を描く深さ [eV]。電子の側は、計算の 2.9 では発光層の線と重なって見えない */
const DYE = { e: 2.99, h: 5.7 } as const;
/** 図の上と下の端 [eV]。上は、電圧で傾いた分だけ広げる */
const TOP = -1.5;
const BOTTOM = -7;

/** a は濃さ。named は「解説」を表示しているか（電極の名前を解説のボタンに替える） */
export function drawLevels(
  g: G,
  sp: Space,
  { w, h, a, A, named }: { w: number; h: number; a: number; A: Area; named: boolean },
): Spot[] {
  const { cell, tall, dir: D } = sp;
  const { hop, full } = cell;
  const spots: Spot[] = [];
  const phone = cell.kind === 'phone';
  const col = LIGHT[cell.lamp];
  const own = phone ? col : LIGHT.w;
  const [xa, xb] = [A.x + (tall ? 58 : 130), A.x + A.w - (tall ? 54 : 130)];
  const [y0, y1] = [A.y + (tall ? 92 : 104), A.y + A.h - (tall ? 58 : 60)];
  /** 層の段の数の合計と、全体にかかる電圧による差 [eV] */
  const tot = HTL.n * cell.open.htl + EML.n + ETL.n * cell.open.etl;
  const F = hop.field * hop.nz;
  const hi = TOP + Math.max(0, F) * 1.02;
  const Y = (e: number): number => y0 + ((hi - e) / (hi - BOTTOM)) * (y1 - y0);
  const X = (q: number): number => xa + ((D * cell.deep(q) + tot / 2) / tot) * (xb - xa);
  const tilt = (q: number): number => (F * (cell.deep(q) + tot / 2)) / tot;
  /** 段 q の、準位 −e の点 */
  const P = (q: number, e: number): P2 => [X(q), Y(-e + tilt(q))];

  g.globalAlpha = a;
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#0f1822');
  bg.addColorStop(1, '#070b10');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  /* 層ごとの準位 */
  for (const [L, a0, a1, c] of [
    [HTL, LO, E0, [0.5, 0.22, 0.07]],
    [EML, E0, E1, [0.16, 0.17, 0.2].map((n, i) => n + own[i] * 0.35 * cell.bright)],
    [ETL, E1, HI, [0.05, 0.3, 0.46]],
  ] as const) {
    const o = L.id === 'eml' ? 1 : cell.open[L.id];
    if (o < 0.03) continue;
    const q: P2[] = [P(a0, L.e), P(a1, L.e), P(a1, L.h), P(a0, L.h)];
    g.globalAlpha = a * o;
    fill(g, q, css(c, 0.34));
    line(g, [q[0], q[1]], EL, 2.6);
    line(g, [q[3], q[2]], HO, 2.6);
    if (L.id === 'eml') {
      const half = (a0 + a1) / 2;
      const dyes: [number, number, RGB][] = phone
        ? [[a0, a1, col]]
        : [
            [a0, half, inkOf('b')],
            [half, a1, inkOf('y')],
          ];
      for (const e of [DYE.e, DYE.h])
        for (const [m, n, k] of dyes) {
          const [p0, p1] = [P(m, e), P(n, e)];
          line(
            g,
            [
              [p0[0] + 3 * D, p0[1]],
              [p1[0] - 3 * D, p1[1]],
            ],
            css(k, 0.95),
            1.8,
            [5, 4],
          );
        }
    }
    if (a > 0.98 && o > 0.98) {
      const x = (q[0][0] + q[1][0]) / 2;
      const y = (q[2][1] + q[3][1]) / 2;
      const dot: Pt = [x, (q[0][1] + q[2][1]) / 2];
      spots.push({ id: L.id, at: [x, y + 42], to: [x, y + 3], dot, always: true, shape: q });
    }
  }

  /* 電極 */
  const wide = tall ? 40 : 76;
  for (const [id, s, e, c, left] of [
    ['anode', '陽極', PLATE.anode, HO, D > 0],
    ['cathode', '陰極', PLATE.cathode + F, EL, D < 0],
  ] as const) {
    const x = left ? xa - wide - 6 : xb + 6;
    const y = Y(e);
    const q = g.createLinearGradient(0, y, 0, y + 46);
    q.addColorStop(0, c);
    q.addColorStop(1, 'rgb(0 0 0/0)');
    g.globalAlpha = a * 0.5;
    g.fillStyle = q;
    g.fillRect(x, y, wide, 46);
    g.globalAlpha = a;
    line(
      g,
      [
        [x, y],
        [x + wide, y],
      ],
      c,
      3,
    );
    const m = x + wide / 2;
    if (!named) text(g, s, m, y - 14, 13);
    spots.push({
      id,
      at: named ? [m, y - 34] : undefined,
      to: [m, y],
      shape: [
        [x, y - 24],
        [x + wide, y - 24],
        [x + wide, y + 14],
        [x, y + 14],
      ],
    });
  }

  /* 縦の軸 */
  const [ax, ay, len] = [A.x + (tall ? 16 : 26), y1 + (tall ? 8 : -10), tall ? 42 : 70];
  line(
    g,
    [
      [ax, ay],
      [ax, ay - len],
    ],
    '#8e9aa4',
    1.5,
  );
  line(
    g,
    [
      [ax - 5, ay - len + 8],
      [ax, ay - len],
      [ax + 5, ay - len + 8],
    ],
    '#8e9aa4',
    1.5,
  );
  text(g, '電子のエネルギー', ax - 6, ay + 16, 12, 'left', '#b9c4cc');

  /* 電子・正孔・励起子と、光った瞬間 */
  const r = tall ? 4.6 : 6.4;
  /** 分子 f（full の番号）にいる電子か正孔の位置 */
  const on = (f: number, q: 1 | -1): P2 => {
    const L = full.o.layers[full.lay[f]];
    const dye = full.dope[f];
    const e = q < 0 ? (dye ? DYE.e : L.e) : dye ? DYE.h : L.h;
    const [x, y] = P(full.pos[f * 3 + 2] + 0.5, e);
    return [x, y + (q < 0 ? -7 : 7)];
  };
  /** 電極から入ってくるときの始まり */
  const door = (q: 1 | -1): P2 =>
    q < 0 ? [X(HI) + 14 * D, Y(PLATE.cathode + F) - 7] : [X(LO) - 14 * D, Y(PLATE.anode) + 7];
  for (const c of hop.cs) {
    const b = on(cell.toFull(c.s), c.q);
    const p = c.from >= 0 ? on(cell.toFull(c.from), c.q) : door(c.q);
    ball(g, mix(p[0], b[0], c.t), mix(p[1], b[1], c.t), r, c.q, a);
  }
  for (const x of hop.xs) {
    const f = cell.toFull(x.s);
    const [p, q] = [on(f, -1), on(f, 1)];
    line(g, [p, q], '#fff', 1.6, [3, 4]);
    ball(g, ...p, r, -1, a);
    ball(g, ...q, r, 1, a);
  }
  for (const { s, t } of cell.flash) {
    const [p, q] = [on(s, -1), on(s, 1)];
    const m = (p[1] + q[1]) / 2;
    const c = inkOf(cell.dyeOf(s));
    glow(g, p[0], m, 46, c, 1 - t);
    ball(g, p[0], mix(p[1], m, Math.min(1, t * 3)), r, -1, Math.max(0, 1 - t * 3));
    photon(g, p[0] + t * (tall ? 150 : 330), m - 6 * Math.sin(t * 30), 1, 0, 26, c, 1 - t * t, 1.1);
  }

  /* 凡例 */
  const lx = A.x + (tall ? 104 : 124);
  for (const [i, [c, s, dash]] of (
    [
      [EL, '電子が通る準位（LUMO）', []],
      [HO, '正孔が通る準位（HOMO）', []],
      [css(own), '発光材料の準位', [5, 4]],
    ] as const
  ).entries()) {
    const y = 18 + i * (tall ? 19 : 22);
    g.globalAlpha = a;
    line(
      g,
      [
        [lx, y],
        [lx + 24, y],
      ],
      c,
      2.6,
      dash,
    );
    text(g, s, lx + 32, y, tall ? 12.5 : 13.5, 'left');
  }
  g.globalAlpha = 1;
  return spots;
}
