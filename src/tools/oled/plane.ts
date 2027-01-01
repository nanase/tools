/** 画素と層の間の図。画素の面を横へ倒しながら、断面の薄い膜へ近づく（z = 1〜1.9） */
import { clamp } from '@lib/num/clamp';
import { mix, smooth } from '@lib/num/mix';
import { Cell } from './cell';
import { css, fill, type G, glow } from './draw';
import { cut, FAINT, LIGHT, type Lit, type P2, subOf } from './pixel';
import type { Space } from './space';

const { lo: LO, e0: E0, e1: E1, hi: HI } = Cell.EDGE;
/** 膜の断面の色。スマートフォンの陽極は光を反射する金属、テレビの陽極は透明 */
const FILM = {
  anode: { phone: [0.4, 0.44, 0.5], tv: [0.5, 0.3, 0.17] },
  htl: [0.3, 0.13, 0.05],
  etl: [0.03, 0.17, 0.28],
  cathode: [0.45, 0.5, 0.56],
} as const;
const center = (p: readonly P2[]): P2 => [
  p.reduce((a, q) => a + q[0] / p.length, 0),
  p.reduce((a, q) => a + q[1] / p.length, 0),
];

/** lamps はまわりの副画素、level は画面の明るさ（輸送層を外した影響も含む） */
export function drawPlane(g: G, sp: Space, lamps: readonly Lit[], level: number, w: number, h: number): void {
  const { z, vis, scale, tall, cell } = sp;
  const t = clamp((z - 1.1) / 0.9, 0, 1);
  const show = smooth(1, 1.07, z) * (1 - smooth(1.74, 1.93, z));
  if (show <= 0) return;
  const phone = cell.kind === 'phone';
  const P = sp.pitch;
  const mid = subOf(cell.kind, cell.lamp).at;
  /** 画素の図の点（単位は 1 画素の幅）を、立体の (v, k) にする */
  const flat = ([x, y]: P2): P2 =>
    tall ? [(x - mid[0]) * P, (y - mid[1]) * P] : [-(y - mid[1]) * P, -(x - mid[0]) * P];
  /** 膜の表と裏までの、真ん中からの距離 */
  const skin = Math.max(Math.abs(cell.deep(LO) - 0.7), Math.abs(cell.deep(HI) - 0.3)) * sp.unit;
  const far = Math.min(7 * P, vis * 60);
  const side = Math.min(6 * P, vis * 4);
  const thick = Math.min((phone ? 0.3 : 0.55) * P, vis * 4);
  const body = show * smooth(0.04, 0.2, t);
  /** 高さ u の、画面に平行な面 */
  const sheetAt = (u: number, p: readonly P2[]): P2[] => sp.on(p.map(([v, k]) => sp.at(u, v, k)));
  /** 切り口の、u が a〜b・v が v0〜v1 の面 */
  const section = (a: number, b: number, v0 = -side, v1 = side): P2[] =>
    sp.on([sp.at(a, v0, 0), sp.at(b, v0, 0), sp.at(b, v1, 0), sp.at(a, v1, 0)]);
  const plate: P2[] = [
    [-side, -far],
    [side, -far],
    [side, 0],
    [-side, 0],
  ];

  g.globalAlpha = body;
  if (phone) {
    /* 基板の切り口。まわりより少しだけ明るくして、厚みのある板だと分かるようにする */
    fill(g, section(-thick - skin, -skin), css([0.036, 0.052, 0.068]), css([0.2, 0.26, 0.32], 0.6));
    fill(g, sheetAt(skin, plate), css([0.008, 0.011, 0.015], 0.96));
  } else fill(g, sheetAt(skin, plate), css([0.012, 0.016, 0.02], 0.9));

  const keep = show * (1 - smooth(0.03, 0.2, t));
  const sheet = show * smooth(0.1, 0.35, t) * (1 - smooth(0.34, 0.62, t));
  const near = (p: readonly P2[]): number => Math.min(...p.map((r) => r[1]));
  const order = lamps
    .filter((q) => Math.abs(q.at[0]) < 5.5 && Math.abs(q.at[1]) < 5.5)
    .map((q) => ({ q, p: q.poly.map(flat) }))
    .sort((a, b) => near(a.p) - near(b.p));
  for (const { q, p } of order) {
    const v = q.v * level;
    const c = LIGHT[q.k];
    const mine = Math.abs(q.at[0] - mid[0]) + Math.abs(q.at[1] - mid[1]) < 0.01;
    const seen = mine ? 1 : 1 - smooth(0.4, 0.55, t);
    if (!seen) continue;
    /* 切り口より奥の部分と、切り取られて消えていく手前の部分 */
    const back = t < 0.03 ? p : cut(p, (r) => -r[1]);
    const front = t < 0.03 ? [] : cut(p, (r) => r[1]);
    const dim = mix(1, 0.2, smooth(0.25, 0.5, t));
    const tone = css(c.map((x) => 0.004 + 0.02 * v + x * (0.03 + 1.15 * v) * dim));
    g.globalAlpha = show * seen;
    if (back.length > 2) fill(g, sheetAt(skin, back), tone);
    if (keep > 0 && front.length > 2 && front.every((r) => r[1] < vis * 1.6)) {
      g.globalAlpha = keep;
      fill(g, sheetAt(skin, front), tone);
    }
    if (v < FAINT) continue;
    const area = sheetAt(skin, back.length > 2 ? back : p);
    if (area.length > 2 && (back.length > 2 || keep > 0)) {
      g.globalAlpha = back.length > 2 ? show : keep;
      const a = 0.42 * v ** 0.6 * (1 - smooth(0.4, 0.6, t));
      glow(g, ...center(area), Math.min(400, scale * P * 0.5), c, a);
    }
    if (sheet > 0.01 && back.length > 2 && mine) {
      /* 面から立ち上る光。薄い面を重ねて描く */
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (let i = 1; i <= 40; i++) {
        g.globalAlpha = sheet * 0.035 * v ** 0.6 * (1 - i / 41);
        fill(g, sheetAt(skin + (0.75 * P * i) / 40, back), css(c));
      }
      g.restore();
    }
    const x = p.flatMap((a, i) => {
      const b = p[(i + 1) % p.length];
      return a[1] * b[1] < 0 ? [mix(a[0], b[0], a[1] / (a[1] - b[1]))] : [];
    });
    if (x.length < 2 || t < 0.2) continue;
    const v0 = clamp(Math.min(...x), -side, side);
    const v1 = clamp(Math.max(...x), -side, side);
    /* 切り口から出る光 */
    const [a0, b0] = [sp.px(sp.at(skin, v0, 0)), sp.px(sp.at(skin, v1, 0))];
    const L = tall ? h * 0.5 : w * 0.42;
    const out = ([px, py]: P2): P2 => (tall ? [px, py - L] : [px + L, py]);
    const gr = tall ? g.createLinearGradient(0, a0[1], 0, a0[1] - L) : g.createLinearGradient(a0[0], 0, a0[0] + L, 0);
    gr.addColorStop(0, css(c, 0.8));
    gr.addColorStop(0.35, css(c, 0.26));
    gr.addColorStop(1, css(c, 0));
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = show * smooth(0.25, 0.5, t) * v ** 0.5;
    fill(g, [a0, b0, out(b0), out(a0)], gr);
    g.restore();
    /* 切り口に見える発光層 */
    g.globalAlpha = show * smooth(0.2, 0.36, t);
    const own = phone ? c : LIGHT.w;
    fill(
      g,
      section(sp.deep(E0) - 0.5 * sp.unit * sp.dir, sp.deep(E1) - 0.5 * sp.unit * sp.dir, v0, v1),
      css(own.map((n) => 0.06 + n * (0.1 + 0.9 * v ** 0.6))),
    );
  }

  /* 膜の断面。実際の厚さで描くので、拡大するまでは 1 本の線に見える */
  const strip = (a: number, b: number, c: readonly number[]): void => {
    g.globalAlpha = show * smooth(0.2, 0.36, t);
    fill(g, section(a * sp.dir * sp.unit, b * sp.dir * sp.unit), css(c));
  };
  const [d0, d1] = [cell.deep(LO), cell.deep(HI)];
  strip(d0 - 1.6, d0 - 0.5, FILM.anode[cell.kind]);
  strip(d0 - 0.5, cell.deep(E0) - 0.5, FILM.htl);
  strip(cell.deep(E1) - 0.5, d1 - 0.4, FILM.etl);
  strip(d1 - 0.4, d1 + (phone ? 0.2 : 1.6), FILM.cathode);
  if (!phone) {
    /* 光の出口のガラス */
    const rim = [0.4, 0.55, 0.65];
    g.globalAlpha = body;
    fill(g, section(skin * 1.1, skin * 1.1 + thick), css([0.2, 0.3, 0.38], 0.16), css(rim, 0.45));
    fill(g, sheetAt(skin * 1.1 + thick, plate), css([0.3, 0.42, 0.5], 0.06), css(rim, 0.25));
  }
  g.globalAlpha = 1;
}
