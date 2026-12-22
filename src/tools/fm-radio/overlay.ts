/** 電波の強さの、波紋のほかの表し方: 濃淡・等高線・粒子。field-map.ts の表を絵に直す */
import { clamp } from '@lib/num/clamp';
import { random } from '@lib/num/rng';
import { type Ctx, context, offscreen } from '@lib/radio/canvas';
import { type Contour, contours, type Label, type LabelSpace, placeLabels } from './contour';
import type { FieldMap } from './field-map';
import type { Geometry, Pt } from './geometry';
import { lerp } from './mix';
import { type Palette, rgbOf } from './palette';

/* ---------- 濃淡 ---------- */
/** 0〜100 dBµV/m の 20 ごとの色 */
const RAMPS = {
  dark: [
    ['#0a1116', '#0d2a36', '#125068', '#1f86a3', '#4dbbd4', '#c8f2fb'],
    ['#16100c', '#3a1f12', '#6e3413', '#b5561f', '#f58a4e', '#ffd9c2'],
  ],
  light: [
    ['#f1f5f3', '#cfe3e8', '#96c6d3', '#4a9bb3', '#0f6a86', '#043243'],
    ['#f8f4ef', '#f3dccd', '#eab290', '#d97a44', '#ad3c08', '#561a00'],
  ],
} as const;
/** 絵の点の間隔 [px] */
const DOT = 2;
const SHADE_ALPHA = 232;

/** 局ごとの、0〜100 dBµV/m の 1 ごとの色 */
export class Ramp {
  private readonly table: Uint8ClampedArray[];

  constructor(dark: boolean) {
    this.table = RAMPS[dark ? 'dark' : 'light'].map((row) => {
      const c = row.map(rgbOf),
        o = new Uint8ClampedArray(303);
      for (let i = 0; i <= 100; i++) {
        const k = Math.min(4, Math.floor(i / 20));
        for (let n = 0; n < 3; n++) o[i * 3 + n] = lerp(c[k][n], c[k + 1][n], i / 20 - k);
      }
      return o;
    });
  }

  /** 局 station（0 は A 局）の、電界強度 E の色 */
  css(station: 0 | 1, E: number): string {
    const i = Math.round(clamp(E, 0, 100)) * 3,
      t = this.table[station];
    return `rgb(${t[i]} ${t[i + 1]} ${t[i + 2]})`;
  }

  /** 濃淡の絵を作る。2 局の境目は、強さの差 ±4 dB で色を混ぜる */
  paint(canvas: HTMLCanvasElement, g: Geometry, map: FieldMap): void {
    const w = Math.ceil(g.w / DOT),
      h = Math.ceil(g.ground / DOT) + 1;
    canvas.width = w;
    canvas.height = h;
    const q = context(canvas),
      image = q.createImageData(w, h),
      d = image.data,
      [A, B] = this.table;
    for (let j = 0, p = 0; j < h; j++)
      for (let k = 0; k < w; k++, p += 4) {
        const a = map.atA(k * DOT, j * DOT),
          b = map.atB(k * DOT, j * DOT),
          u = clamp((b - a + 4) / 8, 0, 1),
          i = Math.round(clamp(a, 0, 100)) * 3,
          n = Math.round(clamp(b, 0, 100)) * 3;
        for (let c = 0; c < 3; c++) d[p + c] = lerp(A[i + c], B[n + c], u);
        d[p + 3] = SHADE_ALPHA;
      }
    q.putImageData(image, 0, 0);
  }
}

/* ---------- 等高線 ---------- */
export class ContourLayer {
  readonly canvas = document.createElement('canvas');
  labels: Label[] = [];
  private lines: Contour[] = [];

