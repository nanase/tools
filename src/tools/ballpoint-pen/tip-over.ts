/** 先端の拡大図に重ねる図: インクの中の粒、ゲルの網目、部品の名前、傾きの角度、粘度のグラフ */
import { mulberry32 } from '@lib/num/rng';
import { INKS, type InkKey, mix, shearRate, smooth } from './ink';
import { label } from './label';
import { bore, type Pt, project, type TipView } from './tip-view';
import type { Writing } from './writing';

/** 粒を流す範囲の上の端（ボールの半径を 1 とする） */
const TOP = 8.4;
const INK = '#f2f2ee',
  DIM = '#aab3b8',
  ON = '#f2c230';
interface Grain {
  /** 軸に沿う位置と、チップの幅に対する位置 -1〜1 */
  s: number;
  b: number;
}
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));

export class TipOver {
  private readonly rnd = mulberry32(41);
  private readonly grains: Grain[];

  constructor(private readonly c: CanvasRenderingContext2D) {
    /* 広い所ほど粒が多くなるよう、輪郭の外に出た粒は選び直す */
    this.grains = Array.from({ length: 170 }, () => {
      for (;;) {
        const s = mix(1, TOP, this.rnd()),
          b = (this.rnd() * 2 - 1) * 1.35,
          in_ = bore(s) * 0.93;
        if (Math.abs(b) <= in_) return { s, b: b / in_ };
      }
    });
  }

  /**
   * settled は、上下の向きを替える動きが終わっているか。弧の先（つまむ所）の位置を返す。
   * 下の拡大図がまだないか使えないとき（bare）は、粘度のグラフだけを描く
   */
  draw(w: Writing, view: TipView, size: Pt, dt: number, settled: boolean, bare: boolean): Pt {
    const { c } = this,
      [W, H] = size,
      big = W > 480,
      r = w.radius,
      at = project(view, W, H),
      A: Pt = [Math.cos(w.tilt), Math.sin(w.tilt)],
      B: Pt = [-A[1], A[0]],
      /** 軸に沿う位置 s・それと直角の位置 b の点 */
      on = (s: number, b: number): Pt => at((A[0] * s + B[0] * b) * r, r + (A[1] * s + B[1] * b) * r, 0);
    c.clearRect(0, 0, W, H);
    if (!bare) this.flow(w, on, r * view.px, dt);
    const side = w.up ? -1 : 1,
      [ox, oy] = at(0, r, 0),
      len = big ? 212 : 150,
      end: Pt = [ox + side * len * Math.cos(w.tilt), oy - side * len * Math.sin(w.tilt)];
    if (settled && !bare) {
      this.angle(w.tilt, side, [ox, oy], len);
      this.names(w, on, at(0, r, r), size, big);
    }
    this.graph(w, view.roll > 1.5, size, big);
    return end;
  }

