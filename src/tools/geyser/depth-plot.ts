/** 深さごとの水温と沸点のグラフ。断面図と同じ深さの目盛りで、縦穴の隣に描く */
import { clamp } from '@lib/num/clamp';
import { DEPTH, NECK } from './conduit';
import type { Moment } from './model';
import { BELOW, INK, type Overlay, SHADE } from './overlay';
import { tsat } from './steam';

/** 横軸の範囲 [°C] */
const COLD = 80,
  HOT = 130;
const WATER = '#5fd0ea',
  WATER_TEXT = '#8fe0f4',
  BOIL = '#ff8a4c',
  BOIL_TEXT = '#ffa677';
/** 縦穴の深さがこれより小さく映るときは、目盛りを粗くし、文字を省く [px] */
const SMALL = 330;
/** 画面の幅がこれより狭いときは、細いグラフにする [px] */
const NARROW = 560;

/** グラフの場所 [px]。描いていなければ null */
export interface PlotBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Point {
  y: number;
  temp: number;
  boil: number;
}

export class DepthPlot {
  /** 時間でならした水温・沸点・水面 */
  private temp: Float64Array | null = null;
  private boil = new Float64Array(0);
  private level = DEPTH;

  reset(): void {
    this.temp = null;
  }

  private follow(m: Moment, dt: number): Float64Array {
    if (!this.temp) {
      this.temp = Float64Array.from(m.temp);
      this.boil = Float64Array.from(m.boil);
      this.level = m.level;
    }
    const { temp, boil } = this,
      k = 1 - Math.exp(-7.7 * dt);
    for (let i = 0; i < m.n; i++) {
      temp[i] += (m.temp[i] - temp[i]) * k;
      boil[i] += (m.boil[i] - boil[i]) * k;
    }
    this.level += (m.level - this.level) * k;
    return temp;
  }

  /** グラフを置く場所を決める。縦穴の右に入らなければ左、どちらも狭ければ縦穴に重ねる */
  private place({ w, h, at, left, top: under }: Overlay): PlotBox | null {
    const narrow = w < NARROW,
      top = at(0, 0)[1],
      bottom = at(0, DEPTH)[1],
      tall = bottom - top,
      east = at(1.35, 12)[0],
      west = at(-1.1, 12)[0],
      room = w - east - (narrow ? 18 : 42);
    let width = narrow ? 136 : clamp(tall * 0.5, 188, 300);
    if (room < width && room > 134) width = room;
    const onLeft = room < width && west - width > 34 && !left,
      gap = narrow ? 34 : tall > SMALL ? 176 : 40,
      x = onLeft ? (narrow ? 8 : 12) : clamp(Math.max(east + 26, at(0, 7)[0] + gap), 8, w - width - (narrow ? 8 : 16)),
      y = clamp(top, Math.max(onLeft ? 98 : narrow ? 92 : 43, under && under + 50), h - 120),
      end = Math.min(bottom, h - (narrow ? 92 : BELOW));
    return end - y < 90 ? null : { x, y: y - 42, w: width, h: end - y + 50 };
  }

  draw(o: Overlay, m: Moment, dt: number): PlotBox | null {
    const temp = this.follow(m, dt),
      box = this.place(o);
    if (!box) return null;
    const { c, sans, at } = o,
      erupting = m.phase === 'erupt',
      top = box.y + 42,
      bottom = box.y + box.h - 8,
      L = box.x + 34,
      R = box.x + box.w - 16,
      x = (t: number): number => L + ((clamp(t, COLD, HOT) - COLD) / (HOT - COLD)) * (R - L),
      y = (d: number): number => at(0, d)[1],
      tall = y(DEPTH) - y(0),
      level = Math.max(0, this.level);
    c.fillStyle = SHADE;
    c.beginPath();
    c.roundRect(box.x, box.y, box.w, box.h, 8);
    c.fill();
    this.axes(o, box, { L, R, top, bottom, x, y, tall });

    const list = this.points(m, temp, level, y);
    c.save();
    c.beginPath();
    c.rect(0, top - 1, o.w, bottom - top + 2);
    c.clip();
    if (level < DEPTH) {
      const v = y(erupting ? 0 : level);
      c.fillStyle = 'rgb(82 196 221/.13)';
      c.fillRect(L, v, R - L, y(DEPTH) - v);
      if (!erupting) {
        c.strokeStyle = 'rgb(150 226 242/.9)';
        c.setLineDash([5, 4]);
        c.beginPath();
        c.moveTo(at(0.3, level)[0], v);
        c.lineTo(R, v);
        c.stroke();
        c.setLineDash([]);
      }
    }
    if (list.length > 1) this.curves(c, list, x, erupting);
    c.restore();
    if (level > DEPTH - 0.5 && !erupting) {
      c.textAlign = 'center';
      c.font = `12px ${sans}`;
      c.fillStyle = INK;
      c.fillText('溜まった水なし', (L + R) / 2, (top + bottom) / 2);
    }
    const seen = list.filter((p) => p.y > top + 14 && p.y < bottom - 14),
      p = seen[Math.floor(seen.length * 0.3)];
    if (p && (tall >= SMALL || erupting)) this.names(o, p, x, L, R, erupting);
    return box;
  }

