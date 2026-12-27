/** 立体のバンド図。段と粒は energy-gl.ts が描き、光の粒と文字をその上に重ねる */
import { pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import type { Pose } from '@lib/ui/turn';
import { type Carriers, dropAt, PHOTON_REACH, PHOTON_SPEED } from './carriers';
import { arrow, disc, type G, label, open, STAGE, shine, streak } from './draw';
import { EnergyGL } from './energy-gl';
import { css, glowColor, type Kind, linear, photonEnergy } from './kinds';
import { HALF_X, HALF_Z, type Land, lower, upper, WELL } from './land';

export interface EnergyState {
  kind: Kind;
  broken: boolean;
  /** 光の強さ。0 で消灯、20 mA で 1 */
  lit: number;
}
/** 段の厚み（文字を下の面から離すのに使う） */
const THICK = 0.13;
/** 図のまわりの余白 [px]。上は状態の文、下は名前が入る */
const ROOM = { top: 34, side: 16, bottom: 84 };

export class EnergySolid {
  private readonly gl: EnergyGL;
  constructor(
    cv: HTMLCanvasElement,
    private readonly top: HTMLCanvasElement,
    private readonly pose: Pose,
  ) {
    this.gl = new EnergyGL(cv);
  }
  init(): Promise<void> {
    return this.gl.init();
  }
  drop(): void {
    this.gl.drop();
  }
  draw(c: Carriers, s: EnergyState): void {
    const o = open(this.top);
    if (!o) return;
    const { g, w, h } = o,
      l = c.land(s.kind),
      color = glowColor(s.kind),
      narrow = w < 560;
    this.back(l, w, h, narrow);
    this.gl.draw(l, c, { color: linear(color), lit: s.lit, broken: s.broken });
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    const tint = (a: number): string => css(color, a),
      mid = this.gl.at(0, 0, 0);
    shine(g, mid.x, mid.y, mid.k * 3.4, tint, s.lit * 0.2);
    this.trails(g, c, l);
    this.photons(g, c, s.kind, tint);
    g.globalCompositeOperation = 'source-over';
    this.names(g, l, narrow, this.gap(g, l, s.kind, narrow));
    axis(g, narrow ? 14 : 24, h - (narrow ? 30 : 38), narrow);
  }
  /** 回しても四隅が切れない距離まで下がる */
  private back(l: Land, w: number, h: number, narrow: boolean): void {
    let dist = Math.max((1.6 * h * (narrow ? 11.6 : 11.2)) / w + 2.2, 15);
    const view = (): void => this.gl.view(this.pose, dist, narrow ? 6 : 8, w, h, pixelRatio(2));
    view();
    for (let n = 0; n < 8; n++) {
      let over = 0;
      for (const x of [-HALF_X, HALF_X])
        for (const z of [-HALF_Z, HALF_Z]) {
          const a = this.gl.at(x, lower(l, x), z),
            b = this.gl.at(x, upper(l, x) + 0.5, z);
          over = Math.max(
            over,
            (a.y + ROOM.bottom - h) / h,
            (ROOM.top - b.y) / h,
            (a.x + ROOM.side - w) / w,
            (ROOM.side - a.x) / w,
          );
        }
      if (over <= 0) break;
      dist *= 1 + over * 1.6 + 0.01;
      view();
    }
  }
  /** 落ちる電子の跡 */
  private trails(g: G, c: Carriers, l: Land): void {
    for (const d of c.drops) {
      const [x, y, z] = dropAt(d, l),
        a = this.gl.at(d.x0, upper(l, 0) + 0.2, d.z0),
        b = this.gl.at(x, y + 0.2 * (1 - d.t), z);
      streak(g, [a.x, a.y], [b.x, b.y], b.k * 0.12, (v) => `rgb(98 208 234 / ${v})`, 0.6);
    }
  }
  private photons(g: G, c: Carriers, k: Kind, tint: (a: number) => string): void {
    const calm = c.fade,
      vis = calm * (k.visible ? 1 : 0.75),
      /* 数が多いときは、生まれるときの光を抑えて白く飛ばないようにする */
      many = 0.45 + 0.55 / (1 + c.photons.length * 0.05);
    for (const p of c.photons) {
      const born = Math.max(0, 1 - p.t * 4) * many,
        o = this.gl.at(p.x, p.y, p.z);
      shine(g, o.x, o.y, o.k * 0.85, tint, born * vis);
      if (k.visible) shine(g, o.x, o.y, o.k * 0.3, (a) => `rgb(255 255 255 / ${a})`, born * calm);
      const far = p.t * PHOTON_SPEED,
        alpha = vis * clamp(1 - far / PHOTON_REACH, 0, 1);
      if (alpha <= 0) continue;
      const to = (q: number) => this.gl.at(p.x + p.u * q, p.y + p.v * q, p.z + p.w * q),
        a = to(Math.max(0, far - 0.95)),
        b = to(far);
      streak(g, [a.x, a.y], [b.x, b.y], b.k * 0.085, tint, alpha);
      shine(g, b.x, b.y, b.k * 0.52, tint, alpha);
      g.globalAlpha = alpha;
      g.fillStyle = k.visible ? '#fff' : tint(1);
      disc(g, b.x, b.y, b.k * 0.07);
      g.fill();
      g.globalAlpha = 1;
    }
  }
  /** gapBox は、バンドギャップの文字の右端と下端 */
  private names(g: G, l: Land, narrow: boolean, gapBox: { right: number; bottom: number }): void {
    const size = narrow ? 12 : 14,
      halo = STAGE.back,
      n = this.gl.at(HALF_X - 0.1, upper(l, HALF_X) - THICK, HALF_Z),
      p = this.gl.at(-HALF_X + 0.1, lower(l, -HALF_X) - THICK, HALF_Z);
    /* 段の間が狭くてバンドギャップの文字と重なるときは、奥の角の上へ逃がす */
    const over = n.x - 2 * size - 6 < gapBox.right && n.y + 20 - size < gapBox.bottom,
      back = this.gl.at(HALF_X - 0.1, upper(l, HALF_X), -HALF_Z),
      [ex, ey] = over ? [back.x, back.y - 28] : [n.x, n.y + 20];
    label(g, '電子', ex, ey, { size, bold: true, color: STAGE.electron, align: 'right', halo });
    label(g, '正孔', p.x, p.y + 20, { size, bold: true, color: STAGE.hole, halo });
    for (const [name, x, color] of [
      ['p 型', -3.6, STAGE.hole],
      ['発光層', 0, STAGE.ink],
      ['n 型', 3.6, STAGE.electron],
    ] as const) {
      const q = this.gl.at(x, lower(l, x) - THICK, HALF_Z);
      label(g, name, q.x, q.y + (narrow ? 34 : 46), { size: size + 1, bold: true, color, align: 'center', halo });
    }
  }
  /** バンドギャップの寸法。矢印は発光層の右端に、文字はその外に置く */
  private gap(g: G, l: Land, k: Kind, narrow: boolean): { right: number; bottom: number } {
    const a = this.gl.at(WELL - 0.12, upper(l, 0), HALF_Z),
      b = this.gl.at(WELL - 0.12, lower(l, 0), HALF_Z);
    g.strokeStyle = STAGE.ink;
    g.lineWidth = 1.6;
    arrow(g, a.x, b.y, a.y, true);
    return gapText(g, k, this.gl.at(WELL + 0.16, 0, HALF_Z).x, (a.y + b.y) / 2, narrow);
  }
}
/** バンドギャップの値と名前。(x, y) は左端の中ほど。右端と下端を返す */
export function gapText(g: G, k: Kind, x: number, y: number, narrow: boolean): { right: number; bottom: number } {
  const w = narrow ? 90 : 104,
    h = narrow ? 42 : 50;
  g.fillStyle = 'rgb(11 17 24 / .82)';
  g.beginPath();
  g.roundRect(x, y - h / 2 - 2, w, h, 5);
  g.fill();
  label(g, 'バンドギャップ', x + 5, y - 8, { size: narrow ? 11.5 : 13, color: STAGE.sub });
  label(g, `${photonEnergy(k).toFixed(2)} eV`, x + 5, y + 14, { size: narrow ? 15 : 20, bold: true });
  return { right: x + w, bottom: y + h / 2 - 2 };
}
/** 縦の向きを示す矢印 */
export function axis(g: G, x: number, y: number, narrow: boolean): void {
  g.strokeStyle = STAGE.sub;
  g.lineWidth = 1.5;
  arrow(g, x, y + 18, y - 18, false);
  label(g, 'エネルギー', x + 10, y + 4, { size: narrow ? 11.5 : 13, color: STAGE.sub, halo: STAGE.back });
}
