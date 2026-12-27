/**
 * 断面図の見る範囲。ホイールと 2 本指で拡大し、ドラッグと矢印キーで動かす。
 * 範囲が「自動」なら、ふだんは地下を、噴き上がる間は全体を見せる
 */
import { clamp } from '@lib/num/clamp';
import { type Aim, Camera, TAN } from './camera';

export const RANGES = ['auto', 'under', 'wide'] as const;
export type Range = (typeof RANGES)[number];
/** 図に出す範囲。rim は、口から出る蒸気が見えるように、地表を広く入れる */
type Look = 'under' | 'wide' | 'rim';

const UNDER: Aim = { x: 0, y: 0, z: -11.35, dist: 58.5, pitch: 0.1 };
const LOOKS: Readonly<Record<Look, Aim>> = {
  under: UNDER,
  wide: { x: 0, y: 0, z: 14, dist: 184, pitch: 0.075 },
  rim: { ...UNDER, z: -6.5, dist: 72 },
};
/** 拡大の倍率の下限と上限 */
const LIMITS: Readonly<Record<Look, readonly [number, number]>> = { under: [0.3, 9], rim: [0.3, 9], wide: [0.8, 24] };
/** 見せてよい地下の深さ [m] */
const FLOOR = -31;
/** 噴出の後も、全体を見せておく時間 [s] */
const HOLD_S = 2.5;
/** 地図を開いたとき、地図の右の端から縦穴までに空ける幅。横の空洞と、その名前が入る [px] */
const BESIDE = 220;
/** 画面の幅がこれより狭いと、縦穴が欠けないように引いて見せる [px] */
const NARROW = 560;

export class View {
  readonly cam = new Camera();
  range: Range = 'auto';
  private look: Look = 'under';
  private z = 1;
  private x = 0;
  private y = 0;
  /** 動かす前の範囲。「元に戻す」で戻す */
  private back: Range | null = null;
  private hold = 0;
  /** 視点を速く寄せる残りの時間 [s] */
  private quick = 0;
  private readonly fingers = new Map<number, [number, number]>();
  private pinch = 0;