  private axes(
    { c, sans }: Overlay,
    box: PlotBox,
    a: {
      L: number;
      R: number;
      top: number;
      bottom: number;
      x: (t: number) => number;
      y: (d: number) => number;
      tall: number;
    },
  ): void {
    const { L, R, top, bottom, x, y, tall } = a,
      line = (x0: number, y0: number, x1: number, y1: number): void => {
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
      };
    c.font = `11px ${sans}`;
    c.fillStyle = INK;
    c.strokeStyle = 'rgb(255 255 255/.14)';
    c.lineWidth = 1;
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.fillText('深さ m', box.x + 7, top - 26);
    c.textAlign = 'right';
    c.fillText('温度 °C', R + 8, top - 26);
    c.textAlign = 'center';
    for (let t = COLD; t <= HOT; t += box.w < 200 ? 20 : 10) {
      line(x(t), top, x(t), bottom);
      c.fillText(String(t), x(t), top - 8);
    }
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    const every = tall > 2400 ? 1 : tall > 1100 ? 2 : tall < SMALL ? 10 : 5;
    for (let d = 0; d <= DEPTH; d += every) {
      const v = y(d);
      if (v < top - 1 || v > bottom + 1) continue;
      line(L, v, R, v);
      c.fillText(String(d), L - 6, v);
    }
  }

  /** 底から水面までの点。水面では、狭い所の上の水の温度と、大気圧での沸点を結ぶ */
  private points(m: Moment, temp: Float64Array, level: number, y: (d: number) => number): Point[] {
    const list: Point[] = [],
      surface = tsat(m.c.patm);
    for (let i = 0; i < m.n; i++)
      if (m.depth[i] >= level - 0.01) list.push({ y: y(m.depth[i]), temp: temp[i], boil: this.boil[i] });
    const last = list.at(-1);
    if (m.phase === 'erupt') {
      if (last) list.push({ ...last, y: y(0) });
    } else if (level < NECK - 0.1) list.push({ y: y(level), temp: Math.min(m.upperTemp, surface), boil: surface });
    else if (last) list.push({ y: y(level), temp: last.temp, boil: surface });
    return list;
  }

  private curves(c: CanvasRenderingContext2D, list: Point[], x: (t: number) => number, erupting: boolean): void {
    const trace = (key: 'temp' | 'boil'): Path2D => {
        const p = new Path2D();
        for (const q of list) p.lineTo(x(q[key]), q.y);
        return p;
      },
      between = (part: Point[]): void => {
        c.beginPath();
        for (const q of part) c.lineTo(x(q.temp), q.y);
        for (const q of part.toReversed()) c.lineTo(x(q.boil), q.y);
        c.fill();
      };
    c.fillStyle = 'rgb(255 138 76/.2)';
    between(list);
    /* 水温が沸点を超えた深さを強く塗る */
    c.fillStyle = 'rgb(255 72 48/.85)';
    if (!erupting)
      for (let i = 1; i < list.length; i++) {
        const pair = list.slice(i - 1, i + 1);
        if (pair.every((p) => p.temp - p.boil > 0.12)) between(pair);
      }
    c.strokeStyle = BOIL;
    c.lineWidth = erupting ? 8 : 2.5;
    c.stroke(trace('boil'));
    c.strokeStyle = WATER;
    c.lineWidth = 3;
    c.stroke(trace('temp'));
  }

  private names(
    { c, sans }: Overlay,
    p: Point,
    x: (t: number) => number,
    L: number,
    R: number,
    erupting: boolean,
  ): void {
    c.font = `700 12px ${sans}`;
    c.lineWidth = 4;
    c.strokeStyle = SHADE;
    const put = (text: string, px: number, align: 'left' | 'right', color: string): void => {
      c.textAlign = align;
      c.strokeText(text, px, p.y);
      c.fillStyle = color;
      c.fillText(text, px, p.y);
    };
    if (!erupting) {
      put('水温', Math.max(L + 28, x(p.temp) - 8), 'right', WATER_TEXT);
      put('沸点', Math.min(x(p.boil) + 8, R - 26), 'left', BOIL_TEXT);
      return;
    }
    const text = '水温＝沸点',
      wide = c.measureText(text).width;
    if (x(p.boil) + 9 + wide < R) put(text, x(p.boil) + 9, 'left', '#fff');
    else put(text, Math.max(L + wide + 2, x(p.boil) - 9), 'right', '#fff');
  }
}
