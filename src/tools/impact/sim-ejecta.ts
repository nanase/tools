/** 文献の式で決める細かい噴出物。放出の位置を体積 ∝ x³ から選び、速度と放出の時刻を求める */
import { ejectaSpeed } from './model';
import type { Body } from './sim-body';
import type { SimParams } from './types';

export interface Ejecta {
  /** 放出の位置（衝突点から地表に沿った道のり。進む側が正） [m] */
  s: number;
  /** 地表に沿った速さと、上向きの速さ [m/s] */
  vt: number;
  vr: number;
  /** 放出の時刻 [s] */
  t: number;
  /** 色を借りる粒子 */
  q: number;
  /** 温度（0–255） */
  hot: number;
}

/** 噴出物を放出の順に並べて返す */
export function lawEjecta(p: SimParams, body: Body): Ejecta[] {
  const { D, g, v, R } = p,
    { T, dx, n, py, band, rnd, th, cth, Tg } = body,
    { law, a: a0, Rc, n: NF } = p.ej,
    U = v * Math.sin(th),
    xEnd = Math.min(law.n2 * Rc * 0.97, 0.8 * Math.PI * R),
    xBeg = Math.min(1.2 * a0, xEnd * 0.5),
    pUp = 0.5 * Math.min(1, (p.thetaDeg / 30) ** 1.2) * (1 - 0.3 * cth),
    /* x までに要する時間の表（dx/dt = v(x) を積分し、掘削の時間に合わせる） */
    NT = 200,
    tTab = new Float64Array(NT + 1);
  for (let i = 0; i < NT; i++) {
    const xa = xBeg + ((i + 0.5) / NT) * (xEnd - xBeg);
    tTab[i + 1] = tTab[i] + (xEnd - xBeg) / NT / Math.max(ejectaSpeed(law, xa, Rc, g), 1);
  }
  const tScale = (0.6 * Tg) / tTab[NT],
    list: Ejecta[] = [];
  for (let k = 0; k < NF; k++) {
    const x = Math.cbrt(xBeg ** 3 + rnd() * (xEnd ** 3 - xBeg ** 3)),
      vv = Math.min(0.6 * U, ejectaSpeed(law, x, Rc, g)),
      side = rnd() < pUp ? -1 : 1,
      speed = vv * (1 + side * 0.35 * cth) * (0.85 + rnd() * 0.3),
      ang = (45 - side * 12 * cth + (rnd() - 0.5) * 16) * (Math.PI / 180),
      /* 放出の速さに応じた衝撃の熱を持つ */
      Tgain = (1.5 * speed * speed) / 2 / T.cv,
      ti = Math.min(NT, Math.max(0, Math.round(((x - xBeg) / (xEnd - xBeg)) * NT)));
    list.push({
      s: side * x + 0.05 * D * cth,
      vt: side * speed * Math.cos(ang),
      vr: speed * Math.sin(ang),
      t: tTab[ti] * tScale,
      q: Math.floor(rnd() * n),
      hot: Math.min(255, (Math.min(Tgain, 3500) / 4000) * 255),
    });
  }
  list.sort((a, b) => a.t - b.t);
  /* 色は、放出の位置に応じた深さより浅い粒子から借りる（衝突体の粒子は避ける） */
  for (const e of list)
    for (let tries = 0; tries < 40 && (band[e.q] === 8 || py[e.q] < -Math.max(0.12 * Math.abs(e.s), 2 * dx)); tries++)
      e.q = Math.floor(rnd() * n);
  return list;
}
