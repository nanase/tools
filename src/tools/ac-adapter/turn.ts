/** 立体図をドラッグで回す。矢印キーでも回り、Home キーとダブルクリックで元の向きに戻る */
import { clamp } from '@lib/num/clamp';

/** 向き [rad]。yaw は左右、pitch は見下ろす角度 */
export interface Pose {
  yaw: number;
  pitch: number;
}
const HOME: Readonly<Pose> = { yaw: 0.2, pitch: 0.74 },
  LIMIT = { yaw: 1.3, low: 0.2, high: 1.45 };
const KEYS: Partial<Record<string, readonly [yaw: number, pitch: number]>> = {
  ArrowLeft: [0.1, 0],
  ArrowRight: [-0.1, 0],
  ArrowUp: [0, 0.06],
  ArrowDown: [0, -0.06],
};
/** これより動かしたら、押したのではなく引いたとみなす [px] */
const DRAG = 6;

export class Turn {
  readonly pose: Pose = { ...HOME };
  private grab: (Pose & { x: number; y: number; far: boolean }) | null = null;

  /** changed は向きが変わったとき、tap は引かずに押したときに、図の中の位置 [px] で呼ぶ */
  constructor(
    box: HTMLElement,
    private readonly changed: () => void,
    tap: (x: number, y: number) => void,
  ) {
    box.addEventListener('pointerdown', (e) => {
      if (e.button || this.grab) return;
      this.grab = { x: e.clientX, y: e.clientY, far: false, ...this.pose };
      box.setPointerCapture(e.pointerId);
    });
    box.addEventListener('pointermove', (e) => {
      const g = this.grab;
      if (!g || !box.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - g.x,
        dy = e.clientY - g.y;
      g.far ||= Math.hypot(dx, dy) > DRAG;
      /* 指の縦の動きはページのスクロールに使う */
      if (g.far) this.to(g.yaw - dx * 0.006, g.pitch + (e.pointerType === 'touch' ? 0 : dy * 0.005));
    });
    box.addEventListener('pointerup', (e) => {
      const g = this.grab;
      this.grab = null;
      if (!g || g.far) return;
      const r = box.getBoundingClientRect();
      tap(e.clientX - r.left, e.clientY - r.top);
    });
    box.addEventListener('pointercancel', () => {
      this.grab = null;
    });
    box.addEventListener('dblclick', () => this.to(HOME.yaw, HOME.pitch));
    box.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const d = KEYS[e.key];
      if (d) this.to(this.pose.yaw + d[0], this.pose.pitch + d[1]);
      else if (e.key === 'Home') this.to(HOME.yaw, HOME.pitch);
      else return;
      e.preventDefault();
    });
  }
  private to(yaw: number, pitch: number): void {
    this.pose.yaw = clamp(yaw, -LIMIT.yaw, LIMIT.yaw);
    this.pose.pitch = clamp(pitch, LIMIT.low, LIMIT.high);
    this.changed();
  }
}
