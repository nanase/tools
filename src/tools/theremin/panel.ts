/** 操作パネルの絵。横が音の高さ、縦が音の大きさ。曲のガイドの丸・指の位置・音の跡を重ねる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { isBlack } from '@lib/music/note';
import { nowS } from '@lib/num/clock';
import { RM } from '@lib/ui/motion';
import { C1, C3, font, INK, mono, put, SUB } from './chain';
import { fmtHz, kana } from './field';
import type { Note } from './guide';
import { FLOOR, type Perf, TRAIL } from './play';

/** 先の音をいくつまで見せるか */
const AHEAD = 4;
const TAU = Math.PI * 2;

export class Panel {
  w = 1;
  h = 1;
  private L = 30;
  private R = 8;
  private T = 12;
  private K = 46;
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly p: Perf,
  ) {}
  get step(): number {
    return (this.w - this.L - this.R) / (this.p.guide.hi - this.p.guide.lo + 1);
  }
  private get bottom(): number {
    return this.h - this.K;
  }
  x(m: number): number {
    return this.L + (m - this.p.guide.lo + 0.5) * this.step;
  }
  y(v: number): number {
    return this.bottom - v * (this.bottom - this.T);
  }
  /** 画面の位置から、音の高さと大きさ */
  at(x: number, y: number): { m: number; v: number } {
    const { lo, hi } = this.p.guide;
    return {
      m: Math.max(lo - 0.5, Math.min(hi + 0.5, (x - this.L) / this.step + lo - 0.5)),
      v: Math.max(0, Math.min(1, (this.bottom - y) / (this.bottom - this.T))),
    };
  }
  /** 丸の半径。合ったとみなす幅と同じにする */
  get r(): number {
    return this.p.tol * this.step;
  }
  resize(): void {
    this.w = this.cv.clientWidth;
    this.h = this.cv.clientHeight;
    const s = this.step;
    /* 狭い画面では、丸が指で押せる大きさになるように幅を広げる */
    this.p.tol = Math.min(0.85, Math.max(0.5, 15 / s));
    this.p.tv = (this.r * 1.2) / (this.bottom - this.T);
  }
  draw(): void {
    if (this.cv.clientWidth !== this.w || this.cv.clientHeight !== this.h) this.resize();
    const { p, w, h, bottom: B, T, step } = this,
      G = p.guide,
      g = fitContext(this.cv, w, h, pixelRatio(2));
    if (!g || w < 10) return;
    this.resize();
    g.clearRect(0, 0, w, h);
    const live = p.shown.on && p.touched,
      now = nowS(),
      key = Math.round(p.m);
    /* ---------- 地: 鍵ごとの縦の列と、鍵盤 ---------- */
    for (let m = G.lo; m <= G.hi; m++) {
      const x = this.x(m) - step / 2,
        bl = isBlack(m);
      g.fillStyle = bl ? '#14191c' : '#1d2327';
      g.fillRect(x, T, step, B - T);
      if (m % 12 === 0 || m % 12 === 5) {
        g.fillStyle = '#343d43';
        g.fillRect(x - 0.5, T, 1, B - T);
      }
    }
    /* 鍵盤: 黒鍵は短く、白鍵は隣の黒鍵の下まで広げる */
    const top = B + 4,
      tall = this.K - 9,
      short = tall * 0.58;
    for (const black of [false, true])
      for (let m = G.lo; m <= G.hi; m++) {
        if (isBlack(m) !== black) continue;
        const l = black ? 0.5 : isBlack(m - 1) && m > G.lo ? 1 : 0.5,
          r = black ? 0.5 : isBlack(m + 1) && m < G.hi ? 1 : 0.5,
          on = live && m === key;
        g.fillStyle = on ? C3 : black ? '#20262a' : '#e4e5df';
        g.beginPath();
        g.roundRect(this.x(m) - l * step + 0.75, top, (l + r) * step - 1.5, black ? short : tall, [0, 0, 3, 3]);
        g.fill();
        if (!black && (step > 14 || m % 12 === 0 || m % 12 === 7))
          put(
            g,
            kana(m),
            this.x(m) + ((r - l) / 2) * step,
            h - 9,
            font(step > 24 ? 12 : 10.5, 650),
            on ? '#22150c' : '#454c50',
            'center',
          );
      }
    /* 大きさ: 上ほど明るい */
    const gr = g.createLinearGradient(0, T, 0, B);
    gr.addColorStop(0, 'rgb(255 255 255 / .07)');
    gr.addColorStop(1, 'rgb(0 0 0 / .28)');
    g.fillStyle = gr;
    g.fillRect(this.L, T, w - this.L - this.R, B - T);
    g.fillStyle = 'rgb(0 0 0 / .35)';
    g.fillRect(this.L, this.y(FLOOR), w - this.L - this.R, B - this.y(FLOOR));
    put(g, '大', this.L - 9, T + 13, font(12, 650), SUB, 'right');
    put(g, '小', this.L - 9, B - 5, font(12, 650), SUB, 'right');
    g.fillStyle = '#4b555b';
    g.beginPath();
    g.moveTo(this.L - 22, T + 22);
    g.lineTo(this.L - 8, T + 22);
    g.lineTo(this.L - 14.6, B - 22);
    g.lineTo(this.L - 15.4, B - 22);
    g.fill();
    put(g, '音', this.L - 15, (T + B) / 2 - 3, font(12, 650), INK, 'center');
    put(g, '量', this.L - 15, (T + B) / 2 + 12, font(12, 650), INK, 'center');
    /* ---------- 音の跡 ---------- */
    g.save();
    g.beginPath();
    g.rect(this.L, 0, w - this.L - this.R, B);
    g.clip();
    for (let i = 1; i < p.trail.length; i++) {
      const a = p.trail[i - 1],
        b = p.trail[i];
      if (!a.on || !b.on) continue;
      g.strokeStyle = `rgb(255 138 76 / ${0.4 * Math.max(0, 1 - (now - b.t) / TRAIL)})`;
      g.lineWidth = 2 + 7 * b.v;
      g.beginPath();
      g.moveTo(this.x(a.m), this.y(a.v));
      g.lineTo(this.x(b.m), this.y(b.v));
      g.stroke();
    }
    g.restore();
    if (p.auto && G.notes.length) this.dots(g, p.now.i, now, true);
    else if (G.notes.length) this.dots(g, G.i, now, false);
    this.cursor(g, now);
    this.words(g, live);
  }
  private ring(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
  }
  /** ガイドの丸。i が次の音 */
  private dots(g: CanvasRenderingContext2D, i: number, now: number, demo: boolean): void {
    const { p } = this,
      { notes, cur } = p.guide,
      R = this.r,
      pos = (n: Note): [number, number] => [this.x(n.m), this.y(n.v)];
    /* つなぐ線: いまの音 → 次 → その先 */
    const from = !demo && cur >= 0 ? cur : i;
    for (let j = Math.min(notes.length - 1, i + AHEAD); j > from; j--) {
      const a = pos(notes[j - 1]),
        b = pos(notes[j]),
        k = 1 - (j - i) / (AHEAD + 1),
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
        ra = j - 1 === i || j - 1 === cur ? R : R * 0.62,
        rb = j === i ? R : R * 0.62;
      if (l < ra + rb) continue;
      g.strokeStyle = `rgb(242 194 48 / ${(j === i ? 0.75 : 0.42) * k})`;
      g.lineWidth = j === i ? 2.5 : 1.5;
      g.setLineDash(j === i ? [] : [3, 5]);
      g.beginPath();
      g.moveTo(a[0] + ((b[0] - a[0]) * ra) / l, a[1] + ((b[1] - a[1]) * ra) / l);
      g.lineTo(b[0] - ((b[0] - a[0]) * rb) / l, b[1] - ((b[1] - a[1]) * rb) / l);
      g.stroke();
      g.setLineDash([]);
      if (j === i && l > ra + rb + 14) {
        /* 次の音へ向かう矢じり */
        const ux = (b[0] - a[0]) / l,
          uy = (b[1] - a[1]) / l,
          ex = b[0] - ux * (rb + 3),
          ey = b[1] - uy * (rb + 3);
        g.fillStyle = C1;
        g.beginPath();
        g.moveTo(ex, ey);
        g.lineTo(ex - ux * 11 - uy * 6, ey - uy * 11 + ux * 6);
        g.lineTo(ex - ux * 11 + uy * 6, ey - uy * 11 - ux * 6);
        g.fill();
      }
    }
    /* 先の音は、番号を付けて薄く */
    for (let j = Math.min(notes.length - 1, i + AHEAD - 1); j > i; j--) {
      const [x, y] = pos(notes[j]),
        k = 1 - (j - i) / (AHEAD + 0.5);
      if (notes.slice(i, j).some((n) => n.m === notes[j].m && Math.abs(n.v - notes[j].v) < 0.05)) continue;
      /* 次の丸に重なるほど近い、3 つ以上先の音は、近づくまで出さない */
      if (j > i + 1 && Math.hypot(x - pos(notes[i])[0], y - pos(notes[i])[1]) < R * 1.7 + 6) continue;
      this.ring(g, x, y, Math.max(8, R * 0.62));
      g.fillStyle = '#191e21';
      g.fill();
      g.strokeStyle = `rgb(214 205 170 / ${0.8 * k})`;
      g.lineWidth = 1.5;
      g.stroke();
      put(g, `${j - i + 1}`, x, y + 4, mono(11), `rgb(226 222 205 / ${0.35 + 0.6 * k})`, 'center');
    }
    /* いま鳴らしている音。長さの目安が輪を 1 周する */
    const c = notes[demo ? i : cur];
    if (c) {
      const [x, y] = pos(c),
        k = demo ? p.now.k : p.guide.age / (c.b * p.guide.spb);
      this.ring(g, x, y, R);
      g.fillStyle = 'rgb(255 138 76 / .3)';
      g.fill();
      g.strokeStyle = 'rgb(255 138 76 / .35)';
      g.lineWidth = 4;
      g.stroke();
      g.strokeStyle = C3;
      g.beginPath();
      g.arc(x, y, R, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0, Math.min(1, k)));
      g.stroke();
    }
    if (demo) return;
    const n = notes[i];
    if (!n) return;
    const [x, y] = pos(n),
      beat = RM.matches ? 0.3 : 0.5 + 0.5 * Math.sin(now * 4.2);
    g.fillStyle = 'rgb(242 194 48 / .1)';
    g.fillRect(x - R, this.T, 2 * R, this.bottom - this.T);
    this.ring(g, x, y, R + 3 + 5 * beat);
    g.strokeStyle = `rgb(242 194 48 / ${0.42 - 0.34 * beat})`;
    g.lineWidth = 2;
    g.stroke();
    this.ring(g, x, y, R);
    g.fillStyle = `rgb(242 194 48 / ${0.2 + 0.5 * p.guide.k})`;
    g.fill();
    g.strokeStyle = C1;
    g.lineWidth = 3;
    g.stroke();
    /* 音の名前は、指に隠れないように丸の上へ */
    /* 同じ高さが続くときは丸の横に書き、左上の音の名前と重ねない */
    const again = n.same && i > 0,
      s = again ? `もう一度 ${kana(n.m)}` : kana(n.m),
      f = font(again ? 14 : 18, 700),
      side = x > this.w - 130 ? -1 : 1;
    g.font = f;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgb(16 20 23 / .9)';
    g.lineWidth = 5;
    const al: CanvasTextAlign = !again ? 'center' : side > 0 ? 'left' : 'right',
      tx = again ? x + side * (R + 10) : x,
      ty = again ? y + 5 : y - R - 10 < this.T + 14 ? y + R + 24 : y - R - 10;
    g.textAlign = al;
    g.strokeText(s, tx, ty);
    put(g, s, tx, ty, f, C1, al);
  }
  private cursor(g: CanvasRenderingContext2D, now: number): void {
    const { p } = this,
      s = p.shown;
    if (p.touched && !p.on && !(p.auto ? s.on : p.aim)) return;
    const x = this.x(p.m),
      y = this.y(s.v),
      ghost = !p.touched;
    if (s.on && !ghost) {
      g.fillStyle = 'rgb(255 138 76 / .55)';
      g.fillRect(x - 0.75, y, 1.5, this.bottom - y + 4);
      const q = g.createRadialGradient(x, y, 2, x, y, 26);
      q.addColorStop(0, 'rgb(255 160 100 / .75)');
      q.addColorStop(1, 'rgb(255 138 76 / 0)');
      g.fillStyle = q;
      this.ring(g, x, y, 26);
      g.fill();
    }
    if (ghost && s.on) {
      const u = RM.matches ? 0.4 : (now * 1.6) % 1;
      this.ring(g, x, y, 8 + 20 * u);
      g.strokeStyle = `rgb(255 255 255 / ${0.6 * (1 - u)})`;
      g.lineWidth = 2;
      g.stroke();
    }
    this.ring(g, x, y, ghost && !s.on ? 9 : 7);
    g.fillStyle = ghost ? `rgb(255 255 255 / ${s.on ? 0.9 : 0.5})` : '#fff';
    g.fill();
    g.strokeStyle = s.on && !ghost ? C3 : 'rgb(20 24 27 / .8)';
    g.lineWidth = 2.5;
    g.stroke();
  }
  private words(g: CanvasRenderingContext2D, live: boolean): void {
    const { p } = this,
      x = this.L + 12;
    g.lineJoin = 'round';
    const line = (s: string, y: number, f: string, c: string): void => {
      g.font = f;
      g.textAlign = 'left';
      g.strokeStyle = 'rgb(20 25 28 / .85)';
      g.lineWidth = 5;
      g.strokeText(s, x, y);
      put(g, s, x, y, f, c);
    };
    if (live) {
      line(kana(p.m), this.T + 34, font(28, 700), INK);
      line(`${fmtHz(p.hz)} Hz`, this.T + 54, font(13), SUB);
    } else if (p.touched && p.guide.done) {
      line('最後まで弾きました', this.T + 26, font(15, 650), INK);
      line('もう一度押すと、最初の音に戻ります', this.T + 48, font(13), SUB);
    } else if (!p.touched)
      line(
        p.guide.notes.length ? '黄色い丸へ、押したまま動かします' : '押したまま動かすと鳴ります',
        this.T + 24,
        font(14, 600),
        INK,
      );
  }
}

