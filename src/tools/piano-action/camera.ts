/** 立体の図の視点: 4 つの視点・回転・拡大・平行移動と、鍵を替えたときの移り方 */
import type { P3 } from '@lib/gfx/solid';
import { clamp } from '@lib/num/clamp';
import type { Area } from '@lib/ui/figure-notes';
import { RM } from '@lib/ui/motion';
import { actZ } from './world';

export type Preset = 'all' | 'ob' | 'near' | 'side';
/** 視点。az・el は方位と仰角 [度]、r は中心 t までの距離 [mm] */
export interface Eye {
  az: number;
  el: number;
  r: number;
  t: P3;
}
/** 画角（大きいほど狭い） */
export const FOV = 4.6;
const RAD = Math.PI / 180;
/** hw・hh は図に収める幅と高さの半分 [mm]。tall は縦に長い図での値 */
interface View4 {
  t: (z: number) => P3;
  az: number;
  el: number;
  hw: number;
  hh: number;
  tall?: { az: number; hw: number };
}
const PRE: Record<Preset, View4> = {
  all: { t: () => [-60, 30, 0], az: 60, el: 27, hw: 820, hh: 500, tall: { az: 42, hw: 640 } },
  ob: { t: (z) => [-14, 58, z - 20], az: 33, el: 12, hw: 405, hh: 205, tall: { az: 42, hw: 300 } },
  near: { t: (z) => [-118, 92, z - 4], az: 17, el: 10, hw: 128, hh: 96 },
  side: { t: (z) => [-54, 62, z], az: 3, el: 2.5, hw: 352, hh: 140 },
};
/** 視点のボタンで移る時間 [s] */
const FLY = 0.5;
/** 1 鍵の側面が占める四角 [mm] */
const ONE = { x: [-352, 262], y: [-64, 205] } as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const shiftZ = (e: Eye, dz: number): Eye => ({ ...e, t: [e.t[0], e.t[1], e.t[2] + dz] });

export class Camera {
  now: Eye = { az: 33, el: 12, r: 1000, t: [0, 60, 0] };
  /** 視点のボタンで選んだ視点。自分で動かしたら null */
  preset: Preset | null = 'ob';
  /** 図の大きさ [px] */
  w = 1;
  h = 1;
  /** 見ている鍵（0〜87）・1 鍵だけを見せるか・分解の度合い（0〜1） */
  n = 0;
  one = false;
  boom = 0;
  private goal: Eye | null = null;
  private from: Eye | null = null;
  private u = 0;
  private dur = FLY;

  /** area は、図のうち解説の文に隠れない範囲 */
  constructor(private readonly area: () => Area) {}

  get moving(): boolean {
    return !!this.goal;
  }
  /** 縦に長い図か */
  private get tall(): boolean {
    return this.w / this.h < 1.35;
  }
  /** 1 mm が画面の何 px か（中心の奥行きで） */
  get mm(): number {
    return (FOV * this.h) / 2 / this.now.r;
  }
  /** 手前の鍵を省いて、弾く鍵のアクションを見せるか。離れると全部の鍵を見せる */
  get cut(): boolean {
    return (this.goal ?? this.now).r < FOV * 400 * (this.tall ? 1.5 : 1) && Math.cos(this.now.az * RAD) > 0.2;
  }
  /** 視点の位置 */
  get eye(): P3 {
    const { az, el, r, t } = this.now,
      a = az * RAD,
      e = el * RAD;
    return [t[0] + r * Math.sin(a) * Math.cos(e), t[1] + r * Math.sin(e), t[2] + r * Math.cos(a) * Math.cos(e)];
  }

