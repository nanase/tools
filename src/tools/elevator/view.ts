/** ビルの立体図。視点の操作と、1 コマの描画 */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { Mesh } from '@lib/street/mesh';
import { widthQuery } from '@lib/ui/breakpoints';
import { addCar, addLamps, addPerson, building, H, NARROW, type Size, W, WIDE } from './building';
import { type Palette, readPalette } from './colors';
import type { BuildingGL } from './gl';
import type { Labels, Project } from './labels';
import type { Lift } from './lift';
import { People } from './people';

/** 画角の半分 [rad] */
const HALF = 0.16;
/** 縦長とみなす、幅と高さの比 */
const TALL_ASPECT = 0.95;
/** 初めの視点。turn は横、tilt は縦の向き [rad] */
const HOME = { turn: -0.3, tilt: 0.13 } as const;
const HOME_TALL = { turn: -0.22, tilt: 0.13 } as const;
const TURN = 1;
const TILT: readonly [number, number] = [-0.05, 0.7];
const ZOOM = 4;
/** 広い画面で、図の左に重なる操作の幅 [px] */
const PANEL = 296;
/** 指で回し始めるまでの横の動き [px] */
const TURN_PX = 8;

/** at を見て、横に turn・上から tilt 傾けて dist だけ離れた投影の行列（列の順） */
export function camera(
  turn: number,
  tilt: number,
  dist: number,
  aspect: number,
  at: readonly number[],
): Float32Array<ArrayBuffer> {
  const f = 1 / Math.tan(HALF),
    near = dist * 0.2,
    far = dist * 3,
    [ct, st, s, c] = [Math.cos(tilt), Math.sin(tilt), Math.sin(turn), Math.cos(turn)],
    /* 画面の右・上・手前が向く方向。正面は −y の側 */
    x = [c, s, 0],
    z = [s * ct, -c * ct, st],
    y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]],
    eye = z.map((v, i) => at[i] + v * dist),
    dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    out = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    const [px, py, pz] = i < 3 ? [x[i], y[i], z[i]] : [-dot(x, eye), -dot(y, eye), -dot(z, eye)];
    out[i * 4] = (f / aspect) * px;
    out[i * 4 + 1] = f * py;
    out[i * 4 + 2] = ((far + near) / (near - far)) * pz + (i === 3 ? (2 * far * near) / (near - far) : 0);
    out[i * 4 + 3] = -pz;
  }
  return out;
}

