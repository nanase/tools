/**
 * 「重力の坂」の図。横は中心からの距離（地球 → 太陽 → 銀河系の順）、高さはそこまで上るのに必要な速さ。
 * 高さの値は climb.ts で計算し、ページを作るときに HTML へ入れておく
 */
import { fitContext } from '@lib/gfx/canvas';
import { needs, REACH, STEPS, type Way } from './climb';
import { need } from './format';
import { outlined } from './overlay';
import { fromGround, R_E, V3 } from './space';
import type { Stage } from './track';

type G = CanvasRenderingContext2D;
type Table = Readonly<Record<Way, readonly number[]>>;
const TAU = 2 * Math.PI;

/** 地球・太陽・銀河系の部分の、横の範囲（図の幅を 1 とする） */
const SPAN: readonly [number, number][] = [
  [0.07, 0.36],
  [0.4, 0.7],
  [0.74, 0.97],
];
const NAMES = ['地球から', '太陽から', '銀河系の中心から'];
const LEAVES = ['地球脱出', '太陽系脱出', '銀河系脱出'];
/** 測る中心ごとの色 */
export const ZONE = ['#9be3c8', '#ffc98a', '#cdb4ff'] as const;

/** 坂の点の横の位置 */
const XS = SPAN.flatMap(([a, b]) => Array.from({ length: STEPS + 1 }, (_, i) => a + ((b - a) * i) / STEPS));
/** 中心 zone から距離 r [km] の、横の位置 */
export function across(zone: Stage, r: number): number {
  const [a, b] = SPAN[zone],
    [lo, hi] = REACH[zone];
  return a + (b - a) * Math.max(0, Math.min(1, Math.log(r / lo) / Math.log(hi / lo)));
}
/** 速さ v [km/s] の高さ（0〜1）。遅い所を広く取る */
export function height(v: number): number {
  if (v <= V3) return 0.63 * (v / V3) ** 1.24;
  if (v <= 292) return 0.63 + (0.21 * Math.log(v / V3)) / Math.log(292 / V3);
  return 0.84 + (0.14 * Math.log(v / 292)) / Math.log(900 / 292);
}

const rand = (i: number, k: number): number => {
  const q = Math.sin(i * 127.1 + k * 311.7) * 43758.5;
  return q - Math.floor(q);
};

export interface SlopeState {
  way: Way;
  alt: number;
  /** 地上から打つときの値に直した、打ち出しの速さ */
  speed: number;
  /** 真上に打つ */
  vertical: boolean;
  /** 弾の位置（中心と距離）と、これまでに届いた横の位置、線の色 */
  ball: { zone: Stage; r: number; far: number; color: string } | null;
  zone: Stage;
}

