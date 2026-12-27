/** 立体図をドラッグか矢印キーで回す。Home キー・ダブルクリック・ボタンで元の向きに戻る */
import { clamp } from '../num/clamp';
import { $ } from './dom';
import { RM } from './motion';

/** 向き [rad]。yaw は左右、pitch は見下ろす角度 */
export interface Pose {
  yaw: number;
  pitch: number;
}
export interface TurnLimit {
  yaw: number;
  low: number;
  high: number;
}
/** 開いたときに回して見せる角度と時間 */
const SWEEP = 0.5,
  SWEEP_MS = 1600;
/** 矢印キーの向き */
const KEYS: Partial<Record<string, readonly [yaw: number, pitch: number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 0.06],
  ArrowDown: [0, -0.06],
};
export interface TurnOptions {
  /** ページのクラス名の接頭辞。箱の中の `<接頭辞>-turn` を引く面、`<接頭辞>-back` を視点を戻すボタンとし、向きが変わったら箱に `<接頭辞>-turned` を付ける */
  prefix: string;
  /** 1 px 引いたときに左右へ回る角度 [rad] */
  perPx: number;
  /** → キーを 1 回押したときに左右へ回る角度 [rad]。← はその逆 */
  perKey: number;
  /** 向きが変わったら呼ぶ */
  changed?: () => void;
}

export class Turn {
  readonly pose: Pose;
  /** つかんでいる指と、つかんだときの位置と向き */
  private grab: (Pose & { id: number; x: number; y: number }) | null = null;
  private readonly back: HTMLButtonElement;
  /** 利用者が向きに触れたか */
  private touched = false;

  constructor(
    private readonly box: HTMLElement,
    private readonly home: Pose,
    private readonly limit: TurnLimit,
    private readonly o: TurnOptions,
  ) {
    this.pose = { ...home };
    this.back = $<HTMLButtonElement>(`.${o.prefix}-back`, box);
    const face = $(`.${o.prefix}-turn`, box);
    face.addEventListener('pointerdown', (e) => {
      if (e.button || this.grab) return;
      this.grab = { id: e.pointerId, x: e.clientX, y: e.clientY, ...this.pose };
      face.setPointerCapture(e.pointerId);
    });
    face.addEventListener('pointermove', (e) => {
      const g = this.grab;
      if (g?.id !== e.pointerId) return;
      const dx = e.clientX - g.x,
        /* 指の縦の動きはページのスクロールに使う */
        dy = e.pointerType === 'touch' ? 0 : e.clientY - g.y;
      if (dx || dy) this.to(g.yaw - dx * o.perPx, g.pitch + dy * 0.005);
    });
    for (const k of ['pointerup', 'pointercancel'] as const)
      face.addEventListener(k, (e) => {
        if (this.grab?.id === e.pointerId) this.grab = null;
      });
    face.addEventListener('dblclick', () => this.reset());
    face.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const d = KEYS[e.key];
      if (d) this.to(this.pose.yaw + d[0] * o.perKey, this.pose.pitch + d[1]);
      else if (e.key === 'Home') this.reset();
      else return;
      e.preventDefault();
    });
    this.back.addEventListener('click', () => {
      this.reset();
      face.focus({ preventScroll: true });
    });
  }
  /** 開いたときに少しだけ回し、立体だと分かるようにする */
  sweep(): void {
    if (RM.matches || this.touched) return;
    let from = 0;
    const step = (now: number): void => {
      from ||= now;
      if (this.touched) return;
      const u = Math.min(1, (now - from) / SWEEP_MS);
      this.pose.yaw = this.home.yaw - SWEEP * (1 - u) ** 3;
      if (u < 1) requestAnimationFrame(step);
    };
    this.pose.yaw = this.home.yaw - SWEEP;
    requestAnimationFrame(step);
  }
  private to(yaw: number, pitch: number): void {
    this.touched = true;
    const { limit, pose } = this;
    pose.yaw = clamp(yaw, -limit.yaw, limit.yaw);
    pose.pitch = clamp(pitch, limit.low, limit.high);
    this.back.disabled = false;
    this.box.classList.add(`${this.o.prefix}-turned`);
    this.o.changed?.();
  }
  private reset(): void {
    this.touched = true;
    Object.assign(this.pose, this.home);
    this.back.disabled = true;
    this.o.changed?.();
  }
}
