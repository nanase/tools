/** 拡大の度合いと視点。拡大の度合い u は 0（全体）〜1（溝が画面いっぱい）で、注視点までの距離を対数で表す */
import { clamp } from '@lib/num/clamp';
import { ease } from './arm';
import type { Look } from './groove-gl';

/** 注視点までの距離 [cm]。全体が入る所と、いちばん寄った所 */
export const WIDE = 66,
  CLOSE = 0.036;
export const LN = Math.log(WIDE / CLOSE);
export const distOf = (u: number): number => WIDE * Math.exp(-u * LN);
export const uOf = (dist: number): number => Math.log(WIDE / dist) / LN;

/** ボタンで選ぶ所 */
export const STOPS = { all: 0, tip: uOf(2.4), groove: uOf(0.0515) } as const;
export type StopId = keyof typeof STOPS;
/** ここまではドラッグで盤と針を動かし、これより拡大するとドラッグで視点を動かす */
export const HAND = uOf(24);
/** プレーヤーの図から溝の図へ移り始める所と、移り終える所 */
export const FADE = [uOf(0.24), uOf(0.12)] as const;

/** 溝の図の濃さ */
export const blend = (u: number): number => {
  const f = clamp((u - FADE[0]) / (FADE[1] - FADE[0]), 0, 1);
  return f * f * (3 - 2 * f);
};
/** 2 つの図が重なる所では止まらず、now から進む向きへ通り抜ける */
export function settle(v: number, now: number): number {
  const u = clamp(v, 0, 1);
  if (u <= FADE[0] || u >= FADE[1]) return u;
  return u > now ? FADE[1] : FADE[0];
}
/** 拡大の度合いに対応するボタン。なければ空 */
export const stopAt = (u: number): StopId | '' =>
  (Object.keys(STOPS) as StopId[]).find((k) => Math.abs(STOPS[k] - u) < 0.02) ?? '';
/** 全体の表示を 1 とした倍率 */
export function zoomText(u: number): string {
  const m = WIDE / distOf(u);
  return `×${m < 10 ? m.toFixed(1) : m < 100 ? Math.round(m) : Math.round(m / 10) * 10}`;
}

export type ViewId = 'tilt' | 'front' | 'top';
const VIEWS: Record<ViewId, Look> = {
  tilt: { yaw: -0.3, pitch: 0.56 },
  front: { yaw: 0, pitch: 0.2 },
  top: { yaw: 0, pitch: 1.5 },
};
/** 視点を回せる範囲 [rad]。溝の図になるまでは、カートリッジの陰へ回り込まない */
const YAW = [0.5, 1.4] as const,
  PITCH = [0.12, 1.52] as const;
/** ボタンで飛ぶときの加速と、上限の速さ */
const PUSH = 0.9,
  TOP_SPEED = 0.42;

export class Camera {
  u = 0;
  /** 拡大の度合いの目標 */
  to = 0;
  readonly look: Look = { ...VIEWS.tilt };
  private aim: Look | null = null;
  /** ボタンで飛ぶときは速さを抑え、手で寄るときはすぐ追う */
  private fly = false;
  private v = 0;

  go(u: number, fly: boolean, jump: boolean): void {
    this.to = u;
    this.fly = fly;
    if (jump) this.u = u;
  }
  view(id: ViewId): void {
    this.aim = VIEWS[id];
  }
  turn(dx: number, dy: number): void {
    this.aim = null;
    this.look.yaw = clamp(this.look.yaw - dx * 0.006, -YAW[1], YAW[1]);
    this.look.pitch = clamp(this.look.pitch + dy * 0.005, ...PITCH);
  }
  /** 溝の用意ができるまでは、溝の図へ移る手前で待つ */
  step(dt: number, ready: boolean): void {
    const to = ready ? this.to : Math.min(this.to, FADE[0]),
      d = to - this.u;
    if (this.fly) {
      this.v = Math.min(this.v + dt * PUSH, TOP_SPEED, Math.max(0.02, Math.abs(d) * 2.6));
      this.u += Math.sign(d) * Math.min(Math.abs(d), this.v * dt);
      if (this.u === to) this.v = 0;
    } else this.u = Math.abs(d) < 1e-4 ? to : ease(this.u, to, 11, dt);
    const { look, aim } = this;
    if (aim) {
      look.yaw = ease(look.yaw, aim.yaw, 7, dt);
      look.pitch = ease(look.pitch, aim.pitch, 7, dt);
      if (Math.hypot(aim.yaw - look.yaw, aim.pitch - look.pitch) < 0.002) this.aim = null;
    } else {
      const f = clamp((this.u - FADE[0]) / (FADE[1] - FADE[0]), 0, 1),
        lim = YAW[0] + (YAW[1] - YAW[0]) * f;
      look.yaw = clamp(look.yaw, -lim, lim);
    }
  }
}
