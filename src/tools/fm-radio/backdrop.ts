/**
 * 動かない景色の絵。空と遠くの景色（電波の絵の後ろ）と、地形・町・木・目盛り（電波の絵の前）の 2 枚を作る。
 * 地形・大きさ・配色が変わったときだけ描く。飾りの並びは種の決まった乱数で決め、描き直しても動かさない
 */
import { parkMillerStep } from '@lib/num/rng';
import { type Ctx, offscreen } from '@lib/radio/canvas';
import { TAU } from './dsp';
import type { Geometry } from './geometry';
import type { Palette } from './palette';
import { type Hill, peakAt, peakOf, spanOf } from './terrain';

export interface Backdrop {
  back: HTMLCanvasElement;
  front: HTMLCanvasElement;
  /** 聞こえる範囲の凡例の右端 [px]。同じ行に出す電波の強さの凡例が避ける */
  legendEnd: number;
}

/** 高い山とみなす高さ [px]。面の陰影と雪を付ける */
const HIGH_PX = 90;
/** 低い所の木だけにする高さ [px] */
const TREE_LINE = 150;

export function paintBackdrop(g: Geometry, c: Palette): Backdrop {
  let seed = 7;
  const rnd = () => {
    seed = parkMillerStep(seed);
    return seed / 2147483647;
  };
  const back = offscreen(g.w, g.h),
    front = offscreen(g.w, g.h);
  new Far(back.q, g, c, rnd).paint();
  const near = new Near(front.q, g, c, rnd);
  near.paint();
  return { back: back.canvas, front: front.canvas, legendEnd: near.legendEnd };
}

class Brush {
  constructor(
    protected readonly q: Ctx,
    protected readonly g: Geometry,
    protected readonly c: Palette,
    protected readonly rnd: () => number,
  ) {}

  protected get def() {
    return this.g.terrain.def;
  }

  /** 縦のグラデーションで塗る色 */
  protected shade(from: number, to: number, a: string, b: string): CanvasGradient {
    const s = this.q.createLinearGradient(0, from, 0, to);
    s.addColorStop(0, a);
    s.addColorStop(1, b);
    return s;
  }

  protected polygon(...p: readonly (readonly [number, number])[]): void {
    this.q.beginPath();
    for (const [x, y] of p) this.q.lineTo(x, y);
    this.q.closePath();
  }
}

/* ---------- 空と遠くの景色 ---------- */
class Far extends Brush {
  paint(): void {
    const { q, g, c } = this;
    q.fillStyle = this.shade(0, g.ground, c.sky0, c.sky1);
    q.fillRect(0, 0, g.w, g.h);
    if (c.dark) this.stars();
    if (this.def.far === 'city') this.city();
    else if (this.def.far === 'sea') this.offshore();
    else this.ranges(this.def.far);
  }

  private stars(): void {
    const { q, g, rnd } = this;
    q.fillStyle = '#dfe7ea';
    for (let i = 0; i < 90; i++) {
      q.globalAlpha = 0.15 + rnd() * 0.45;
      const s = 0.6 + rnd() * 0.8;
      q.fillRect(rnd() * g.w, rnd() * g.ground * 0.72, s, s);
    }
    q.globalAlpha = 1;
  }

  /** 奥のビルの並び。夜は窓を点ける */
  private city(): void {
    const { q, g, c, rnd } = this,
      rows = [
        { color: c.far0, low: 60, range: 78, width: 15, glow: 0.1 },
        { color: c.far1, low: 28, range: 52, width: 12, glow: 0.26 },
      ];
    for (const r of rows)
      for (let x = -4; x < g.w; x += r.width * (0.7 + rnd() * 0.7)) {
        const h = r.low + rnd() * r.range,
          w = r.width * (0.8 + rnd() * 0.6);
        q.fillStyle = r.color;
        q.fillRect(x, g.ground - h, w + 1, h);
        if (rnd() > 0.8) q.fillRect(x + w / 2, g.ground - h - 9, 1, 9);
        if (!c.dark) continue;
        q.fillStyle = c.window;
        q.globalAlpha = r.glow;
        for (let y = g.ground - h + 5; y < g.ground - 8; y += 7)
          if (rnd() > 0.6) q.fillRect(x + 2 + rnd() * (w - 5), y, 1.5, 2);
        q.globalAlpha = 1;
      }
  }

