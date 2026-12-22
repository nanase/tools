/** 立体図の視点と描画。ドラッグと矢印キーで回り、2 本指・Ctrl とホイール・ボタンで拡大する */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { addCar, addWalker } from './actors';
import { type Palette, readPalette } from './colors';
import type { Rule } from './driving';
import { paintGround } from './ground';
import { Mesh } from './mesh';
import { type Road, SIZE } from './road';
import type { SceneGL } from './scene-gl';
import { buildTown, SPAN } from './town';
import type { Traffic } from './traffic';

/** 初めの向きと、見下ろす角度 [rad] */
const HOME = { turn: -0.62, tilt: 0.66 } as const;
const TOP = { turn: 0, tilt: 1.5 } as const;
const TILT_MIN = 0.22;
const TILT_MAX = 1.5;
/** 視点までの距離 [m]。外径が 1 m 大きくなるごとに NEAR_PER_M 離れる */
const NEAR = 78;
const NEAR_PER_M = 0.85;
const DIST_MIN = 34;
const DIST_MAX = 120;
/** 真上から見るときに足す距離 */
const TOP_EXTRA = 14;
/** 縦長の図で離れる倍率 */
const TALL = 1.15;
/** 画角の半分 [rad] と、描く奥行きの範囲 [m] */
const HALF_FOV = 0.29;
const CLIP: readonly [number, number] = [2, 400];
/** 指で回し始めるまでの横の動き [px] */
const TURN_PX = 8;
/** 地面の絵の 1 辺の画素の数。大きさを変えている間は粗くする */
const PAINT = 4096;
const PAINT_QUICK = 1536;

/** 視点から見た座標への行列と、投影の行列の積（列の順） */
function viewMatrix(turn: number, tilt: number, dist: number, aspect: number): Float32Array<ArrayBuffer> {
  const f = 1 / Math.tan(HALF_FOV),
    [n, far] = CLIP,
    ct = Math.cos(tilt),
    st = Math.sin(tilt),
    s = Math.sin(turn),
    c = Math.cos(turn),
    /* 画面の右・上・手前が向く方向 */
    x = [c, -s, 0],
    y = [-st * s, -st * c, ct],
    z = [ct * s, ct * c, st],
    eye = z.map((v) => v * dist),
    dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    out = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    const [px, py, pz] = i < 3 ? [x[i], y[i], z[i]] : [-dot(x, eye), -dot(y, eye), -dot(z, eye)];
    out[i * 4] = (f / aspect) * px;
    out[i * 4 + 1] = f * py;
    out[i * 4 + 2] = ((far + n) / (n - far)) * pz + (i === 3 ? (2 * far * n) / (n - far) : 0);
    out[i * 4 + 3] = -pz;
  }
  return out;
}