  private flow(w: Writing, on: (s: number, b: number) => Pt, unit: number, dt: number): void {
    const { c } = this,
      gel = w.ink === 'gel',
      eta = INKS[w.ink].eta(shearRate(w.v)),
      firm = gel ? clamp((Math.log10(eta) - 1.2) / 2.6) : 0,
      speed = Math.min(w.v, 40) * 0.012 * (w.up ? 0.3 : 1),
      pts: { p: Pt; k: number }[] = [];
    for (const g of this.grains) {
      g.s -= (dt * speed * 1.35) / bore(g.s);
      if (g.s < 1) {
        g.s = TOP;
        g.b = this.rnd() * 2 - 1;
      }
      if (g.s < -0.2 + w.air * 2.1) continue;
      /* 網目はボールの周りだけでほどける */
      pts.push({ p: on(g.s, bore(g.s) * 0.93 * g.b), k: mix(firm, gel ? 1 : 0, smooth(0.9, 2.2, g.s)) });
    }
    if (gel) {
      c.strokeStyle = 'rgb(190 215 255)';
      c.lineWidth = 1;
      pts.forEach((a, i) => {
        for (const b of pts.slice(i + 1)) {
          const k = Math.min(a.k, b.k);
          if (k < 0.05 || Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) >= unit * 0.5) continue;
          c.globalAlpha = 0.55 * k;
          c.beginPath();
          c.moveTo(...a.p);
          c.lineTo(...b.p);
          c.stroke();
        }
      });
      c.globalAlpha = 1;
    }
    c.fillStyle = 'rgb(200 222 255/.8)';
    for (const { p } of pts) {
      c.beginPath();
      c.arc(p[0], p[1], 1.5, 0, 7);
      c.fill();
    }
  }

  private names(w: Writing, on: (s: number, b: number) => Pt, ball: Pt, [W, H]: Pt, big: boolean): void {
    const { c } = this,
      o = { align: 'center', size: 12.5 } as const;
    label(c, 'ボール', ...ball, o);
    const tip = on(big ? 3.5 : 3.3, -2.15);
    label(c, 'チップ', clamp(tip[0], 30, W - 30), tip[1], o);
    const ink = on(((big ? 4.7 : 3.95) * 0.35) / Math.max(0.35, w.radius), 0);
    label(
      c,
      w.ink === 'gel' ? 'ゲルの網目（模式図）' : 'インク',
      clamp(ink[0], 72, W - 72),
      clamp(ink[1], big ? 14 : 46, H - 14),
      o,
    );
    if (!w.up) return;
    /* 図の上下を逆にしているので、重力の向きを示す */
    const x = W - 30,
      y = big ? 62 : 52;
    c.save();
    c.strokeStyle = c.fillStyle = INK;
    c.lineWidth = 2.6;
    c.shadowColor = '#000';
    c.shadowBlur = 5;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, y + 30);
    c.stroke();
    c.beginPath();
    c.moveTo(x, y + 42);
    c.lineTo(x - 7, y + 28);
    c.lineTo(x + 7, y + 28);
    c.fill();
    c.restore();
    label(c, '重力', x - 12, y + 18, { align: 'right', size: 12.5 });
  }

  private angle(tilt: number, side: 1 | -1, [x, y]: Pt, r: number): void {
    const { c } = this,
      from = side > 0 ? 0 : Math.PI,
      m = Math.min(tilt * 0.5, 0.5);
    c.save();
    c.shadowColor = '#000';
    c.shadowBlur = 4;
    c.strokeStyle = INK;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, r, from, from - tilt, true);
    c.stroke();
    c.setLineDash([3, 4]);
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(x + side * r * 0.45, y);
    c.lineTo(x + side * (r + 8), y);
    c.stroke();
    c.restore();
    label(
      c,
      `傾き ${Math.round((tilt * 180) / Math.PI)}°`,
      x + side * (r - 10) * Math.cos(m),
      y - side * (r - 10) * Math.sin(m),
      { align: side > 0 ? 'right' : 'left', weight: 700 },
    );
  }

  /** せん断速度と粘度。どちらも対数の目盛り */
  private graph(w: Writing, flip: boolean, [W, H]: Pt, big: boolean): void {
    const { c } = this,
      gw = big ? 204 : 166,
      gh = big ? 138 : 112,
      x = flip ? W - gw - 12 : 12,
      y = flip ? H - gh - (big ? 52 : 12) : 12,
      left = big ? 50 : 44,
      X = (g: number): number => x + left + (Math.log10(g) / 4) * (gw - left - 14),
      Y = (e: number): number => y + gh - 22 - (Math.log10(e) / 4.6) * (gh - 48),
      flat = { edge: 'transparent' } as const,
      small = { ...flat, size: 10.5, color: DIM } as const;
    c.fillStyle = 'rgb(10 12 14/.80)';
    c.beginPath();
    c.roundRect(x, y, gw, gh, 6);
    c.fill();
    label(c, '粘度 [mPa·s]', x + 9, y + 13, { ...flat, size: 11.5 });
    c.strokeStyle = '#2b3237';
    c.lineWidth = 1;
    for (const e of [1, 100, 10000]) {
      c.beginPath();
      c.moveTo(X(1), Y(e));
      c.lineTo(X(10000), Y(e));
      c.stroke();
      label(c, String(e), x + left - 6, Y(e), { ...small, align: 'right' });
    }
    label(c, '止まる', X(1), y + gh - 10, small);
    label(c, '速く書く', X(10000) + 4, y + gh - 10, { ...small, align: 'right' });
    const spot: Readonly<Record<InkKey, readonly [number, number, number]>> = {
      /* 名前を置くせん断速度・線の高さを読むせん断速度・線からのずれ */
      oil: [1100, 1, 9],
      gel: big ? [130, 130, -8] : [70, 70, -8],
      water: [2, 1, -8],
    };
    for (const key of ['oil', 'gel', 'water'] as const) {
      const { name, eta } = INKS[key],
        on = key === w.ink,
        [gx, ge, dy] = spot[key];
      c.strokeStyle = on ? ON : '#5a646d';
      c.lineWidth = on ? 2.2 : 1.3;
      c.beginPath();
      for (let i = 0; i <= 20; i++) c.lineTo(X(10 ** (i / 5)), Y(eta(10 ** (i / 5))));
      c.stroke();
      label(c, name, X(gx), Y(eta(ge)) + dy, { ...flat, size: 11, color: on ? ON : '#9aa4aa' });
    }
    const now = clamp(shearRate(w.v), 1, 10000);
    c.fillStyle = '#ff8a4c';
    c.beginPath();
    c.arc(X(now), Y(INKS[w.ink].eta(now)), 4.5, 0, 7);
    c.fill();
  }
}