export class Slope {
  /** 今の坂の高さ。向きを替えると、なめらかに移る */
  private readonly level: number[];
  private ballX = SPAN[0][0];
  private readonly earth = new Image();
  private w = 0;
  private h = 0;

  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly table: Table,
    earth: string,
  ) {
    this.level = table.with.map(height);
    this.earth.src = earth;
  }

  /** 横の位置 x での坂の高さ */
  private at(x: number): number {
    const { level } = this;
    if (x <= XS[0]) return level[0];
    let i = 0;
    while (i < XS.length - 2 && XS[i + 1] < x) i++;
    return level[i] + (level[i + 1] - level[i]) * Math.max(0, Math.min(1, (x - XS[i]) / (XS[i + 1] - XS[i])));
  }

  private get low(): boolean {
    return this.h < 250;
  }
  private get base(): number {
    return this.h - (this.low ? 26 : 34);
  }
  private y(level: number): number {
    return this.base - level * (this.base - (this.low ? 30 : 40));
  }

  draw(s: SlopeState, dt: number, dpr: number): void {
    const { cv } = this,
      w = cv.clientWidth,
      h = cv.clientHeight,
      c = w && h ? fitContext(cv, w, h, dpr) : null;
    if (!c) return;
    this.w = w;
    this.h = h;
    const k = 1 - Math.exp(-dt * 6);
    for (const [i, v] of this.table[s.way].entries()) this.level[i] += (height(v) - this.level[i]) * k;
    this.drawGround(c);
    this.drawOwners(c);
    if (!s.ball) this.drawAim(c, s);
    this.drawNames(c, s);
    this.drawBall(c, s, dt);
  }

  /** 横に色が替わる塗り */
  private blend(c: G, stops: readonly (readonly [number, string])[]): CanvasGradient {
    const g = c.createLinearGradient(0, 0, this.w, 0);
    for (const [at, col] of stops) g.addColorStop(at, col);
    return g;
  }

  private drawGround(c: G): void {
    const { w, h } = this;
    c.fillStyle = this.blend(c, [
      [0, '#0f2c4d'],
      [0.25, '#0a1730'],
      [0.5, '#050917'],
      [1, '#0b0718'],
    ]);
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#dfe9ff';
    for (let i = 0; i < 110; i++) {
      const r = 0.4 + 1.1 * rand(i, 3) ** 4;
      c.globalAlpha = 0.2 + 0.6 * rand(i, 4);
      c.fillRect(rand(i, 1) * w, rand(i, 2) * h, r, r);
    }
    c.globalAlpha = 1;
    const edge = (): void => {
      c.beginPath();
      c.moveTo(-10, this.y(0));
      c.lineTo(XS[0] * w, this.y(0));
      for (const [i, x] of XS.entries()) c.lineTo(x * w, this.y(this.level[i]));
      c.lineTo(w + 20, this.y(this.level[this.level.length - 1]));
    };
    c.save();
    edge();
    c.lineTo(w + 20, h + 20);
    c.lineTo(-10, h + 20);
    c.closePath();
    c.fillStyle = this.blend(c, [
      [0, '#2c5f56'],
      [0.2, '#264a63'],
      [0.38, '#3b3a52'],
      [0.5, '#6b4527'],
      [0.7, '#4a3350'],
      [0.85, '#43306f'],
      [1, '#5a3d92'],
    ]);
    c.fill();
    c.clip();
    const dark = c.createLinearGradient(0, 0, 0, h);
    dark.addColorStop(0, 'rgba(0,0,0,0)');
    dark.addColorStop(1, 'rgba(4,6,14,.72)');
    c.fillStyle = dark;
    c.fillRect(0, 0, w, h);
    /* 測る中心が替わる所の区切り */
    c.strokeStyle = 'rgba(4,6,14,.55)';
    c.lineWidth = 2;
    for (const i of [0, 1]) {
      const x = ((SPAN[i][1] + SPAN[i + 1][0]) / 2) * w;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x, h);
      c.stroke();
    }
    c.restore();
    edge();
    c.strokeStyle = 'rgba(200,225,255,.2)';
    c.lineWidth = 6;
    c.stroke();
    c.strokeStyle = this.blend(c, [
      [0, ZONE[0]],
      [0.36, '#a9cdf2'],
      [0.5, ZONE[1]],
      [0.72, '#e0b3dc'],
      [1, ZONE[2]],
    ]);
    c.lineWidth = 2.2;
    c.stroke();
  }

  /** 坂の中に、重力の中心になる天体を描く */
  private drawOwners(c: G): void {
    const big = this.low ? 13 : 24,
      mid = (i: number): [number, number] => {
        const x = (SPAN[i][0] + SPAN[i][1]) / 2,
          y = this.y(this.at(x));
        return [x * this.w, y + (this.base - y) * (i ? 0.56 : 0.64)];
      };
    /* 地球 */
    {
      const [x, y] = mid(0),
        r = Math.min(big, (this.base - this.y(this.at((SPAN[0][0] + SPAN[0][1]) / 2))) * 0.3),
        im = this.earth;
      c.save();
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.clip();
      c.fillStyle = '#2f74b8';
      c.fillRect(x - r, y - r, r * 2, r * 2);
      if (im.width)
        c.drawImage(
          im,
          im.width * 0.62,
          im.height * 0.12,
          im.width * 0.38,
          im.height * 0.76,
          x - r,
          y - r,
          r * 2,
          r * 2,
        );
      const g = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.3, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,.14)');
      g.addColorStop(1, 'rgba(2,6,16,.7)');
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
      c.restore();
    }
    /* 太陽 */
    {
      const [x, y] = mid(1),
        r = big * 0.9,
        g = c.createRadialGradient(x, y, r * 0.3, x, y, r * 2.4);
      g.addColorStop(0, 'rgba(255,214,130,.8)');
      g.addColorStop(0.35, 'rgba(255,190,90,.32)');
      g.addColorStop(1, 'rgba(255,170,60,0)');
      for (const [radius, fill] of [
        [r * 2.4, g],
        [r, '#fff0c4'],
      ] as const) {
        c.fillStyle = fill;
        c.beginPath();
        c.arc(x, y, radius, 0, TAU);
        c.fill();
      }
    }
    /* 銀河系 */
    {
      const [x, y] = mid(2),
        r = Math.min(this.w * 0.11, this.low ? 42 : 70);
      c.save();
      c.translate(x, y);
      c.rotate(-0.25);
      c.scale(1, 0.42);
      for (let i = 0; i < 520; i++) {
        const q = i / 520,
          d = r * (0.12 + q * 0.9),
          a = (i % 2) * Math.PI + q * 7.5 + Math.sin(i * 12.9) * 0.28;
        c.globalAlpha = 0.85 * (1 - q * 0.75);
        c.fillStyle = i % 5 ? '#b9ccff' : '#ffc9d6';
        c.beginPath();
        c.arc(d * Math.cos(a), d * Math.sin(a), this.low ? 0.9 : 1.2, 0, TAU);
        c.fill();
      }
      c.globalAlpha = 1;
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.5);
      g.addColorStop(0, 'rgba(255,236,200,.95)');
      g.addColorStop(1, 'rgba(255,190,120,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, r * 0.5, 0, TAU);
      c.fill();
      c.restore();
    }
  }

  private planet(c: G, x: number, y: number, r: number, color: string): void {
    const g = c.createRadialGradient(x - r * 0.45, y - r * 0.45, r * 0.1, x, y, r);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.25, color);
    g.addColorStop(1, 'rgba(8,10,20,1)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }

  private drawNames(c: G, s: SlopeState): void {
    const { w, h } = this,
      size = this.low ? 11 : 12;
    /* いま測っている中心の名前を明るくする */
    for (const [i, n] of NAMES.entries()) {
      const on = s.zone === i;
      c.globalAlpha = on ? 1 : 0.6;
      outlined(c, n, ((SPAN[i][0] + SPAN[i][1]) / 2) * w, h - 12, {
        color: ZONE[i],
        size,
        align: 'center',
        weight: on ? 700 : 500,
      });
    }
    c.globalAlpha = 1;
    for (const [i, v] of needs(this.table[s.way]).entries()) {
      const y = this.y(this.at(SPAN[i][1]));
      c.strokeStyle = 'rgba(255,255,255,.2)';
      c.lineWidth = 1;
      c.setLineDash([2, 5]);
      c.beginPath();
      c.moveTo(8, y);
      c.lineTo(SPAN[i][0] * w + (i ? 0 : 60), y);
      c.stroke();
      c.setLineDash([]);
      /* 「地球脱出」の文字の下では坂を上る弾の線が通るので、その分だけ上に置く */
      const lift = i ? 9 : this.low ? 14.5 : 16.5;
      outlined(c, `${LEAVES[i]} ${need(fromGround(v, s.alt))}${i < 2 ? '' : ' km/s'}`, 10, y - lift, {
        color: '#fff',
        size,
      });
    }
    for (const [name, zone, r, color] of [
      ['月', 0, 384400, '#cfcfca'],
      ['海王星', 1, 4.515e9, '#5f86ee'],
    ] as const) {
      const at = across(zone, r),
        x = at * w,
        y = this.y(this.at(at)) - 6;
      this.planet(c, x, y, 5, color);
      outlined(c, name, zone ? x : x + 3, zone ? y - 14 : y + 18, { size, align: 'center' });
    }
  }

  /** 真上に打ったときに届く高さ */
  private drawAim(c: G, s: SlopeState): void {
    const { w } = this,
      start = across(0, R_E + s.alt),
      top = height(s.speed),
      end = XS.find((x, i) => x >= start && this.level[i] > top + 1e-4) ?? 1,
      x = Math.max(end, start + 0.01) * w,
      y = this.y(top);
    c.strokeStyle = '#ffd24a';
    c.lineWidth = 1.6;
    c.setLineDash([5, 5]);
    c.beginPath();
    c.moveTo(start * w, this.y(this.at(start)) - 8);
    c.lineTo(start * w, y);
    c.lineTo(x, y);
    c.stroke();
    c.setLineDash([]);
    if (!this.low && !s.vertical && top < height(needs(this.table[s.way])[0]) - 0.05)
      outlined(c, '真上に打つと', x + 6, y, { color: '#ffd97a' });
  }

  private drawBall(c: G, s: SlopeState, dt: number): void {
    const { w } = this,
      start = across(0, R_E + s.alt),
      top = height(s.speed),
      r = this.low ? 5.5 : 7.5,
      over = (x: number): boolean => this.at(x) > top + 0.012;
    if (!s.ball) this.ballX = start;
    else {
      const { zone, far, color } = s.ball;
      /* 打ち出しの速さで届く高さより上には置かない（公転と逆へ打つと、坂の手前で太陽へ落ちていく） */
      const limit = (x: number): number => {
        if (!zone || !over(x)) return x;
        let a = start,
          b = x;
        for (let i = 0; i < 20; i++) {
          const m = (a + b) / 2;
          if (over(m)) b = m;
          else a = m;
        }
        return a;
      };
      this.ballX += (limit(across(zone, s.ball.r)) - this.ballX) * (1 - Math.exp(-dt * 14));
      const end = Math.max(this.ballX, limit(Math.min(far, 1)));
      c.strokeStyle = color;
      c.lineWidth = 3;
      c.lineCap = 'round';
      c.beginPath();
      for (let x = start; x < end; x += 0.004) c.lineTo(x * w, this.y(this.at(x)) - r);
      c.lineTo(end * w, this.y(this.at(end)) - r);
      c.stroke();
    }
    const x = this.ballX * w,
      y = this.y(this.at(this.ballX)) - r - 1;
    if (s.ball) {
      const g = c.createRadialGradient(x, y, 2, x, y, 22);
      g.addColorStop(0, 'rgba(255,255,255,.7)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, 22, 0, TAU);
      c.fill();
    }
    this.planet(c, x, y, r, '#f4f5f1');
  }
}
