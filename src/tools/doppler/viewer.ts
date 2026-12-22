/** 図を見る視点。決まった 6 つの視点の間を滑らかに移り、引くと自由に回る */
import { clamp } from '@lib/num/clamp';
import { type Shot, UNITS } from './camera';
import { HEAD, type Place } from './layout';

export const VIEWS = [
  ['road', '道ばた'],
  ['slant', '斜め上'],
  ['top', '真上'],
  ['side', '真横'],
  ['ride', '音源を追う'],
  ['eye', '聞き手の目'],
] as const;
export type ViewKey = (typeof VIEWS)[number][0];

/** 向き az・仰角 el・画角 fov [°]、図に収める長さ w（道の端までを 1 とする）、注視点の奥行き y と高さ z */
interface Pose {
  az: number;
  el: number;
  fov: number;
  w: number;
  y: number;
  z: number;
}
const KEYS = ['az', 'el', 'fov', 'w', 'y', 'z'] as const;
const POSES: Readonly<Record<ViewKey, Pose>> = {
  road: { az: 0, el: 9, fov: 34, w: 1, y: 4, z: 8 },
  slant: { az: -30, el: 27, fov: 34, w: 1, y: -2, z: 4 },
  top: { az: 0, el: 90, fov: 8, w: 1, y: 2, z: 0 },
  side: { az: 0, el: 1.2, fov: 16, w: 1, y: 0, z: 15 },
  ride: { az: -90, el: 15, fov: 44, w: 0.62, y: 0, z: 6 },
  /* 目の位置は聞き手から決める（shot）。ここの値は、目へ移る前後の途中に使う */
  eye: { az: 0, el: 9, fov: 34, w: 1, y: 4, z: 8 },
};
/** 縦長の図では道を縦に近い向きに見せ、横に広く取らない */
const NARROW: Partial<Record<ViewKey, Partial<Pose>>> = {
  slant: { az: -56, el: 25, w: 0.74, y: 0, z: 3 },
  road: { w: 0.82, z: 9 },
  ride: { w: 0.5 },
};

export function poseOf(k: ViewKey, narrow: boolean, rail: boolean): Pose {
  const p = { ...POSES[k], ...(narrow ? NARROW[k] : null) };
  /* 電車を追うときは、架線柱が重ならないように上から見る */
  return k === 'ride' && rail ? { ...p, el: 25, w: p.w * 1.35, z: 4 } : p;
}

const RAD = Math.PI / 180;
/** 視点を移る時間 [s] */
const MOVE = 1.1;
const ease = (t: number): number => t * t * (3 - 2 * t);

export class Viewer {
  /** 選んでいる視点。自由に回したら null */
  key: ViewKey | null = 'slant';
  /** 拡大。1 より小さいと近い */
  dist = 1;
  /** 聞き手の目へ移った割合（0〜1） */
  inEye = 0;
  /** 音源の動きに合わせて注視点を動かす割合（0〜1） */
  follow = 0;
  private pose: Pose;
  private from: Pose;
  private to: Pose;
  private moved = 1;
  private distFrom = 1;
  private distTo = 1;
  private eye = 0;
  /** 聞き手の目で見回した角度 [°] */
  private look = { az: 0, el: 0 };
  /** 「音源を追う」から回し始めたら、追い続ける */
  private riding = false;

  constructor(private readonly ctx: { narrow: () => boolean; rail: () => boolean; still: () => boolean }) {
    this.pose = poseOf('slant', ctx.narrow(), ctx.rail());
    this.from = this.pose;
    this.to = this.pose;
  }

  /** 今の仰角 [°] */
  get el(): number {
    return this.pose.el;
  }

  go(k: ViewKey): void {
    this.key = k;
    this.look = { az: 0, el: 0 };
    this.to = poseOf(k, this.ctx.narrow(), this.ctx.rail());
    /* 近いほうへ回す */
    const az = this.to.az + ((((this.pose.az - this.to.az + 180) % 360) + 360) % 360) - 180;
    this.from = { ...this.pose, az };
    this.distFrom = this.dist;
    this.distTo = 1;
    this.moved = this.ctx.still() ? 1 : 0;
    if (this.moved) {
      this.pose = { ...this.to };
      this.dist = 1;
    }
  }

  /** 回す角度 [°]。右へ引くと景色が右へ動く向きが正 */
  turn(az: number, el: number): void {
    if (this.key === 'eye') {
      this.look = { az: this.look.az - az, el: clamp(this.look.el + el, -50, 40) };
      return;
    }
    if (this.key) {
      this.riding = this.key === 'ride';
      this.key = null;
      this.moved = 1;
    }
    const p = this.pose;
    /* 真上と真横の狭い画角は、回している間に少しずつ広げる */
    const wide = p.fov < 30;
    this.pose = {
      ...p,
      az: p.az - az,
      el: clamp(p.el + el, 1, 90),
      fov: wide ? Math.min(34, p.fov + 1.2) : p.fov,
      z: wide && p.z > 8 ? p.z - 0.4 : p.z,
    };
  }

  zoom(k: number, now = false): void {
    this.distTo = clamp(this.distTo * k, 0.45, 2.6);
    if (now) this.dist = this.distTo;
  }

  step(dt: number): void {
    const still = this.ctx.still();
    if (this.moved < 1) {
      this.moved = Math.min(1, this.moved + dt / MOVE);
      const e = ease(this.moved),
        p = { ...this.pose };
      for (const k of KEYS) p[k] = this.from[k] + (this.to[k] - this.from[k]) * e;
      this.pose = p;
      this.dist = this.distFrom + (this.distTo - this.distFrom) * e;
    } else this.dist += (this.distTo - this.dist) * Math.min(1, dt * 9);
    const ride = this.key === 'ride' || (this.key === null && this.riding);
    this.follow += ((ride ? 1 : 0) - this.follow) * (still ? 1 : Math.min(1, dt * 5));
    this.eye = clamp(this.eye + (this.key === 'eye' ? 1 : -1) * (still ? 1 : dt / MOVE), 0, 1);
    this.inEye = ease(this.eye);
  }

  /** 今の視点。aspect は図の縦横の比 */
  shot(p: Place, aspect: number): Shot {
    const { pose, dist } = this,
      narrow = this.ctx.narrow(),
      mix = (a: number, b: number): number => a + (b - a) * this.inEye,
      fov = pose.fov * RAD,
      d = ((pose.w * UNITS) / (Math.tan(fov / 2) * Math.max(aspect, 1.25))) * dist;
    /* 聞き手の目: 注視点を頭に置いて距離を 0 に近づけ、音源のほうへ向ける */
    let az = Math.atan2(p.man[0] - p.car[0], p.man[1]) / RAD + this.look.az;
    az += 360 * Math.round((pose.az - az) / 360);
    return {
      az: mix(pose.az, az) * RAD,
      el: mix(pose.el, this.look.el - 5) * RAD,
      d: mix(d, 0.05),
      fov: mix(fov, clamp((narrow ? 64 : 48) * dist, 12, 75) * RAD),
      at: [
        mix(p.car[0] * this.follow, p.man[0]),
        mix(pose.y * (narrow ? 1.6 : 1), p.man[1]),
        mix(pose.z * Math.min(1.4, dist), p.manK * HEAD),
      ],
    };
  }
}