  /** 沖と、遠くの島 */
  private offshore(): void {
    const { q, g, c, rnd } = this,
      y = g.ground - 34,
      islands = [
        [17, 5.5, 15],
        [33, 8, 22],
        [38.5, 4, 11],
        [56.5, 5, 14],
      ];
    q.fillStyle = c.far0;
    for (const [km, width, h] of islands) {
      q.beginPath();
      for (let i = 0; i <= 24; i++) {
        const u = i / 12 - 1;
        q.lineTo(g.x(km + (u * width) / 2), y + 1 - h * (1 - u * u) * (0.8 + 0.2 * Math.sin(i * 1.7 + km)));
      }
      q.fill();
    }
    q.fillStyle = this.shade(y, g.ground, c.far1, c.sea);
    q.fillRect(0, y, g.w, 34);
    q.fillStyle = c.dark ? '#cfe3ea' : '#fff';
    for (let i = 0; i < 210 * g.sx; i++) {
      const v = rnd();
      q.globalAlpha = (c.dark ? 0.08 : 0.3) + rnd() * (c.dark ? 0.16 : 0.35);
      q.fillRect(rnd() * g.w, y + 2 + v * 31, 3 + v * 9, 0.8);
    }
    q.globalAlpha = 1;
  }

  /** 遠くの稜線を 2 段 */
  private ranges([base0, swing0, base1, swing1]: readonly [number, number, number, number]): void {
    const { q, g, c } = this,
      rows = [
        { color: c.far0, base: base0, swing: swing0, f: 0.0075, o: 1, far: true },
        { color: c.far1, base: base1, swing: swing1, f: 0.013, o: 4, far: false },
      ];
    for (const { color, base, swing, f, o, far } of rows) {
      const top = (x: number) => {
        const u = x / g.sx;
        return (
          g.ground -
          g.scaled(
            base + swing * (Math.sin(u * f + o) + 0.5 * Math.sin(u * f * 2.7 + o * 2) + 0.16 * Math.sin(u * f * 9)),
          )
        );
      };
      q.fillStyle = color;
      q.beginPath();
      q.moveTo(0, g.ground);
      for (let x = 0; x <= g.w; x += 3) q.lineTo(x, top(x));
      q.lineTo(g.w, g.ground);
      q.fill();
      if (this.def.snow && far) this.farSnow();
    }
  }

  /** 今の道（奥の稜線）の上のほうに雪を載せる */
  private farSnow(): void {
    const { q, g, c } = this;
    q.save();
    q.clip();
    q.globalAlpha = c.dark ? 0.2 : 0.75;
    q.fillStyle = c.snow;
    q.beginPath();
    q.moveTo(0, 0);
    for (let x = 0; x <= g.w; x += 5)
      q.lineTo(x, g.ground - g.scaled(118) + 6 * Math.sin(x * 0.11) + 5 * Math.sin(x * 0.29));
    q.lineTo(g.w, 0);
    q.fill();
    q.restore();
  }
}

/* ---------- 地形と、その上の町・木・水・目盛り ---------- */
class Near extends Brush {
  paint(): void {
    this.houses();
    this.lowRise();
    for (const km of this.def.mills ?? []) this.mill(km);
    this.buildings();
    this.trees();
    if (this.def.lighthouse) this.lighthouse(this.def.lighthouse);
    this.soil();
    for (const hill of this.def.hills) if ('points' in hill && peakOf(hill) >= HIGH_PX) this.mountain(hill);
    if (this.def.mist) this.mist();
    for (const [a, b] of this.def.sea ?? []) this.water(a, b);
    this.ticks();
    this.legend();
  }

  private landY(x: number): number {
    return this.g.ground - this.g.land(this.g.kmAt(x));
  }

  private tree(x: number, s: number): void {
    const { q } = this,
      y = this.landY(x);
    q.fillStyle = this.c.tree;
    this.polygon([x, y - s * 2.1], [x + s * 0.62, y + 1], [x - s * 0.62, y + 1]);
    q.fill();
  }

