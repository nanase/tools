/** かめの輪郭の点。図の上でドラッグして、かめの形・高さ・水の深さを変える */
import { clamp } from '@lib/num/clamp';
import { svgEl } from '@lib/ui/dom';
import { type Cam, toPlane, toScreen } from './camera';
import { CEIL, CURVES, type Curve, type Jar, radiusAt, type ShapeId, smooth } from './shapes';

/** 幅を変える点の高さ（底が 0、天井が 1） */
const YS = [0, 0.26, 0.54, 0.8, 0.965] as const;
export const WIDTHS = YS.length;
const NAMES = ['下端の幅', '下の幅', '中ほどの幅', '上の幅', '天井の幅', '高さ', '水の深さ'] as const;
/** 高さと水の深さの点の番号 */
const HEIGHT = 5,
  WATER = 6;
/** 点の半径の下限と、水面の上に残す高さ [cm] */
export const THIN = 4,
  AIR = 12;

/** 画面に出す水の深さ [cm]。条件の行と同じ 0.5 cm 刻みにする */
export const depthOf = (w: number): number => Math.round(w * 2) / 2;

export interface Limits {
  /** 最大の半径・高さ・水の深さの範囲 [cm] */
  a: readonly [number, number];
  h: readonly [number, number];
  w: readonly [number, number];
}

/** 点の値だけを持つ、図に依らない部分 */
export class Outline {
  /** 点の半径 [cm] */
  r: number[] = [];
  /** 見本のまま使っている形。点を動かすと null */
  preset: ShapeId | null = null;
  constructor(
    readonly lim: Limits,
    id: ShapeId,
    a: number,
    public h: number,
    public w: number,
  ) {
    this.use(id, a);
  }
  /** いちばん広い所の半径 [cm] */
  get a(): number {
    return Math.max(...this.r);
  }
  /** 見本の形にする。大きさは変えない */
  use(id: ShapeId, a = this.a): void {
    this.preset = id;
    this.r = YS.map((y) => Math.max(THIN, radiusAt(CURVES[id], y) * a));
  }
  /** 形を保って、いちばん広い所の半径を変える */
  widen(a: number): void {
    const k = a / this.a;
    this.r = this.r.map((x) => Math.max(THIN, x * k));
  }
  /** 高さと水の深さを変える。水面の上に AIR だけ残す */
  size(h: number, w: number): void {
    this.h = clamp(h, ...this.lim.h);
    this.w = Math.min(clamp(w, ...this.lim.w), this.h - AIR);
  }
  jar(): Jar {
    const { a, r, h, w } = this;
    let curve: Curve;
    if (this.preset) curve = CURVES[this.preset];
    else {
      const top = r[WIDTHS - 1] / a;
      curve = [
        ...smooth([...r.map((x, i): [number, number] => [x / a, YS[i]]), [top * 0.93, 0.995]], 5),
        [top * 0.88, 1],
        [0, 1],
      ];
    }
    return { curve, a, h, w };
  }
  /** i 番目の点の値 [cm]。幅は直径 */
  get(i: number): number {
    return i < WIDTHS ? this.r[i] * 2 : i === HEIGHT ? this.h : this.w;
  }
  set(i: number, v: number): void {
    if (i === HEIGHT) this.size(v, this.w);
    else if (i === WATER) this.size(this.h, v);
    else {
      const [lo, hi] = this.lim.a;
      this.r[i] = clamp(v / 2, i === WIDTHS - 1 ? THIN : lo * 0.6, hi);
      /* いちばん広い所が下限より細くならないようにする */
      if (this.a < lo) this.r[i] = lo;
      this.preset = null;
    }
  }
}

