/** 2 色の液晶の時計。電極の形を canvas に描き、R の値に電圧（0〜1）を入れる */
import { epochNow, nowDate } from '@lib/num/clock';
import { FONT, lean, MID, SEGS } from './digits';

export const CW = 1024;
export const CH = 448;
interface Slot {
  x: number;
  y: number;
  s: number;
}
/** 時・分の 4 桁と、秒の 2 桁。s は 1 桁の座標 1 あたりの画素数 */
const SLOTS: Slot[] = [
  { x: 34, y: 64, s: 16.4 },
  { x: 232, y: 64, s: 16.4 },
  { x: 474, y: 64, s: 16.4 },
  { x: 672, y: 64, s: 16.4 },
  { x: 864, y: 258.4, s: 5.6 },
  { x: 938, y: 258.4, s: 5.6 },
];
/** 拡大して見せる桁（分の一の位）と、その中心（画像の座標） */
export const DIGIT = 3;
export const DIGIT_MID = [SLOTS[DIGIT].x + 5 * SLOTS[DIGIT].s, SLOTS[DIGIT].y + 9 * SLOTS[DIGIT].s] as const;

export class Clock {
  readonly cv = document.createElement('canvas');
  /** 電極ごとの電圧。6 桁 × 7 と、コロン */
  readonly lv = new Float32Array(43);
  private readonly to = new Float32Array(43);
  constructor() {
    this.cv.width = CW;
    this.cv.height = CH;
  }
  /** d 桁目の i 番のセグメントの形と中心（画像の座標） */
  shape(d: number, i: number): [number, number][] {
    const o = SLOTS[d];
    return SEGS[i].map((p) => lean(p)).map(([x, y]) => [o.x + x * o.s, o.y + y * o.s]);
  }
  mid(d: number, i: number): [number, number] {
    const o = SLOTS[d];
    const [x, y] = lean(MID[i]);
    return [o.x + x * o.s, o.y + y * o.s];
  }
  show(t: string): void {
    [...t].forEach((c, i) => {
      for (let k = 0; k < 7; k++) this.to[i * 7 + k] = c !== ' ' && FONT[+c].includes('abcdefg'[k]) ? 1 : 0;
    });
    this.to[42] = 1;
  }
  /** 時刻を表示する。時の十の位の 0 は出さない */
  time(d = nowDate()): void {
    const p = (n: number): string => String(n).padStart(2, '0');
    this.show(String(d.getHours()).padStart(2, ' ') + p(d.getMinutes()) + p(d.getSeconds()));
  }
  private timer = 0;
  /** 次に秒の表示が変わるときに 1 回呼ぶ。重ねて頼むと、前の分は取り消す */
  next(fn: () => void): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(fn, 1005 - (epochNow() % 1000));
  }
  /** 実物と同じ数十ミリ秒の遅れで追う。変わっている間は true */
  step(dt: number): boolean {
    let on = false;
    for (let i = 0; i < 43; i++) {
      const d = this.to[i] - this.lv[i];
      if (!d) continue;
      this.lv[i] = Math.abs(d) < 0.01 ? this.to[i] : this.lv[i] + d * Math.min(1, dt / 0.035);
      on = true;
    }
    return on;
  }
  draw(): HTMLCanvasElement {
    const g = this.cv.getContext('2d') as CanvasRenderingContext2D;
    g.fillStyle = '#000';
    g.fillRect(0, 0, CW, CH);
    SLOTS.forEach((o, i) => {
      SEGS.forEach((s, k) => {
        const v = Math.round(this.lv[i * 7 + k] * 255);
        if (!v) return;
        g.fillStyle = `rgb(${v} ${v} ${v})`;
        g.beginPath();
        s.forEach((p, j) => {
          const [x, y] = lean(p);
          g[j ? 'lineTo' : 'moveTo'](o.x + x * o.s, o.y + y * o.s);
        });
        g.fill();
      });
    });
    const v = Math.round(this.lv[42] * 255);
    g.fillStyle = `rgb(${v} ${v} ${v})`;
    for (const y of [150, 268]) g.fillRect(436 - (y - 209) * 0.09, y - 14, 28, 28);
    return this.cv;
  }
}
