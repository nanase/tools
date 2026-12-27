/** 部屋の見え方と、リモコンの置き直し。WebGL2 を使えないときは部屋の図だけがなく、ほかはそのまま動く */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import type { Beam, Live, RoomGL } from './gl';
import { FLIGHT, type Link } from './link';
import { grip, SEEN } from './marks';
import { EYE, IE, TOP } from './room';
import type { P3 } from './vec';
import { Eye } from './view';

/** 視点を回せる範囲 [rad] と、リモコンを置ける範囲 [m] */
const YAW = [-0.35, 0.5] as const;
const PITCH = [-0.2, 0.3] as const;
const PLACE_X = [1.1, 5.2] as const;
const PLACE_Z = [0.95, 5] as const;
/** 1 px 引いたときに回る角度 [rad] */
const PER_PX = 0.004;
/** 赤外線を見せるときの部屋の明るさ。夜と昼 */
const DIM = [0.62, 0.85] as const;
/** 動きを減らす設定で、点滅のしま模様を止めて見せる時刻 [µs] */
const FROZEN = 34000;

export type Grab = 'move' | 'turn' | 'look';
type XY = readonly [number, number];
/** 目標へ寄せる割合 */
const ease = (dt: number, rate: number): number => 1 - Math.exp(-dt * rate);

export class Stage {
  gl: RoomGL | null = null;
  /** 赤外線を見せる */
  see = true;
  /** 部屋の絵の左上と大きさ [px] */
  readonly box = { x: 0, y: 0, w: 1, h: 1 };
  readonly eye = new Eye();
  private yaw = 0;
  private pitch = 0;
  /** 写す広さと、その目標 */
  private wide = 1;
  private goal = 1;
  private dim: number = DIM[0];

  constructor(
    private readonly l: Link,
    private readonly cv: HTMLCanvasElement,
  ) {}

  /** 部屋の点 → 図の点 */
  readonly at = (p: P3): [number, number] => {
    const [u, v] = this.eye.proj(p);
    return [this.box.x + u * this.box.w, this.box.y + v * this.box.h];
  };

  resize(x: number, y: number, w: number, h: number): void {
    Object.assign(this.box, { x, y, w, h });
    resizeCanvas(this.cv, w, h, pixelRatio(2), 1);
    this.frame();
    this.wide = this.goal;
    this.look();
  }

  private look(wide = this.wide): void {
    this.eye.set(this.yaw, this.pitch, this.box.w, this.box.h, wide);
  }

  /** 手前に置いたリモコンと、壁で反射する所が入るまで広く写す */
  frame(): void {
    const { me } = this.l.c;
    const { r } = this.l.shot;
    const inside = (): boolean => {
      const near = [this.eye.proj([me.x - 0.24, TOP, me.z + 0.1]), this.eye.proj([me.x + 0.05, TOP, me.z + 0.27])];
      return (
        near.every(([u, v, z]) => z > 0.2 && v < 1 && u > 0.01) && (r.via < SEEN || this.eye.proj(r.spot)[0] < 0.96)
      );
    };
    for (this.goal = 1; this.goal < 1.5; this.goal += 0.04) {
      this.look(this.goal);
      if (inside()) break;
    }
    this.look();
  }

  /** 物の置き方と光の道すじを絵に渡す */
  place(press: number): void {
    const { c, shot } = this.l;
    const faint = c.ie < IE / 5;
    const beams: Beam[] = [{ pose: c.me, r: shot.r, k: faint ? 0.16 : 1, ray: faint ? 0.3 : 1 }];
    if (c.other && shot.second) beams.push({ pose: c.other, r: shot.second.r, k: 0.8, ray: 0.9 });
    this.gl?.place(c, beams, press);
  }

  /** 送る点滅を絵に渡す */
  pattern(): void {
    const { f, second } = this.l.shot;
    this.gl?.pattern(second ? [f, second.f] : [f]);
  }

  private get target(): number {
    return this.see ? DIM[Number(this.l.c.day)] : 1;
  }
  /** 明るさや広さを替えている途中 */
  get busy(): boolean {
    return Math.abs(this.dim - this.target) > 0.004 || Math.abs(this.goal - this.wide) > 0.002;
  }

  draw(dt: number, still: boolean): void {
    const { l, gl } = this;
    if (Math.abs(this.goal - this.wide) > 0.001) {
      this.wide += (this.goal - this.wide) * (l.still ? 1 : still ? 0 : ease(dt, 7));
      this.look();
    }
    this.dim += (this.target - this.dim) * (l.still ? 1 : ease(dt, 8));
    if (!gl) return;
    gl.dim = this.dim;
    const { f, second } = l.shot;
    const live: Live = {
      on: this.see,
      idle: l.run && !l.slow ? 0.4 : 0,
      flight: l.slow ? FLIGHT : 0,
      now: [l.run ? l.t : l.still ? FROZEN : -1, l.run && second ? l.t - second.at : -1],
      span: [f.end, second?.f.end ?? 1],
    };
    gl.draw(live);
  }

  /** 図の点 (x, y) でつかめるもの */
  grab([x, y]: XY, mouse: boolean): Grab | null {
    const { me } = this.l.c;
    const g = this.at(grip(me));
    if (Math.hypot(x - g[0], y - g[1]) < 22) return 'turn';
    const c = this.at([me.x, TOP - 0.1, me.z]);
    if (Math.hypot((x - c[0]) * 0.8, y - c[1]) < this.box.h * 0.17) return 'move';
    /* 指でなぞったときは、ページをスクロールする */
    return mouse ? 'look' : null;
  }

  /** つかんだものを a から b まで引く。リモコンを動かしたら true */
  drag(what: Grab, a: XY, b: XY): boolean {
    if (what === 'look') {
      this.yaw = clamp(this.yaw - (b[0] - a[0]) * PER_PX, ...YAW);
      this.pitch = clamp(this.pitch + (b[1] - a[1]) * PER_PX, ...PITCH);
      this.look();
      return false;
    }
    const { box, eye } = this;
    const floor = ([x, y]: XY): [number, number] => eye.floor((x - box.x) / box.w, (y - box.y) / box.h, TOP + 0.03);
    const { me } = this.l.c;
    const [x, z] = floor(b);
    if (what === 'turn') me.yaw = Math.atan2(x - me.x, me.z - z);
    else {
      const [x0, z0] = floor(a);
      this.shift(x - x0, z - z0);
    }
    return true;
  }

  private shift(dx: number, dz: number): void {
    const { me } = this.l.c;
    me.x = clamp(me.x + dx, ...PLACE_X);
    me.z = clamp(me.z + dz, ...PLACE_Z);
  }
  /** 向きを turn [rad] だけ変え、テレビへ go [m] だけ近づける */
  nudge(turn: number, go: number): void {
    const { me } = this.l.c;
    me.yaw += turn;
    const v = [EYE[0] - me.x, EYE[2] - me.z];
    const L = Math.hypot(...v) || 1;
    this.shift((v[0] / L) * go, (v[1] / L) * go);
  }
}