  /** 10 dB ごとの線を描く。強いほど太く濃い */
  paint(g: Geometry, map: FieldMap, c: Palette): void {
    const { q } = offscreen(g.w, g.h, this.canvas);
    this.lines = [...contours(map.a, map.grid, 0), ...(map.b ? contours(map.b, map.grid, 1) : [])];
    q.lineCap = 'round';
    for (const { station, level, segs } of this.lines) {
      q.beginPath();
      for (let i = 0; i < segs.length; i += 4) {
        q.moveTo(segs[i], segs[i + 1]);
        q.lineTo(segs[i + 2], segs[i + 3]);
      }
      q.strokeStyle = station ? c.accent : c.ch2;
      q.globalAlpha = 0.38 + 0.0055 * level;
      q.lineWidth = 0.9 + 0.013 * level;
      q.stroke();
    }
  }

  /** 値を書く場所を決める */
  place(space: LabelSpace): readonly Label[] {
    this.labels = placeLabels(this.lines, this.labels, space);
    return this.labels;
  }
  forget(): void {
    this.labels = [];
  }
}

/* ---------- 粒子 ---------- */
/** 粒の流れる速さ [px/s] */
const DOT_SPEED = 46;
/** 濃さの段の数。段ごとにまとめて描く */
const SHADES = 5;

interface Particle extends Pt {
  age: number;
  life: number;
  /** 見え始める電波の強さ 0〜1。弱い所ほど見える粒が減る */
  floor: number;
  station: 0 | 1;
}

/** どこにも同じ割合で生まれ、塔から遠ざかる向きに流れる粒 */
export class Particles {
  private list: Particle[] = [];
  private two = false;
  private count = 0;

  draw(q: Ctx, g: Geometry, map: FieldMap, tips: readonly [Pt, Pt | null], dt: number, c: Palette): void {
    this.fill(g, tips[1] !== null && map.b !== null);
    const batch = Array.from({ length: 2 * SHADES }, (): number[] => []);
    for (const p of this.list) {
      p.age += dt;
      if (p.age > p.life || p.x < -8 || p.x > g.w + 8 || p.y < -8) this.birth(p, g);
      const from = tips[p.station] ?? tips[0],
        dx = p.x - from.x,
        dy = p.y - from.y,
        r = Math.hypot(dx, dy) || 1;
      p.x += (dx / r) * DOT_SPEED * dt;
      p.y += (dy / r) * DOT_SPEED * dt;
      const v = clamp(((p.station ? map.atB(p.x, p.y) : map.atA(p.x, p.y)) - 8) / 87, 0, 1);
      if (p.floor > v ** 2.1) continue;
      const alpha = clamp(Math.min(p.age, p.life - p.age) / 0.35, 0, 1) * (0.3 + 0.7 * v),
        len = 1.5 + 5 * v;
      batch[p.station * SHADES + Math.min(SHADES - 1, Math.floor(alpha * SHADES))].push(
        p.x,
        p.y,
        p.x - (dx / r) * len,
        p.y - (dy / r) * len,
      );
    }
    q.lineCap = 'round';
    batch.forEach((b, i) => {
      if (!b.length) return;
      const shade = i % SHADES;
      q.strokeStyle = i >= SHADES ? c.accent : c.ch2;
      q.globalAlpha = (shade + 0.6) / SHADES;
      q.lineWidth = 1.5 + shade * 0.16;
      q.beginPath();
      for (let k = 0; k < b.length; k += 4) {
        q.moveTo(b[k], b[k + 1]);
        q.lineTo(b[k + 2], b[k + 3]);
      }
      q.stroke();
    });
    q.globalAlpha = 1;
  }

  private fill(g: Geometry, two: boolean): void {
    const n = Math.round((g.w * g.ground) / (g.narrow ? 62 : 92));
    if (n === this.count && two === this.two) return;
    this.count = n;
    this.two = two;
    this.list = Array.from({ length: two ? n * 2 : n }, (_, i) => {
      const p: Particle = {
        x: 0,
        y: 0,
        age: 0,
        floor: random(),
        life: 1.6 + random() * 1.6,
        station: two && i % 2 ? 1 : 0,
      };
      this.birth(p, g);
      p.age = random() * p.life;
      return p;
    });
  }

  private birth(p: Particle, g: Geometry): void {
    p.x = random() * g.w;
    p.y = random() * g.ground;
    p.age = 0;
  }
}
