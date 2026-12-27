/** 空の絵と、その上の操作。太陽をつまんで高さを変え、空を押して色を調べる向きを選び、ほかの所を引いて向きを変える */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { $ } from '@lib/ui/dom';
import { BODY } from './air';
import { SUN } from './globe';
import { type Look, look } from './scatter';
import type { SkyGL } from './sky-gl';
import { N, tone, toRgb } from './spectrum';
import { basis, cd, dip, dir, dot, enter, exposure, RAD, type Shot, SPACE, sky, type V3, view } from './view';

export interface PhotoHooks {
  sun(v: number): void;
  turn(az: number, el: number): void;
  pick(az: number, el: number): void;
}
/** この幅まで動かさなければ、押しただけとみなす [px] */
const SLOP = 5;
/** 太陽をつまめる広さ [px]。指では画面のスクロールと区別するため、マークの上だけにする */
const GRAB = { mouse: 40, touch: 24 } as const;
const clampEl = (v: number): number => Math.max(-10, Math.min(80, v));

export class PhotoView {
  readonly cv: HTMLCanvasElement;
  /** 色を調べる向き [°] */
  at = { az: 21, el: 17 };
  /** いまの絵の露出 */
  ev = 1;
  /** 目で見た暗さと色で描く */
  bare = false;
  private readonly over: HTMLElement;
  private readonly sunEl: HTMLElement;
  private readonly aim: HTMLElement;
  constructor(
    box: HTMLElement,
    private s: Shot,
    act: PhotoHooks,
  ) {
    this.cv = $<HTMLCanvasElement>('canvas', box);
    this.over = $('.sky-over', box);
    this.sunEl = $('.sky-sun', box);
    this.aim = $('.sky-aim', box);
    this.bind(act);
  }
  private bind(act: PhotoHooks): void {
    let mode: '' | 'sun' | 'tap' | 'turn' = '',
      id = -1,
      [x0, y0, a0, e0] = [0, 0, 0, 0];
    const where = (e: PointerEvent): [number, number] => {
      const r = this.over.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    this.over.addEventListener('pointerdown', (e) => {
      if (e.button || id >= 0) return;
      [x0, y0] = where(e);
      [a0, e0, id] = [this.s.az, this.s.el, e.pointerId];
      const p = this.proj(dir(0, this.s.sun)),
        near = e.pointerType === 'touch' ? GRAB.touch : GRAB.mouse;
      mode = p && this.s.h <= SPACE && Math.hypot(p[0] - x0, p[1] - y0) < near ? 'sun' : 'tap';
      if (mode === 'sun') e.preventDefault();
      /* 絵の外で離しても、終わりのイベントを受ける */
      this.over.setPointerCapture(id);
    });
    this.over.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const [x, y] = where(e);
      if (mode === 'sun') return act.sun(Math.max(SUN[0], Math.min(SUN[1], this.ray(x, y).el)));
      if (mode === 'tap' && Math.hypot(x - x0, y - y0) > SLOP) mode = 'turn';
      if (mode === 'turn' && this.s.h <= SPACE) {
        const k = this.s.fov / this.over.clientHeight;
        act.turn(a0 - (x - x0) * k, clampEl(e0 + (y - y0) * k));
      }
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      if (mode === 'tap' && e.type === 'pointerup') {
        const v = this.ray(x0, y0);
        if (v.el > 0 || this.s.h > SPACE) act.pick(v.az, v.el);
      }
      mode = '';
      id = -1;
    };
    this.over.addEventListener('pointerup', end);
    this.over.addEventListener('pointercancel', end);
    this.over.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!d || this.s.h > SPACE || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      /* 向きと一緒に、色を調べる向きも動かす */
      const el = clampEl(this.s.el + d[1] * 3);
      act.pick(this.at.az + d[0] * 5, Math.max(1, Math.min(89, this.at.el + el - this.s.el)));
      act.turn(this.s.az + d[0] * 5, el);
    });
  }
  /** 画面の位置 → 向き [°] */
  private ray(x: number, y: number): { az: number; el: number } {
    const w = this.over.clientWidth,
      h = this.over.clientHeight,
      t = Math.tan((this.s.fov * RAD) / 2),
      b = basis(this.s),
      X = ((2 * x - w) / h) * t,
      Y = (1 - (2 * y) / h) * t,
      v = [0, 1, 2].map((i) => b[0][i] * X + b[1][i] * Y + b[2][i]);
    return { az: Math.atan2(v[0], v[2]) / RAD, el: Math.asin(v[1] / Math.hypot(...v)) / RAD };
  }
  /** 向き → 画面の位置。カメラの後ろなら null */
  private proj(v: V3): [number, number] | null {
    const b = basis(this.s),
      z = dot(v, b[2]),
      k = this.over.clientHeight / 2 / Math.tan((this.s.fov * RAD) / 2);
    if (z < 0.05) return null;
    return [this.over.clientWidth / 2 + (dot(v, b[0]) / z) * k, this.over.clientHeight / 2 - (dot(v, b[1]) / z) * k];
  }
  /** 選んだ向きから届く光 */
  picked(): Look {
    const v = dir(this.at.az, this.at.el);
    if (this.s.h <= BODY[this.s.air.planet].top) return view(this.s, v, 48);
    const k = sky(this.s.air),
      sun = dir(0, this.s.sun);
    const e = enter(this.s, v);
    if (!e) return { L: new Float64Array(N), T: new Float64Array(N).fill(1), ground: false, d: 0 };
    return look(k.o, k.ms, e.h - 0.01, dot(v, e.up), dot(sun, e.up), dot(v, sun), 48);
  }
  /** 絵に写っている色 */
  color(l: ArrayLike<number>): string {
    return `rgb(${tone(toRgb(l), this.ev, this.bare ? cd(this.s) : 0).join(' ')})`;
  }
  draw(s: Shot, gl: SkyGL | null): void {
    this.s = s;
    const w = this.cv.clientWidth,
      h = this.cv.clientHeight;
    if (!w || !h) return;
    this.ev = exposure(s, sky(s.air), this.bare);
    if (gl) {
      const d = pixelRatio(1.5);
      resizeCanvas(this.cv, w, h, d);
      const g = this.cv.getContext('2d');
      if (g) gl.draw(s, this.cv.width, this.cv.height, g, 0, 0, { ev: this.ev, bare: this.bare });
    }
    const put = (el: HTMLElement, p: [number, number] | null, on: boolean): void => {
      const ok = on && !!p && p[0] > 4 && p[0] < w - 4 && p[1] > 4 && p[1] < h - 4;
      el.hidden = !ok;
      if (ok) {
        el.style.left = `${p[0]}px`;
        el.style.top = `${p[1]}px`;
      }
    };
    put(this.sunEl, this.proj(dir(0, s.sun)), !!gl && s.h <= SPACE && s.sun > -0.05 - dip(s.air.planet, s.h));
    put(this.aim, this.proj(dir(this.at.az, this.at.el)), !!gl);
  }
}