export class Editor {
  /** ドラッグしている点の番号。なければ −1 */
  drag = -1;
  /** 矢印キーで動かしている点の番号。なければ −1 */
  private key = -1;
  private readonly dots: SVGElement[];
  private readonly line: SVGElement;
  /** view は、かめを引数にして今の見る位置を返す。onChange の done は、ドラッグかキーの操作が終わったか */
  constructor(
    private readonly svg: SVGSVGElement,
    readonly shape: Outline,
    private readonly view: (jar: Jar) => Cam,
    private readonly onChange: (done: boolean) => void,
  ) {
    this.line = svgEl('path', { class: 'sk-ln' }, svg);
    this.dots = NAMES.map((n, i) => this.dot(n, i));
  }
  /** 高さの点を動かしている */
  get tall(): boolean {
    return this.drag === HEIGHT || this.key === HEIGHT;
  }
  private dot(name: string, i: number): SVGElement {
    const up = i >= WIDTHS,
      g = svgEl(
        'g',
        {
          class: up ? 'sk-dv' : 'sk-dh',
          tabindex: 0,
          role: 'slider',
          'aria-label': name,
          'aria-orientation': up ? 'vertical' : 'horizontal',
        },
        this.svg,
      );
    svgEl('circle', { class: 'sk-hit', r: 20 }, g);
    svgEl('circle', { class: 'sk-dot', r: 8 }, g);
    svgEl('path', { d: up ? 'M-3 -13L0 -17L3 -13M-3 13L0 17L3 13' : 'M-13 -3L-17 0L-13 3M13 -3L17 0L13 3' }, g);
    if (up) svgEl('text', { x: 16, y: 5 }, g, name);
    g.addEventListener('pointerdown', (e) => {
      this.drag = i;
      g.setPointerCapture(e.pointerId);
      g.focus({ preventScroll: true });
      e.preventDefault();
    });
    g.addEventListener('pointermove', (e) => {
      if (this.drag === i) this.move(i, e);
    });
    for (const t of ['pointerup', 'pointercancel'])
      g.addEventListener(t, () => {
        if (this.drag !== i) return;
        this.drag = -1;
        this.onChange(true);
      });
    g.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const was = this.shape.get(i);
      this.shape.set(i, was + d);
      if (this.shape.get(i) === was) return;
      this.key = i;
      this.onChange(false);
    });
    /* キーを押し続けている間は、形だけを変える */
    for (const t of ['keyup', 'blur'])
      g.addEventListener(t, () => {
        if (this.key !== i) return;
        this.key = -1;
        this.onChange(true);
      });
    return g;
  }
  private move(i: number, e: PointerEvent): void {
    const { shape: s } = this,
      box = this.svg.getBoundingClientRect(),
      at = (j: Jar): [number, number] =>
        toPlane(this.view(j), e.clientX - box.left, e.clientY - box.top, box.width, box.height);
    if (i !== HEIGHT) {
      const [x, y] = at(s.jar());
      s.set(i, i < WIDTHS ? Math.abs(x) * 2 : y - (CEIL - s.h));
    } else {
      /* 高さを変えると図の中心も動くので、点が指の下に来る高さを探す */
      let h = s.h;
      for (let k = 0; k < 20; k++) h = clamp(h + (CEIL - h - at({ ...s.jar(), h })[1]) * 0.7, ...s.lim.h);
      s.set(i, h);
    }
    this.onChange(false);
  }
  place(c: Cam, w: number, h: number): void {
    const { shape: s } = this,
      j = s.jar(),
      y0 = CEIL - s.h,
      half = (y: number): number => radiusAt(j.curve, y) * j.a,
      P = YS.map((y, i) => toScreen(c, s.preset ? half(y) : s.r[i], y0 + Math.max(0.6, y * s.h), w, h));
    P.push(toScreen(c, half(0) * 0.16, y0 - 0.4, w, h), toScreen(c, -half(s.w / s.h) * 0.8, y0 + s.w, w, h));
    const { lim } = s,
      range = (i: number): readonly [number, number] =>
        i < WIDTHS ? [(i === WIDTHS - 1 ? THIN : lim.a[0] * 0.6) * 2, lim.a[1] * 2] : i === HEIGHT ? lim.h : lim.w;
    this.dots.forEach((g, i) => {
      const v = i === WATER ? String(depthOf(s.w)) : s.get(i).toFixed(0),
        [lo, hi] = range(i);
      g.setAttribute('transform', `translate(${P[i][0]} ${P[i][1]})`);
      g.setAttribute('aria-valuemin', String(lo));
      g.setAttribute('aria-valuemax', String(hi));
      g.setAttribute('aria-valuenow', v);
      g.setAttribute('aria-valuetext', `${v} cm`);
    });
    const pt = ([r, y]: readonly [number, number]): string =>
      toScreen(c, r * j.a, y0 + y * s.h, w, h)
        .map((q) => q.toFixed(1))
        .join(' ');
    this.line.setAttribute('d', `M${j.curve.map(pt).join('L')}`);
  }
}
