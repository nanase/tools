/** 平面のバンド図。粒の動きは carriers.ts を立体の図と共有し、奥行きを段からの浮き上がりに読み替える */
import { clamp } from '@lib/num/clamp';
import { type Carrier, type Carriers, dropAt, PHOTON_REACH, PHOTON_SPEED } from './carriers';
import { arrow, disc, type G, label, line, open, STAGE, shine, streak } from './draw';
import { axis, type EnergyState, gapText } from './energy-solid';
import { css, glowColor } from './kinds';
import { HALF_X, HALF_Z, type Land, lower, RAMP, upper, WELL } from './land';

const BALL = 6;
/** 線を引く位置。坂は細かく刻む */
const XS: readonly number[] = [
  -HALF_X,
  ...[-1, 1].flatMap((s) => {
    const ramp = Array.from({ length: 41 }, (_, n) => s * (WELL + 1e-4 + (RAMP * n) / 40));
    return s < 0 ? [...ramp.reverse(), -WELL] : [WELL, ...ramp];
  }),
  HALF_X,
];

export class EnergyFlat {
  constructor(private readonly cv: HTMLCanvasElement) {}

  draw(c: Carriers, s: EnergyState): void {
    const o = open(this.cv);
    if (!o) return;
    const { g, w, h } = o,
      l = c.land(s.kind),
      narrow = w < 560,
      sx = w / (2 * HALF_X),
      sy = (h - 190) / 7.25,
      X = (x: number): number => w / 2 + x * sx,
      Y = (y: number): number => h * 0.55 - y * sy,
      color = glowColor(s.kind),
      tint = (a: number): string => css(color, a);
    g.clearRect(0, 0, w, h);
    /* p 型と n 型の地の色と、発光層の光 */
    g.fillStyle = 'rgb(255 179 107 / .05)';
    g.fillRect(0, 0, X(-WELL), h);
    g.fillStyle = 'rgb(98 208 234 / .05)';
    g.fillRect(X(WELL), 0, w - X(WELL), h);
    const q = g.createLinearGradient(X(-WELL), 0, X(WELL), 0);
    q.addColorStop(0, tint(0));
    q.addColorStop(0.5, tint(1));
    q.addColorStop(1, tint(0));
    g.globalAlpha = 0.06 + 0.24 * Math.min(1, s.lit);
    g.fillStyle = q;
    g.fillRect(X(-WELL), Y(upper(l, 0)), X(WELL) - X(-WELL), Y(lower(l, 0)) - Y(upper(l, 0)));
    this.levels(g, l, X, Y, h);
    g.globalAlpha = s.broken ? 0.35 : 1;
    for (const e of c.electrons) electron(g, X(e.q), Y(e.y) - lift(e));
    for (const p of c.holes) hole(g, X(-p.q), Y(p.y) + lift(p));
    g.globalAlpha = 1;
    g.save();
    g.globalCompositeOperation = 'lighter';
    this.photons(g, c, s, X, Y, Math.min(sx, sy) * 0.72, tint);
    g.restore();
    for (const d of c.drops) {
      const [x, y] = dropAt(d, l),
        u = d.t * d.t,
        top = Y(upper(l, 0)) - 9,
        at = Y(y) - 9 + 18 * u;
      hole(g, X(d.x1), Y(lower(l, 0)) + 9);
      streak(g, [X(x), top], [X(x), at], 3, (a) => `rgb(98 208 234 / ${a})`, 0.6);
      electron(g, X(x), at);
    }
    this.words(g, l, s, X, Y, w, h, narrow);
  }
  private levels(g: G, l: Land, X: (x: number) => number, Y: (y: number) => number, h: number): void {
    const path = (f: (l: Land, x: number) => number): Path2D => {
        const p = new Path2D();
        for (const x of XS) p.lineTo(X(x), Y(f(l, x)));
        return p;
      },
      low = path(lower),
      fill = new Path2D(low);
    fill.lineTo(X(HALF_X), h);
    fill.lineTo(0, h);
    fill.closePath();
    g.globalAlpha = 1;
    g.fillStyle = 'rgb(120 140 155 / .13)';
    g.fill(fill);
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.strokeStyle = STAGE.electron;
    g.stroke(path(upper));
    g.strokeStyle = STAGE.hole;
    g.stroke(low);
  }
  /** 光の粒。長さ 1 を k px にする */
  private photons(
    g: G,
    c: Carriers,
    { kind }: EnergyState,
    X: (x: number) => number,
    Y: (y: number) => number,
    k: number,
    tint: (a: number) => string,
  ): void {
    const calm = c.fade,
      vis = calm * (kind.visible ? 1 : 0.75),
      many = 0.45 + 0.55 / (1 + c.photons.length * 0.05);
    for (const p of c.photons) {
      const x = X(p.x),
        y = Y(p.y - 0.2) + 9,
        flat = Math.hypot(p.u, p.v) || 1,
        [u, v] = [p.u / flat, -p.v / flat],
        born = Math.max(0, 1 - p.t * 4) * many;
      shine(g, x, y, 44, tint, born * vis);
      if (kind.visible) shine(g, x, y, 16, (a) => `rgb(255 255 255 / ${a})`, born * calm);
      const far = p.t * PHOTON_SPEED,
        alpha = vis * clamp(1 - far / PHOTON_REACH, 0, 1),
        d = far * k,
        back = Math.max(0, d - 42);
      if (alpha <= 0) continue;
      streak(g, [x + u * back, y + v * back], [x + u * d, y + v * d], 4, tint, alpha);
      shine(g, x + u * d, y + v * d, 26, tint, alpha);
      g.globalAlpha = alpha;
      g.fillStyle = kind.visible ? '#fff' : tint(1);
      disc(g, x + u * d, y + v * d, 3.4);
      g.fill();
      g.globalAlpha = 1;
    }
  }
  private words(
    g: G,
    l: Land,
    s: EnergyState,
    X: (x: number) => number,
    Y: (y: number) => number,
    w: number,
    h: number,
    narrow: boolean,
  ): void {
    const a = Y(upper(l, 0)),
      b = Y(lower(l, 0)),
      x = X(WELL) - (narrow ? 6 : 10),
      size = narrow ? 12 : 14,
      halo = STAGE.back;
    g.strokeStyle = STAGE.ink;
    g.lineWidth = 1.5;
    arrow(g, x, b, a, true);
    gapText(g, s.kind, X(WELL) + 6, (a + b) / 2, narrow);
    axis(g, 20, Y(upper(l, -HALF_X)) - 42, narrow);
    for (const [name, at, color] of [
      ['p 型', -(HALF_X + WELL) / 2, STAGE.hole],
      ['発光層', 0, STAGE.ink],
      ['n 型', (HALF_X + WELL) / 2, STAGE.electron],
    ] as const)
      label(g, name, X(at), h - 16, { size: size + 1, bold: true, color, align: 'center' });
    label(g, '電子', w - 14, Y(upper(l, HALF_X)) + 22, {
      size,
      bold: true,
      color: STAGE.electron,
      align: 'right',
      halo,
    });
    label(g, '正孔', 14, Y(lower(l, -HALF_X)) - 12, { size, bold: true, color: STAGE.hole, halo });
  }
}
/** 段からの浮き上がり [px]。動いていく粒は段に沿わせる */
const lift = (c: Carrier): number =>
  9 + (c.mode === 'drift' ? 22 * clamp((c.z + HALF_Z) / (2 * HALF_Z), 0, 1) ** 2 : 0);
function electron(g: G, x: number, y: number): void {
  g.fillStyle = STAGE.electron;
  disc(g, x, y, BALL);
  g.fill();
  g.strokeStyle = STAGE.back;
  g.lineCap = 'round';
  g.lineWidth = 1.6;
  line(g, [x - 2.8, y], [x + 2.8, y]);
}
function hole(g: G, x: number, y: number): void {
  g.fillStyle = STAGE.back;
  g.strokeStyle = STAGE.hole;
  g.lineWidth = 2;
  disc(g, x, y, BALL);
  g.fill();
  g.stroke();
  g.lineCap = 'round';
  g.lineWidth = 1.4;
  line(g, [x - 2.6, y], [x + 2.6, y]);
  line(g, [x, y - 2.6], [x, y + 2.6]);
}