  /** onChange は、範囲が変わったときと、図を動かしたとき（moved が true）に呼ぶ。onGrab は、図を押したときに呼ぶ */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly onChange: (moved: boolean) => void,
    onGrab: () => void,
  ) {
    canvas.addEventListener(
      'wheel',
      (e) => {
        const [min, max] = LIMITS[this.look];
        /* 限界まで拡大・縮小した後のホイールは、ページのスクロールに使う */
        if (e.deltaY > 0 ? this.z <= min : this.z >= max) return;
        e.preventDefault();
        this.zoom(this.at(e), Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)));
      },
      { passive: false },
    );
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, this.at(e));
      this.pinch = 0;
      onGrab();
    });
    canvas.addEventListener('pointermove', (e) => this.drag(e));
    for (const k of ['pointerup', 'pointercancel'] as const)
      canvas.addEventListener(k, (e) => {
        this.fingers.delete(e.pointerId);
        this.pinch = 0;
      });
    canvas.addEventListener('dblclick', () => this.reset());
    canvas.addEventListener('keydown', (e) => this.key(e));
  }

  private at(e: MouseEvent): [number, number] {
    const r = this.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  private drag(e: PointerEvent): void {
    const from = this.fingers.get(e.pointerId);
    if (!from) return;
    const to = this.at(e);
    this.fingers.set(e.pointerId, to);
    if (this.fingers.size === 2) {
      const [a, b] = [...this.fingers.values()],
        d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (this.pinch) this.zoom([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d / this.pinch);
      this.pinch = d;
      return;
    }
    /* 拡大していない間は、指 1 本の動きをページの送りに使う */
    if (this.fingers.size > 2 || (e.pointerType === 'touch' && this.canvas.style.touchAction !== 'none')) return;
    this.pan(from[0] - to[0], to[1] - from[1]);
  }
  private key(e: KeyboardEvent): void {
    const { clientWidth: w, clientHeight: h } = this.canvas,
      mid: [number, number] = [w / 2, h / 2],
      act = {
        '+': () => this.zoom(mid, 1.2),
        ';': () => this.zoom(mid, 1.2),
        '-': () => this.zoom(mid, 1 / 1.2),
        ArrowLeft: () => this.pan(-40, 0),
        ArrowRight: () => this.pan(40, 0),
        ArrowUp: () => this.pan(0, 40),
        ArrowDown: () => this.pan(0, -40),
        '0': () => this.reset(),
      }[e.key];
    if (!act || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    act();
  }

  /** 図を動かし始めたら、噴出に合わせた範囲の切り替えを止める */
  private take(): void {
    if (this.range === 'auto') {
      this.back = 'auto';
      this.range = this.look === 'wide' ? 'wide' : 'under';
    }
    this.look = this.range === 'wide' ? 'wide' : 'under';
    this.quick = 0.6;
  }
  /** 1 px の長さ [m] */
  private get scale(): number {
    return (2 * TAN * LOOKS[this.look].dist) / this.z / this.canvas.clientHeight;
  }
  private zoom([px, py]: [number, number], f: number): void {
    this.take();
    const before = this.scale,
      dx = px - this.canvas.clientWidth / 2,
      dy = py - this.canvas.clientHeight / 2;
    this.z = clamp(this.z * f, ...LIMITS[this.look]);
    const d = before - this.scale;
    this.x += dx * d;
    this.y -= dy * d;
    this.settle();
  }
  private pan(dx: number, dy: number): void {
    this.take();
    this.x += dx * this.scale;
    this.y += dy * this.scale;
    this.settle();
  }
  /** 動かした先を、見せてよい範囲に収める */
  private settle(): void {
    const { z, dist } = LOOKS[this.look],
      low = FLOOR + (TAN * dist) / this.z - z;
    this.x = clamp(this.x, -40, 40);
    this.y = clamp(this.y, low > 0 ? low : Math.max(-26 - z, low), Math.max(low, 70 - z));
    this.canvas.style.touchAction = this.z > 1.02 ? 'none' : '';
    this.onChange(true);
  }

  /** 拡大と移動をやめ、元の範囲に戻す */
  reset(): void {
    this.z = 1;
    this.x = this.y = 0;
    this.canvas.style.touchAction = '';
    if (this.back) this.range = this.back;
    this.back = null;
    this.quick = 0.9;
    this.onChange(false);
  }
  choose(range: Range): void {
    this.back = null;
    this.range = range;
    this.reset();
  }

  /**
   * 視点を進める。show は、いま噴き上がっているか（onset の場面では false）。cover は、左に開いた地図が
   * ふさぐ幅 [px]。まだ動いていれば true
   */
  update(dt: number, show: { onset: boolean; erupting: boolean; dry: boolean }, cover: number): boolean {
    this.hold = show.onset ? 0 : show.erupting ? HOLD_S : Math.max(0, this.hold - dt);
    if (this.range === 'auto') this.look = this.hold > 0 ? 'wide' : show.dry ? 'rim' : 'under';
    else this.look = this.range;
    this.quick = this.fingers.size ? 0.6 : Math.max(0, this.quick - dt);
    const base = LOOKS[this.look],
      to = { ...base, x: base.x + this.x, z: base.z + this.y, dist: base.dist / this.z };
    if (this.canvas.clientWidth < NARROW && this.look !== 'wide') {
      to.dist *= 1.16;
      to.z -= 0.2 / this.z;
    }
    if (cover) {
      const { clientWidth: w, clientHeight: h } = this.canvas;
      to.x -= (Math.max(0, cover + BESIDE - w / 2) * 2 * TAN * to.dist) / h;
    }
    return this.cam.toward(to, 1 - Math.exp(-dt * (this.quick ? 16 : 1.6)));
  }
}