/** 曲の全体。弾いた所・次の音・残りを、音の高さと長さの図で見せる */
export function drawStrip(cv: HTMLCanvasElement, p: Perf): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = fitContext(cv, w, h, pixelRatio(2)),
    { notes, i, lo, hi } = p.guide;
  if (!g || !w) return;
  const css = getComputedStyle(cv),
    len = p.beats || 1,
    at = p.auto ? p.now.i : i;
  g.clearRect(0, 0, w, h);
  notes.forEach((n, j) => {
    const x = 6 + ((w - 12) * n.at) / len,
      b = ((w - 12) * n.b) / len,
      y = h - 8 - ((h - 16) * (n.m - lo - 1)) / (hi - lo - 2);
    g.fillStyle = j < at ? css.getPropertyValue('--c-done') : css.getPropertyValue('--c-rest');
    if (j === at) {
      g.fillStyle = css.getPropertyValue('--c-next');
      g.globalAlpha = 0.22;
      g.fillRect(x - 1, 0, Math.max(4, b), h);
      g.globalAlpha = 1;
    }
    g.beginPath();
    g.roundRect(x, y - 2.5, Math.max(2.5, b - 1.5), 5, 2);
    g.fill();
  });
}
/** 曲の全体の図でクリックした位置の音の番号 */
export function stripAt(cv: HTMLElement, p: Perf, x: number): number {
  const t = ((x - 6) / (cv.clientWidth - 12)) * p.beats,
    { notes } = p.guide,
    i = notes.findIndex((n) => t < n.at + n.b);
  return i < 0 ? notes.length - 1 : i;
}
