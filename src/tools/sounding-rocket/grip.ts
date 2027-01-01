/** 映像をドラッグ・ピンチ・ホイール・キーで動かす操作。機体の外の視点は向きを、地上の視点は拡大率を変える */
import type { Cam, Orbit } from './cams';
import { clamp } from './vec';

/** 矢印キー 1 回で回す量 [px] */
const STEP = 20;

export class Grip {
  orbit: Orbit = { yaw: 0.2, pitch: 0.07, dist: 9.5 };
  /** 地上の視点の拡大率 */
  zoom = 1;
  private readonly at = new Map<number, { x: number; y: number }>();

  /**
   * @param cam いま映している視点
   * @param change 向きか拡大率が変わったときに呼ぶ
   */
  constructor(
    cv: HTMLCanvasElement,
    private readonly cam: () => Cam | null,
    private readonly change: () => void,
  ) {
    cv.addEventListener(
      'wheel',
      (e) => {
        if (!this.zooms()) return;
        e.preventDefault();
        this.scale(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
      },
      { passive: false },
    );
    /* 2 本指の動きを、ページのスクロールに取られないようにする */
    cv.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length > 1 && this.zooms()) e.preventDefault();
      },
      { passive: false },
    );
    cv.addEventListener('pointerdown', (e) => {
      this.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => this.move(e));
    for (const k of ['pointerup', 'pointercancel'] as const) cv.addEventListener(k, (e) => this.at.delete(e.pointerId));
    cv.addEventListener('keydown', (e) => this.key(e));
  }

  /** 拡大・縮小できる視点か */
  private zooms(): boolean {
    return this.cam() === 'ground';
  }
  /** 向きを変えられる視点か */
  private turns(): boolean {
    return this.cam() === 'chase';
  }
  private turn(dx: number, dy: number): void {
    const { yaw, pitch, dist } = this.orbit;
    this.orbit = { dist, yaw: yaw - dx * 0.006, pitch: clamp(pitch + dy * 0.005, -1.3, 1.45) };
    this.change();
  }
  private scale(k: number): void {
    this.zoom = clamp(this.zoom * k, 1 / 6, 10);
    if (Math.abs(this.zoom - 1) < 0.02) this.zoom = 1;
    this.change();
  }
  /** 2 本の指の間の長さ */
  private gap(): number {
    const [a, b] = [...this.at.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  private move(e: PointerEvent): void {
    const p = this.at.get(e.pointerId);
    if (!p) return;
    const was = this.at.size === 2 ? this.gap() : 0;
    this.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    /* 指の縦の動きはページのスクロールに使う */
    if (this.at.size === 1) {
      if (this.turns()) this.turn(e.clientX - p.x, e.pointerType === 'touch' ? 0 : e.clientY - p.y);
    } else if (was > 0 && this.zooms()) this.scale(this.gap() / was);
  }
  private key(e: KeyboardEvent): void {
    const z = { '+': 1.25, ';': 1.25, '=': 1.25, '-': 0.8 }[e.key];
    if (z && this.zooms() && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      this.scale(z);
      return;
    }
    const d = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] }[e.key];
    if (!d || !this.turns()) return;
    e.preventDefault();
    this.turn(d[0], d[1]);
  }
}