  private house(x: number, w: number, h: number): void {
    const { q, c, rnd } = this,
      y = this.g.ground;
    q.fillStyle = c.dark ? c.building2 : c.building;
    this.polygon([x - w / 2 - 1.5, y - h], [x, y - h - w * 0.42], [x + w / 2 + 1.5, y - h]);
    q.fill();
    q.fillStyle = c.wall;
    q.fillRect(x - w / 2, y - h, w, h);
    q.fillStyle = c.window;
    q.globalAlpha = c.dark ? 0.75 : 1;
    q.fillRect(x - w * 0.22, y - h * 0.72, w * 0.18, h * 0.34);
    if (rnd() > 0.4) q.fillRect(x + w * 0.08, y - h * 0.72, w * 0.18, h * 0.34);
    q.globalAlpha = 1;
  }

  private houses(): void {
    const { g, rnd } = this,
      /* 横に長い地形では、家を詰めて置く */
      dense = g.sx * (g.km > 60 ? 1.6 : 1);
    for (const [a, b, gap] of this.def.houses)
      for (let km = a; km < b; km += ((g.km / 40) * gap * (1 + rnd() * 0.8)) / dense)
        if (!g.terrain.wet(km)) this.house(g.x(km), 10 + rnd() * 5, 7 + rnd() * 3);
  }

  private lowRise(): void {
    const { q, g, c, rnd } = this;
    for (const [a, b, low, range] of this.def.lowRise)
      for (let km = a; km < b; km += (0.34 * g.km) / 40 / g.sx) {
        const h = low + rnd() * range,
          w = 10 + rnd() * 5,
          l = g.x(km) - w / 2;
        q.fillStyle = c.building2;
        q.fillRect(l, g.ground - h, w, h);
        q.fillStyle = c.window;
        q.globalAlpha = c.dark ? 0.3 : 0.5;
        for (let y = g.ground - h + 4; y < g.ground - 4; y += 5)
          for (let x = l + 2.5; x < l + w - 3; x += 4) if (rnd() > 0.55) q.fillRect(x, y, 1.6, 2);
        q.globalAlpha = 1;
      }
  }