export class View {
  private turn: number = HOME.turn;
  private tilt: number = HOME.tilt;
  private zoomed = 1;
  /** 拡大したときに見る高さのずれ [m] */
  private pan = 0;
  private size: Size = WIDE;
  private palette: Palette | null = null;
  private floors = 0;
  private cars = 0;
  private readonly people = new People();
  /** 操作を図の上下に並べる幅（style.css と同じ境目） */
  private readonly stacked = widthQuery('--not-pc');
  private width = 0;
  private height = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gl: BuildingGL,
    private readonly labels: Labels,
    /** 見え方が変わって、描き直しが要る */
    private readonly changed: () => void,
  ) {
    this.listen();
  }

  /** 配色が変わった */
  recolor(): void {
    this.palette = null;
    this.changed();
  }
  /** ほかのビルに替わった。人を歩かせずに置き直す */
  reset(): void {
    this.people.clear();
    this.changed();
  }

  /** 動かない面と文字を、ビルの大きさ・図の形・配色に合わせる */
  private shape(l: Lift): Palette {
    const size = this.width / this.height < TALL_ASPECT ? NARROW : WIDE,
      { floors, cars } = l.b;
    if (this.palette && size === this.size && floors === this.floors && cars === this.cars) return this.palette;
    if (size !== this.size) {
      this.size = size;
      this.people.clear();
      this.home();
    }
    const pal = readPalette(floors);
    this.palette = pal;
    this.floors = floors;
    this.cars = cars;
    this.gl.setStill(building(floors, cars, size, pal));
    this.labels.build(floors, cars, pal);
    return pal;
  }

  /** dt 秒ぶん人を歩かせて描く。over は次の手までの端数 [s] */
  draw(l: Lift, dt: number, over: number): void {
    const { canvas } = this;
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    if (!this.width || !this.height) return;
    resizeCanvas(canvas, this.width, this.height, pixelRatio(2));
    const pal = this.shape(l),
      { floors, cars } = l.b,
      moving = new Mesh(),
      glass = new Mesh();
    for (const b of this.people.walk(l, dt, over, this.size))
      addPerson(moving, b.x, b.y, b.z, pal.floor[b.p.to], !!b.p.you, pal);
    for (const c of l.cars) addCar(moving, glass, c, over, floors, pal);
    addLamps(moving, l, pal);
    const m = this.matrix(floors, cars);
    this.gl.draw(m, moving, glass, pal.lit);
    this.labels.update(l, this.size.wait, this.project(m));
  }

  /** ビルの全体が入る視点 */
  private matrix(floors: number, cars: number): Float32Array<ArrayBuffer> {
    const { wait, exit } = this.size,
      /* 広い画面では左に重なる操作の右に収め、狭い画面では下に重なる視点のボタンのぶんを空ける */
      left = this.stacked.matches ? 0 : PANEL,
      foot = left ? 0 : 6,
      high = (floors + 1) * H + 5 + foot,
      wide = wait + cars * W + exit + 5,
      /* 図の高さの半分に入れる長さ [m] */
      fit = Math.max(high / 2, (wide * this.height) / 2 / (this.width - left)) / this.zoomed,
      dist = fit / Math.tan(HALF) + 6,
      x = (cars * W + exit - wait) / 2 - 1 - (left * fit) / this.height;
    return camera(this.turn, this.tilt, dist, this.width / this.height, [x, 0, high / 2 - 2.4 - foot + this.pan]);
  }
  private project(m: Float32Array): Project {
    const { width, height } = this;
    return (x, y, z) => {
      const row = (i: number): number => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i],
        w = row(3);
      return { x: ((1 + row(0) / w) / 2) * width, y: ((1 - row(1) / w) / 2) * height };
    };
  }

  /* ---------- 操作 ---------- */

  home(): void {
    const h = this.size === NARROW ? HOME_TALL : HOME;
    this.turn = h.turn;
    this.tilt = h.tilt;
    this.zoomed = 1;
    this.pan = 0;
    this.changed();
  }
  zoom(k: number): void {
    this.zoomed = clamp(this.zoomed * k, 1, ZOOM);
    this.move(0);
  }
  /** 拡大しているときに見る高さを変える。ビルの外までは動かさない */
  private move(d: number): void {
    const far = (this.floors * H * (1 - 1 / this.zoomed)) / 1.6;
    this.pan = clamp(this.pan + d, -far, far);
    this.changed();
  }
  /** 横は向きを、縦は傾き（拡大しているときは見る高さ）を変える */
  private drag(dx: number, dy: number): void {
    this.turn = clamp(this.turn + dx * 0.005, -TURN, TURN);
    if (this.zoomed > 1) this.move((dy * 0.09) / this.zoomed);
    else {
      this.tilt = clamp(this.tilt + dy * 0.004, TILT[0], TILT[1]);
      this.changed();
    }
  }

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
      if (at.size === 1) this.drag(dx, dy);
      else if (before) this.zoom(apart() / before);
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(t, (e) => void at.delete(e.pointerId));
    /* ページをスクロールするホイールは奪わない */
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        this.zoom(Math.exp(-e.deltaY * 0.004));
      },
      { passive: false },
    );
    const KEYS: Readonly<Record<string, () => void>> = {
      ArrowLeft: () => this.drag(-20, 0),
      ArrowRight: () => this.drag(20, 0),
      ArrowUp: () => this.drag(0, 15),
      ArrowDown: () => this.drag(0, -15),
      '+': () => this.zoom(1.3),
      ';': () => this.zoom(1.3),
      '-': () => this.zoom(1 / 1.3),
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
