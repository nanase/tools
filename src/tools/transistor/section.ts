/** 断面の図。実物と同じ層の重なりで描き、層の中の粒の動きは crowd.ts が決める */
import { electron, type G, hole, ion, text } from '@lib/circuit/carrier';
import type { Pol } from './bjt';
import { Crowd, FLASH, type Now } from './crowd';

type Layer = 'e' | 'b' | 'c';
/** 半導体の型ごとの、塗りの上と下の色・名前の色 */
const FILL = { n: ['#1a4c69', '#123850'], p: ['#573520', '#40271a'] } as const,
  INK = { n: '#a6e0f5', p: '#ffc39a' } as const,
  /** 空乏層を暗くする色 */
  DARK = '#05080ad8',
  SPACE = '#0b1016';
/** エミッタ・ベース・コレクタの型 */
export const typeOf = (pol: Pol, k: Layer): 'n' | 'p' => ((k === 'b') === (pol === 'npn') ? 'p' : 'n');

/** 背景を付けた名前 */
function plate(g: G, s: string, x: number, y: number, px: number, color: string, right = false): void {
  g.font = `700 ${px}px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
  const w = g.measureText(s).width + px * 0.9,
    h = px + 9,
    left = right ? x - w : x;
  g.fillStyle = '#0a0e11ee';
  g.beginPath();
  g.roundRect(left, y, w, h, 5);
  g.fill();
  text(g, s, left + w / 2, y + h / 2 + 0.5, { px, weight: 700, color });
}
/** 金属の電極 */
function metal(g: G, name: string, x: number, y: number, w: number, h: number, px: number): void {
  const q = g.createLinearGradient(0, y, 0, y + h);
  q.addColorStop(0, '#e3d6b0');
  q.addColorStop(1, '#b19a5c');
  g.fillStyle = q;
  g.beginPath();
  g.roundRect(x, y, w, h, 4);
  g.fill();
  text(g, name, x + w / 2, y + h / 2 + 0.5, { px, weight: 700, color: '#221b08' });
}

export class Section {
  readonly crowd = new Crowd();
  /** 幅 w [px] のときの高さ */
  height(w: number): number {
    return w > 700 ? Math.round(Math.min(330, w * 0.27)) : 280;
  }
  size(w: number, h: number): void {
    this.crowd.size(w, h);
  }
  step(dt: number, now: Now): void {
    this.crowd.step(dt, now);
  }
  /** 図の上端が y になるように描く */
  draw(g: G, y: number): void {
    const { w, h } = this.crowd;
    g.save();
    g.beginPath();
    g.rect(0, y, w, h);
    g.clip();
    g.translate(0, y);
    this.layers(g);
    this.ions(g);
    this.edges(g);
    this.dots(g);
    this.metals(g);
    this.names(g);
    g.restore();
  }
  /** 上の面から下へくぼんだ層の輪郭。d は外へ広げる長さ */
  private well(g: G, x0: number, x1: number, y: number, round: number, d = 0): void {
    const { y0 } = this.crowd,
      [a, b, z, R] = [x0 - d, x1 + d, y + d, round + d];
    g.moveTo(a, y0 - 2);
    g.lineTo(a, z - R);
    g.arcTo(a, z, a + R, z, R);
    g.lineTo(b - R, z);
    g.arcTo(b, z, b, z - R, R);
    g.lineTo(b, y0 - 2);
    g.closePath();
  }
  private get round(): number {
    return this.crowd.wide ? 26 : 16;
  }
  private emitter(g: G, d = 0): void {
    const { e0, e1, ye } = this.crowd;
    this.well(g, e0, e1, ye, this.round * 0.8, d);
  }
  private base(g: G, d = 0): void {
    const { b0, b1, yb } = this.crowd;
    this.well(g, b0, b1, yb, this.round, d);
  }
  private layers(g: G): void {
    const { w, now, y0, ye, yb, yc, b0, b1, d1, d2 } = this.crowd,
      fill = (k: Layer, a: number, z: number): CanvasGradient => {
        const q = g.createLinearGradient(0, a, 0, z),
          [top, low] = FILL[typeOf(now.pol, k)];
        q.addColorStop(0, top);
        q.addColorStop(1, low);
        return q;
      },
      put = (style: string | CanvasGradient, trace: () => void, rule: CanvasFillRule = 'nonzero'): void => {
        g.fillStyle = style;
        g.beginPath();
        trace();
        g.fill(rule);
      };
    g.fillStyle = fill('c', y0, yc);
    g.fillRect(0, y0, w, yc - y0);
    /* 空乏層はコレクタの側へ広がり、ベースの側は 4 px だけにする */
    put(DARK, () => this.base(g, d2));
    put(fill('b', y0, yb), () => this.base(g));
    put(
      DARK,
      () => {
        this.base(g);
        this.well(g, b0 + 4, b1 - 4, yb - 4, this.round - 4);
      },
      'evenodd',
    );
    put(DARK, () => this.emitter(g, d1));
    put(fill('e', y0, ye), () => this.emitter(g));
  }
  private ions(g: G): void {
    const { w, r, gap, now, y0, ye, yb, yc, e0, e1, b0, b1, d1, d2 } = this.crowd,
      step = gap * 1.12,
      inside = (x: number, y: number, a: number, b: number, z: number, d = 0): boolean =>
        x > a - d && x < b + d && y < z + d;
    for (let y = y0 + step * 0.55, k = 0; y < yc - 4; y += step * 0.82, k++)
      for (let x = step * (k % 2 ? 0.75 : 0.25); x < w; x += step) {
        const at: Layer = inside(x, y, e0, e1, ye) ? 'e' : inside(x, y, b0, b1, yb) ? 'b' : 'c',
          open =
            at === 'b'
              ? inside(x, y, e0, e1, ye, d1) || !inside(x, y, b0 + 4, b1 - 4, yb - 4)
              : at === 'c' && inside(x, y, b0, b1, yb, d2);
        ion(g, x, y, r * 0.6, typeOf(now.pol, at) === 'n', open, { fill: '#69747b', dim: 0.26 });
      }
  }
  /** pn 接合の境目 */
  private edges(g: G): void {
    g.strokeStyle = '#ffffff55';
    g.lineWidth = 1.2;
    g.setLineDash([5, 5]);
    for (const trace of [() => this.base(g), () => this.emitter(g)]) {
      g.beginPath();
      trace();
      g.stroke();
    }
    g.setLineDash([]);
  }
  private dots(g: G): void {
    const c = this.crowd,
      { r, w, y0, yb, e0, e1, b0, b1 } = c,
      [main, minor] = c.now.pol === 'npn' ? [electron, hole] : [hole, electron],
      within = (x: number, a: number, b: number): number => Math.max(a + r, Math.min(b - r, x));
    for (const d of c.em) {
      const y = c.emY(d);
      if (y < y0 - r) continue;
      g.globalAlpha = Math.min(1, d.t * 3);
      main(g, within(d.x + d.dx, e0, e1), y, r);
    }
    g.globalAlpha = 1;
    for (const d of c.co) main(g, within(d.x + d.dx, 0, w), c.coY(d), r);
    for (const { x, q, h } of c.sites) {
      if (!h) continue;
      const X = h.run ? h.x : x + h.dx,
        Y = h.run ? h.y : c.siteY(q) + h.dy * (q < 0 ? 1 : 0.4);
      minor(g, within(X, b0 + 3, b1 - 3), Math.min(yb - r - 2, Y), r);
    }
    for (const q of c.rises) minor(g, q.x, q.y, r);
    for (const t of c.trips) main(g, t.x, t.y, r);
    for (const f of c.flash) {
      const u = f.t / FLASH;
      g.strokeStyle = `rgba(255,255,255,${1 - u})`;
      g.lineWidth = 2.6 * (1 - u) + 0.4;
      g.beginPath();
      g.arc(f.x, f.y, r * (1 + u * 1.9), 0, 7);
      g.stroke();
    }
  }
  private get px(): number {
    return this.crowd.wide ? 14.5 : 13;
  }
  /** 表面の酸化膜と電極 */
  private metals(g: G): void {
    const { px } = this,
      { w, h, y0, yc, e0, e1 } = this.crowd,
      e = e1 - e0;
    g.fillStyle = SPACE;
    g.fillRect(0, 0, w, y0 - 1);
    g.fillStyle = '#55636d';
    g.fillRect(0, y0 - 6, w, 6);
    metal(g, 'エミッタ', e0 + e * 0.2, 4, e * 0.6, y0 - 3, px);
    metal(g, 'ベース', w * 0.725, 4, w * 0.18, y0 - 3, px);
    metal(g, 'コレクタ', -6, yc, w + 12, h - yc + 6, px);
  }
  private names(g: G): void {
    const { px } = this,
      { now, w, wide, y0, yb, yc, e0, b1, d2 } = this.crowd,
      m = wide ? 12 : 6,
      name = (k: Layer, x: number, y: number, right = false): void => {
        const t = typeOf(now.pol, k);
        plate(g, `${t} 型`, x, y, px, INK[t], right);
      };
    if (d2 > px * 1.25) plate(g, '空乏層', wide ? 12 : 8, yb + d2 / 2 - (px + 9) / 2, px, '#fff');
    name('e', e0 + m, y0 + 5);
    name('b', b1 - m, y0 + 5, true);
    name('c', w - 10, yc - px - 13, true);
  }
}