export class View {
  private turn: number = HOME.turn;
  private tilt: number = HOME.tilt;
  private dist = NEAR;
  private matrix = new Float32Array(16);
  private palette: Palette = readPalette();
  private road: Road | null = null;
  private rule: Rule = 'none';
  private quick = false;
  private readonly paint = document.createElement('canvas');
  /** 図の大きさ [px]。隠れていれば 0 */
  width = 0;
  height = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gl: SceneGL,
    /** 見え方が変わって、描き直しが要る */
    private readonly onChange: () => void,
  ) {
    this.listen();
    new ResizeObserver(onChange).observe(canvas);
  }

  /** 道路と、路面の線を決めるルールを合わせる。quick なら地面を粗く描く */
  setRoad(road: Road, rule: Rule, quick = false): void {
    const old = this.road?.size,
      resized = old !== road.size;
    if (!resized && this.rule === rule && this.quick === quick) return;
    this.road = road;
    this.rule = rule;
    this.quick = quick;
    /* 拡大した分と真上からの距離を保ち、大きさの差だけ離れる */
    if (old === undefined) this.reframe();
    else this.dist = clamp(this.dist + (road.size - old) * NEAR_PER_M, DIST_MIN, DIST_MAX);
    this.rebuild(resized);
  }

  /** 配色が変わった */
  recolor(): void {
    this.palette = readPalette();
    this.rebuild(true);
  }

  /** 地面の絵を描き直す。town なら、動かない物も作り直す */
  private rebuild(town: boolean): void {
    const { road, paint, palette } = this;
    if (!road) return;
    const n = Math.min(this.quick ? PAINT_QUICK : PAINT, this.gl.maxPaint);
    paint.width = n;
    paint.height = n;
    const g = paint.getContext('2d'),
      k = n / (2 * SPAN);
    if (!g) return;
    g.setTransform(k, 0, 0, k, n / 2, n / 2);
    paintGround(g, road, palette, this.rule);
    this.gl.setGround(paint);
    if (town) {
      const m = new Mesh();
      buildTown(m, road, palette, g);
      this.gl.setTown(m);
    }
    this.onChange();
  }

  /* ---------- 視点 ---------- */

  private reframe(extra = 0): void {
    this.dist = NEAR + ((this.road?.size ?? SIZE) - SIZE) * NEAR_PER_M + extra;
  }

  home(): void {
    this.turn = HOME.turn;
    this.tilt = HOME.tilt;
    this.reframe();
    this.onChange();
  }

  top(): void {
    this.turn = TOP.turn;
    this.tilt = TOP.tilt;
    this.reframe(TOP_EXTRA);
    this.onChange();
  }

  /** 距離を k 倍にする */
  zoom(k: number): void {
    this.dist = clamp(this.dist * k, DIST_MIN, DIST_MAX);
    this.onChange();
  }

  private rotate(turn: number, tilt: number): void {
    this.turn += turn;
    this.tilt = clamp(this.tilt + tilt, TILT_MIN, TILT_MAX);
    this.onChange();
  }

  /** 平面の点 (x, y)・高さ z の、図の中の位置 [px]。視点の後ろなら null */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    const m = this.matrix,
      row = (i: number): number => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i],
      w = row(3);
    if (w <= 0) return null;
    return { x: ((1 + row(0) / w) / 2) * this.width, y: ((1 - row(1) / w) / 2) * this.height };
  }

  /** 前の手からの間 a（0〜1）を補って描く */
  draw(traffic: Traffic, a: number): void {
    const { canvas, palette } = this,
      { road, t } = traffic;
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    if (!this.width || !this.height) return;
    resizeCanvas(canvas, this.width, this.height, pixelRatio(2));
    const aspect = this.width / this.height,
      actors = new Mesh();
    this.matrix = viewMatrix(this.turn, this.tilt, this.dist * (aspect < 1.1 ? TALL : 1), aspect);
    for (const c of traffic.cars) if (Math.hypot(c.x, c.y) < SPAN - 6) addCar(actors, c, a, t, road, palette);
    for (const w of traffic.walkers) addWalker(actors, w, a, road, palette);
    this.gl.draw(this.matrix, actors, palette);
  }

  /* ---------- 操作 ---------- */

  private listen(): void {
    const { canvas } = this,
      at = new Map<number, { x: number; y: number }>(),
      apart = (): number => {
        const [a, b] = [...at.values()];
        return Math.hypot(a.x - b.x, a.y - b.y);
      };
    /* 縦に送る指で回さないよう、指では横に TURN_PX 動いてから回す */
    let turning = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      canvas.setPointerCapture(e.pointerId);
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      turning = e.pointerType !== 'touch';
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = at.get(e.pointerId);
      if (!p) return;
      const before = at.size === 2 ? apart() : 0,
        dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      if (at.size === 1 && !turning && Math.abs(dx) < TURN_PX) return;
      turning = true;
      p.x = e.clientX;
      p.y = e.clientY;
      if (at.size === 1) this.rotate(-dx * 0.006, dy * 0.005);
      else if (before) this.zoom(before / apart());
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(t, (e) => void at.delete(e.pointerId));
    /* ページを送るホイールは奪わない */
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        this.zoom(Math.exp(e.deltaY * 0.004));
      },
      { passive: false },
    );
    const KEYS: Readonly<Record<string, () => void>> = {
      ArrowLeft: () => this.rotate(-0.1, 0),
      ArrowRight: () => this.rotate(0.1, 0),
      ArrowUp: () => this.rotate(0, 0.06),
      ArrowDown: () => this.rotate(0, -0.06),
      '+': () => this.zoom(0.85),
      ';': () => this.zoom(0.85),
      '-': () => this.zoom(1 / 0.85),
      '0': () => this.home(),
    };
    canvas.addEventListener('keydown', (e) => {
      const f = KEYS[e.key];
      if (!f || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      f();
    });
  }
}