  /** 風車 */
  private mill(km: number): void {
    const { q, g } = this,
      x = g.x(km),
      y = g.ground - g.land(km),
      h = 40 * Math.max(0.7, g.sx),
      blade = h * 0.48,
      from = this.rnd() * 2;
    q.strokeStyle = this.c.dark ? '#6d7b82' : '#8b989c';
    q.lineCap = 'round';
    q.lineWidth = 1.8;
    q.beginPath();
    q.moveTo(x, y);
    q.lineTo(x, y - h);
    q.stroke();
    q.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const a = from + (i * TAU) / 3;
      q.beginPath();
      q.moveTo(x, y - h);
      q.lineTo(x + blade * Math.cos(a), y - h + blade * Math.sin(a));
      q.stroke();
    }
  }

  private buildings(): void {
    const { q, g, c, rnd } = this;
    for (const b of this.def.buildings) {
      const w = b.px * Math.max(0.6, g.sx),
        h = g.up(b.h),
        x = g.x(b.x) - w / 2,
        y = g.ground - h;
      q.fillStyle = c.building;
      q.fillRect(x, y, w, h);
      q.fillStyle = c.dark ? 'rgb(255 255 255 / .07)' : 'rgb(255 255 255 / .28)';
      q.fillRect(x, y, 2.5, h);
      q.fillRect(x, y, w, 1.5);
      q.fillStyle = c.window;
      for (let wy = y + 5; wy < g.ground - 5; wy += 6)
        for (let wx = x + 4; wx < x + w - 3; wx += 4.4) {
          q.globalAlpha = c.dark && rnd() <= 0.45 ? 0.12 : 0.85;
          q.fillRect(wx, wy, 2.4, 3);
        }
      q.globalAlpha = 1;
    }
  }

  private trees(): void {
    const { g, rnd } = this,
      { houses, lowRise, snow, rows = [], grove, trees } = this.def,
      busy = (km: number) =>
        g.terrain.wet(km) || [...houses, ...lowRise].some(([a, b]) => km > a - g.km * 0.01 && km < b + g.km * 0.005);
    for (let i = 0; i < trees * g.sx; i++) {
      const km = rnd() * g.km,
        up = g.land(km);
      if (busy(km) || up > g.scaled(TREE_LINE) || (snow && up > g.scaled(snow - 26))) continue;
      this.tree(g.x(km), 3 + rnd() * 3.5 * (up > g.scaled(HIGH_PX) ? 0.7 : 1));
    }
    for (const [a, b] of rows)
      for (let x = g.x(a); x < g.x(b); x += 4.6) if (Math.sin(x * 0.055) > -0.55) this.tree(x, 3.4 + rnd() * 1.6);
    if (grove) for (let x = g.x(grove[0]); x < g.x(grove[1]); x += 5 + rnd() * 5) this.tree(x, 4 + rnd() * 4);
  }

  private lighthouse(km: number): void {
    const { q, g, c } = this,
      x = g.x(km),
      y = g.ground - g.land(km) + 1;
    q.fillStyle = c.dark ? '#b9c3c6' : '#fff';
    q.strokeStyle = c.ink3;
    q.lineWidth = 0.8;
    this.polygon([x - 3.5, y], [x - 2.2, y - 20], [x + 2.2, y - 20], [x + 3.5, y]);
    q.fill();
    q.stroke();
    q.fillStyle = c.warn;
    q.fillRect(x - 3, y - 13, 6, 3);
    q.fillStyle = c.window;
    q.fillRect(x - 2, y - 25, 4, 5);
    q.fillStyle = c.ink2;
    q.fillRect(x - 3, y - 26.5, 6, 2);
  }

  private soil(): void {
    const { q, g, c } = this;
    q.fillStyle = this.shade(g.ground - 190, g.h, c.soil, c.soil2);
    q.beginPath();
    q.moveTo(0, g.h);
    for (let x = 0; x <= g.w + 1; x += 1.5) q.lineTo(x, this.landY(x));
    q.lineTo(g.w, g.h);
    q.fill();
    q.strokeStyle = c.turf;
    q.lineWidth = 1.5;
    q.beginPath();
    for (let x = 0; x <= g.w + 1; x += 1.5) q.lineTo(x, this.landY(x) + 0.7);
    q.stroke();
  }

  /** 山の面の陰影と雪 */
  private mountain(hill: Hill): void {
    const { q, g, c } = this,
      { snow } = this.def,
      [a, b] = spanOf(hill),
      peak = peakOf(hill),
      top = g.scaled(peak),
      at = peakAt(hill),
      unit = (b - a) / 8.4,
      y = (part: number) => g.ground - part * top;
    q.save();
    q.beginPath();
    q.moveTo(g.x(a), g.h);
    for (let x = g.x(a); x <= g.x(b); x += 1.5) q.lineTo(x, this.landY(x) + 1.5);
    q.lineTo(g.x(b), g.h);
    q.closePath();
    q.clip();
    q.fillStyle = c.dark ? 'rgb(0 0 0 / .2)' : 'rgb(60 75 60 / .13)';
    this.polygon(
      [g.x(at), g.ground - top - 6],
      [g.x(at - 0.15 * unit), y(0.77)],
      [g.x(at + 0.2 * unit), y(0.6)],
      [g.x(at - 0.1 * unit), y(0.43)],
      [g.x(at + 0.35 * unit), y(0.22)],
      [g.x(at + 0.1 * unit), y(0)],
      [g.x(b), g.ground],
      [g.x(b), g.ground - top - 6],
    );
    q.fill();
    if (snow && peak > snow) {
      q.beginPath();
      q.moveTo(g.x(a), 0);
      for (let x = g.x(a); x <= g.x(b); x += 3)
        q.lineTo(
          x,
          g.ground - g.scaled(snow) + 5 * Math.sin(x * 0.31) + 7 * Math.sin(x * 0.13 + 1) + 3 * Math.sin(x * 0.83),
        );
      q.lineTo(g.x(b), 0);
      q.closePath();
      q.fillStyle = c.snow;
      q.globalAlpha = c.dark ? 0.82 : 1;
      q.fill();
      q.clip();
      q.globalAlpha = 1;
      q.fillStyle = c.dark ? 'rgb(10 20 30 / .34)' : 'rgb(80 110 130 / .2)';
      this.polygon(
        [g.x(at), 0],
        [g.x(at), y(1)],
        [g.x(at - 0.15 * unit), y(0.8)],
        [g.x(at + 0.15 * unit), y(0.66)],
        [g.x(b), y(0.6)],
        [g.x(b), 0],
      );
      q.fill();
    }
    q.restore();
  }

  /** 谷の霧。隣り合う峰の間に置く */
  private mist(): void {
    const { q, g, c } = this,
      { hills } = this.def,
      r = 62 * g.sx;
    for (let i = 1; i < hills.length; i++) {
      const x = g.x((spanOf(hills[i - 1])[1] + spanOf(hills[i])[0]) / 2);
      for (const [dy, size, alpha] of [
        [26, 1.25, 0.9],
        [46, 1, 0.55],
      ]) {
        const m = q.createRadialGradient(0, 0, 0, 0, 0, r * size);
        m.addColorStop(0, c.dark ? `rgb(170 195 205 / ${0.13 * alpha})` : `rgb(255 255 255 / ${0.75 * alpha})`);
        m.addColorStop(1, 'rgb(200 215 220 / 0)');
        q.save();
        q.translate(x + (dy - 30) * 0.4, g.ground - dy);
        q.scale(1, 0.2);
        q.fillStyle = m;
        q.beginPath();
        q.arc(0, 0, r * size, 0, TAU);
        q.fill();
        q.restore();
      }
    }
  }

  private water(a: number, b: number): void {
    const { q, g, c } = this,
      l = g.x(a),
      r = g.x(Math.min(b, g.km + 1)),
      y = g.ground - 0.5;
    q.fillStyle = this.shade(g.ground, g.h, c.sea, c.sea2);
    q.beginPath();
    q.moveTo(l - 2, y);
    q.lineTo(r + 2, y);
    if (r - l < 60) q.quadraticCurveTo((l + r) / 2, g.ground + 14, l - 2, y);
    else {
      q.quadraticCurveTo(r - 4, g.ground + 14, r - 12 * g.sx, g.h);
      q.lineTo(l + 12 * g.sx, g.h);
      q.quadraticCurveTo(l + 4, g.ground + 14, l - 2, y);
    }
    q.fill();
    q.strokeStyle = c.dark ? '#4f8494' : '#6f9ba7';
    q.lineWidth = 1.4;
    q.beginPath();
    for (let x = l; x <= r; x += 1.5) q.lineTo(x, g.ground - 0.4 + 0.9 * Math.sin(x * 0.42));
    q.stroke();
  }

  /** 距離の目盛り */
  private ticks(): void {
    const { q, g, c } = this,
      step = this.def.ticks[g.w < 600 ? 1 : 0],
      y = g.ground + 46;
    q.fillStyle = c.ink2;
    q.font = `500 11px ${c.mono}`;
    q.textAlign = 'center';
    for (let km = 0; km <= g.km; km += step) {
      const x = g.x(km);
      if (x < g.w - 52) q.fillText(String(km), x + (km ? 0 : 3), y);
      q.fillRect(x - 0.5, g.ground + 35, 1, 2);
    }
    q.textAlign = 'right';
    q.fillText(`${g.km} km`, g.w - 5, y);
  }

  legendEnd = 0;
  /** 聞こえる範囲のバーの凡例。距離の目盛りとは別の行に置く */
  private legend(): void {
    const { q, g, c } = this,
      gap = g.narrow ? 7 : 12,
      long = g.narrow ? 14 : 24;
    let x = 8;
    const text = (t: string) => {
      q.fillStyle = c.ink2;
      q.fillText(t, x, g.h - 4);
      x += q.measureText(t).width;
      this.legendEnd = x;
      x += gap;
    };
    const bar = (color: string) => {
      q.fillStyle = color;
      for (let i = 0; i < long; i++) {
        q.globalAlpha = 0.14 + (0.86 * i) / (long - 1);
        q.fillRect(x + i, g.h - 10, 1.2, 5);
      }
      q.globalAlpha = 1;
      x += long + (g.narrow ? 4 : 6);
    };
    q.textAlign = 'left';
    q.font = `500 11px ${c.sans}`;
    text('聞こえる範囲');
    bar(c.ch2);
    text('A 局');
    bar(c.accent);
    text('B 局');
  }
}