  /* ---------- 4 つの視点 ---------- */
  private aim(p: Preset): Eye {
    const d = PRE[p],
      a = this.area(),
      asp = this.w / this.h,
      kx = a.w / this.w,
      ky = a.h / this.h,
      { tall, boom: b } = this,
      z = actZ(this.n);
    if (p === 'all' && this.one && b < 0.02) return this.whole(tall ? 40 : 36, tall ? 20 : 15, kx, ky, asp);
    const { az, hw } = { ...d, ...(tall ? d.tall : undefined) };
    let t = d.t(z),
      w = hw,
      h = d.hh;
    if (p === 'all' && this.one) t = [t[0], t[1], z];
    if (p === 'ob' && tall) t = [-58, 66, t[2]];
    if (b > 0 && p !== 'all') {
      t = [mix(t[0], -95, b), mix(t[1], 90, b), t[2]];
      w = mix(w, 450, b);
      h = mix(h, 288, b);
    }
    return { az, el: d.el, r: FOV * Math.max(w / asp / kx, h / ky), t };
  }
  /** 1 鍵の全体（側面の四角）が図に収まる視点 */
  private whole(az: number, el: number, kx: number, ky: number, asp: number): Eye {
    const [ca, sa, ce, se] = [Math.cos(az * RAD), Math.sin(az * RAD), Math.cos(el * RAD), Math.sin(el * RAD)],
      cx = (ONE.x[0] + ONE.x[1]) / 2,
      cy = (ONE.y[0] + ONE.y[1]) / 2;
    let r = 0;
    for (const x of ONE.x.map((v) => v - cx))
      for (const y of ONE.y.map((v) => v - cy))
        for (const z of [-14, 14]) {
          const u = Math.abs(x * ca - z * sa),
            v = Math.abs(y * ce - (x * sa + z * ca) * se),
            d = (x * sa + z * ca) * ce + y * se;
          r = Math.max(r, (FOV * u) / asp / kx + d, (FOV * v) / ky + d);
        }
    return { az, el, r: r * 1.1, t: [cx, cy, actZ(this.n)] };
  }
  go(p: Preset, now = false): void {
    this.preset = p;
    this.fly(this.aim(p), now ? 0 : FLY);
  }
  /** 図の大きさや解説の文が変わったとき、選んでいる視点に合わせ直す */
  settle(): void {
    if (!this.preset) return;
    this.now = this.aim(this.preset);
    this.goal = null;
  }
  private fly(e: Eye, d: number): void {
    if (!d || RM.matches) {
      this.now = e;
      this.goal = null;
      return;
    }
    this.from = { ...this.now };
    this.goal = e;
    this.u = 0;
    this.dur = d;
  }
  /** 移る動きを dt [s] 進める。動いていれば true。着いたコマでは arrived を呼ぶ */
  step(dt: number, arrived: () => void): boolean {
    const { goal: b, from: a } = this;
    if (!a || !b) return false;
    this.u = Math.min(1, this.u + dt / this.dur);
    const e = this.u * this.u * (3 - 2 * this.u),
      d = b.az - a.az;
    this.now = {
      az: a.az + (d - 360 * Math.round(d / 360)) * e,
      el: mix(a.el, b.el, e),
      r: Math.exp(mix(Math.log(a.r), Math.log(b.r), e)),
      t: [mix(a.t[0], b.t[0], e), mix(a.t[1], b.t[1], e), mix(a.t[2], b.t[2], e)],
    };
    if (this.u >= 1) {
      this.goal = null;
      arrived();
    }
    return true;
  }
  /**
   * 見ている鍵を替える。1 鍵だけのときは、移る動きの途中でも視点ごとその場で横へずらし、途中を見せない。
   * ほかは、近くで見ているときだけ視点を横へ動かす
   */
  follow(n: number): void {
    const dz = actZ(n) - actZ(this.n);
    this.n = n;
    if (!dz) return;
    if (this.one) {
      this.now = shiftZ(this.now, dz);
      this.goal = this.goal && shiftZ(this.goal, dz);
      this.from = this.from && shiftZ(this.from, dz);
    } else if (this.cut) this.fly(shiftZ(this.goal ?? this.now, dz), Math.min(0.28, 0.1 + Math.abs(dz) / 2500));
  }

  /* ---------- 自分で動かす ---------- */
  private free(e: Partial<Eye>): void {
    this.now = { ...this.now, ...e };
    this.goal = null;
    this.preset = null;
  }
  /** 距離を k 倍にする。at は、動かさずに残す図の点（0〜1） */
  zoom(k: number, at?: readonly [number, number]): void {
    const r0 = this.now.r,
      r = clamp(r0 * k, 260, 6500);
    if (at) this.pan((0.5 - at[0]) * this.w * (1 - r / r0), (0.5 - at[1]) * this.h * (1 - r / r0));
    this.free({ r });
  }
  rotate(da: number, de: number): void {
    const { az, el } = this.now;
    this.free({ az: ((((az + da + 180) % 360) + 360) % 360) - 180, el: clamp(el + de, -20, 88) });
  }
  /** 画面の上で dx・dy [px] だけずらす */
  pan(dx: number, dy: number): void {
    const { az, el, r, t } = this.now,
      m = (2 * r) / FOV / this.h,
      a = az * RAD,
      e = el * RAD,
      right = [Math.cos(a), 0, -Math.sin(a)],
      up = [-Math.sin(a) * Math.sin(e), Math.cos(e), -Math.cos(a) * Math.sin(e)],
      to = (i: 0 | 1 | 2, lo: number, hi: number) => clamp(t[i] - right[i] * dx * m + up[i] * dy * m, lo, hi);
    this.free({ t: [to(0, -360, 260), to(1, -120, 420), to(2, -700, 700)] });
  }
}
