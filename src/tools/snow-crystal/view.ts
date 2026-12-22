/** 立体図の視点と描き直し。引くと回転し、ホイールと 2 本指で拡大する。描くのは、見え方が変わったときだけ */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { RM } from '@lib/ui/motion';
import type { Crystal } from './grower';
import type { IceGL, Look, RGB } from './ice-gl';
import { CELL_UM } from './physics';
import { stampColors } from './tint';

/** 向きのボタンの傾き [rad]。真横は、上の面が線に潰れないよう少しだけ傾ける */
export const PITCH = { top: 0, tilt: 0.62, side: Math.PI / 2 - 0.02 } as const;
export type Pose = keyof typeof PITCH;

const YAW = 0.26;
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 6;
/** 結晶のまわりの余白と、小さな芽を大きく見せすぎないための下限（格子の間隔が単位） */
const MARGIN = 1.14;
const SCALE_MIN = 11;
/** 動きが止まってから、縁をなめらかに描き直すまで [ms] */
const SETTLE_MS = 140;
/** 描画を頼んでから描くまでの待ち（ならした値）がこれを超えたら、動いている間の解像度を下げる [ms] */
const SLOW_MS = 45;
/** 指で回し始めるまでの横の動き [px] */
const TURN_PX = 8;
/** 目盛りの線の長さの候補 [µm] と、線の上限 [px] */
const BARS = [10, 20, 50, 100, 200, 500, 1000, 2000];
const BAR_PX = 120;
/** 温度の色を混ぜる割合 */
const TINT = 0.8;

const DARK: readonly [RGB, RGB] = [
  [0.055, 0.105, 0.17],
  [0.012, 0.02, 0.035],
];
const BRIGHT: readonly [RGB, RGB] = [
  [0.94, 0.965, 1],
  [0.68, 0.765, 0.89],
];

export interface ViewEls {
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  /** 目盛りの線と数字 */
  bar: HTMLElement;
  barText: HTMLElement;
}

export class View {
  private yaw = YAW;
  private pitch: number = PITCH.tilt;
  /** 向かっている傾き。手で回したら null */
  private aim: number | null = null;
  private zoom = 1;
  private scale = SCALE_MIN;
  private bright = false;
  private tint = false;
  private crystal: Crystal | null = null;
  private raf = 0;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private fine = false;
  private stopped = false;
  private askedAt = 0;
  private wait = 0;
  private slow = false;

  constructor(
    private readonly els: ViewEls,
    private readonly ice: IceGL,
    /** 手で回したとき */
    private readonly onTurn: () => void,
  ) {
    this.listen();
    new ResizeObserver(() => this.touch()).observe(els.host);
  }

  show(c: Crystal): void {
    /* 新しい結晶は、前の結晶の大きさから寄せずに始める */
    if (!this.crystal || c.r < this.crystal.r * 0.5) this.scale = SCALE_MIN;
    this.crystal = c;
    this.ice.load({ width: c.width, depth: c.depth, data: c.data, r: c.r, z: c.z, colors: stampColors(c.history) });
    this.touch();
  }

  turnTo(pose: Pose): void {
    this.aim = PITCH[pose];
    this.zoom = 1;
    this.touch();
  }

  setLook(o: { bright?: boolean; tint?: boolean }): void {
    this.bright = o.bright ?? this.bright;
    this.tint = o.tint ?? this.tint;
    this.touch();
  }

  /** GPU の描画が止まった */
  stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.settle);
  }

  /** 描き直しを頼む。動いている間は速く描き、止まったら縁をなめらかに描く */
  private touch(): void {
    if (this.stopped) return;
    this.fine = false;
    clearTimeout(this.settle);
    this.settle = setTimeout(() => {
      this.fine = true;
      this.request();
    }, SETTLE_MS);
    this.request();
  }

  private request(): void {
    if (this.raf || this.stopped) return;
    this.askedAt = perfNow();
    this.raf = requestAnimationFrame(() => this.frame());
  }

  private frame(): void {
    this.raf = 0;
    const { canvas } = this.els,
      w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    /* タブが隠れていた間の長い待ちは、上限で抑える */
    this.wait += (Math.min(200, perfNow() - this.askedAt) - this.wait) * 0.1;
    if (this.wait > SLOW_MS) this.slow = true;
    const jump = RM.matches,
      moving = this.ease(w / h, jump),
      [center, rim] = this.bright ? BRIGHT : DARK,
      look: Look = { bright: this.bright, tint: this.tint ? TINT : 0, center, rim, fine: this.fine && !moving },
      scale = this.scale / this.zoom;
    resizeCanvas(canvas, w, h, pixelRatio(this.slow && !look.fine ? 1 : 2));
    this.ice.draw({ yaw: this.yaw, pitch: this.pitch, scale }, look);
    this.rule(h / (2 * scale) / CELL_UM);
    if (moving) this.touch();
  }

  /** 傾きと大きさを目標へ寄せる。まだ動いていれば true */
  private ease(aspect: number, jump: boolean): boolean {
    let moving = false;
    if (this.aim !== null) {
      this.pitch += (this.aim - this.pitch) * (jump ? 1 : 0.16);
      if (Math.abs(this.aim - this.pitch) < 0.002) this.aim = null;
      else moving = true;
    }
    if (!this.crystal) return moving;
    const r = this.crystal.r + 1,
      z = this.crystal.z + 1,
      tall = r * Math.cos(this.pitch) + z * Math.sin(this.pitch),
      goal = Math.max(SCALE_MIN, Math.max(tall, (r / aspect) * 1.02) * MARGIN);
    this.scale += (goal - this.scale) * (jump ? 1 : 0.09);
    return moving || Math.abs(goal - this.scale) > goal * 0.002;
  }

  /** 目盛り。px は 1 µm の長さ */
  private rule(px: number): void {
    const um = BARS.findLast((l) => l * px < BAR_PX) ?? BARS[0],
      text = um < 1000 ? `${um} µm` : `${um / 1000} mm`;
    this.els.bar.style.width = `${(um * px).toFixed(1)}px`;
    if (this.els.barText.textContent !== text) this.els.barText.textContent = text;
  }

  /* ---------- 操作 ---------- */

  private rotate(dx: number, dy: number): void {
    this.yaw += dx;
    this.pitch = clamp(this.pitch + dy, 0, Math.PI / 2);
    this.aim = null;
    this.onTurn();
    this.touch();
  }

  private magnify(f: number): void {
    this.zoom = clamp(this.zoom * f, ZOOM_MIN, ZOOM_MAX);
    this.touch();
  }

  private listen(): void {
    const { canvas } = this.els,
      at = new Map<number, { x: number; y: number }>();
    /* 縦に送る指で結晶を回さないよう、指では横に TURN_PX 動いてから回す */
    let turning = false;
    const apart = (): number => {
      const [a, b] = [...at.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    canvas.addEventListener('pointerdown', (e) => {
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
      if (at.size === 1) this.rotate(dx * 0.008, -dy * 0.008);
      else if (before) this.magnify(apart() / before);
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(t, (e) => {
        at.delete(e.pointerId);
      });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.magnify(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
      },
      { passive: false },
    );
    const KEYS: Readonly<Record<string, () => void>> = {
      ArrowLeft: () => this.rotate(-0.1, 0),
      ArrowRight: () => this.rotate(0.1, 0),
      ArrowUp: () => this.rotate(0, -0.1),
      ArrowDown: () => this.rotate(0, 0.1),
      '+': () => this.magnify(1.25),
      ';': () => this.magnify(1.25),
      '-': () => this.magnify(0.8),
      '0': () => this.magnify(1 / this.zoom),
    };
    canvas.addEventListener('keydown', (e) => {
      const f = KEYS[e.key];
      if (!f || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      f();
    });
  }
}
