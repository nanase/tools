/** 立体の図の見る範囲。板が細くなりすぎる幅では一部だけを写し、下の小さな図で左右に動かす */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { OWN, PICKED } from './marks';
import type { Stage } from './scene';

/** 手前の列の板 1 枚に取る幅の下限 [px] */
const FINGER = 27;
/** 端の板の外に見せる余白 [mm] */
const EDGE = 60;
export class Camera {
  /** 見る範囲の中央の行き先 [mm] */
  private to = 0;
  constructor(
    private readonly stage: Stage,
    private readonly map: HTMLCanvasElement,
    private readonly moved: () => void,
  ) {
    let grip: number | null = null;
    const at = (e: PointerEvent): number => {
      const r = map.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width - 0.5) * this.full;
    };
    map.addEventListener('pointerdown', (e) => {
      map.setPointerCapture(e.pointerId);
      const x = at(e),
        { cx, wide } = stage;
      /* 囲みの中を押したら、つかんだ所を保って動かす。外なら、そこを中央にする */
      grip = Math.abs(x - cx) < wide / 2 ? x - cx : 0;
      this.jump(x - grip);
    });
    map.addEventListener('pointermove', (e) => {
      if (grip !== null) this.jump(at(e) - grip);
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      map.addEventListener(t, () => {
        grip = null;
      });
  }
  private get full(): number {
    return this.stage.span + 2 * EDGE;
  }
  /** 一部だけを写しているか */
  get part(): boolean {
    return this.stage.wide < this.full - 1;
  }
  /** 図の幅 w [px] に合わせて、写す幅を決める */
  fit(w: number): void {
    const { stage } = this,
      front = stage.slots.filter((s) => !s.acc).length;
    stage.wide = Math.min(this.full, (w / FINGER) * (stage.span / front));
    this.map.hidden = !this.part;
    this.jump(this.to);
  }
  private clamp(x: number): number {
    const room = (this.full - this.stage.wide) / 2;
    return Math.min(room, Math.max(-room, x));
  }
  /** すぐに移る */
  jump(x: number): void {
    this.to = this.clamp(x);
    this.stage.cx = this.to;
    this.moved();
  }
  /** ゆっくり向かう */
  aim(x: number): void {
    this.to = this.clamp(x);
  }
  /** 位置 x が見えるようにする */
  show(x: number): void {
    const { wide } = this.stage;
    if (Math.abs(x - this.to) > wide * 0.42) this.aim(x);
  }
  /** 動いている途中なら true */
  step(dt: number, still: boolean): boolean {
    const { stage, to } = this,
      d = to - stage.cx;
    if (still || Math.abs(d) < 0.5) {
      stage.cx = to;
      return false;
    }
    stage.cx += d * (1 - Math.exp(-dt * 2.4));
    return true;
  }
  /** 全体の小さな図 */
  draw(lit: ReadonlySet<number>, sel: number, own: ReadonlyMap<number, unknown>): void {
    const { map, stage, full } = this;
    if (map.hidden) return;
    const w = map.clientWidth,
      h = map.clientHeight,
      c = fitContext(map, w, h, pixelRatio(2));
    if (!c) return;
    const k = w / full,
      px = (x: number): number => (x + full / 2) * k,
      high = (h / 2 - 4) / (2 * stage.slots[0].hl);
    c.clearRect(0, 0, w, h);
    stage.slots.forEach((s, i) => {
      const len = 2 * s.hl * high;
      const y = s.acc ? h / 2 - 0.5 - len : h / 2 + 0.5,
        bw = Math.max(1, 2 * s.hw * k);
      c.fillStyle = i === sel ? PICKED : lit.has(i) ? '#fff' : s.acc ? '#7d868e' : '#aab3ba';
      c.fillRect(px(s.x - s.hw), y, bw, len);
      if (!own.has(s.bar.n)) return;
      c.fillStyle = OWN;
      c.fillRect(px(s.x - s.hw), s.acc ? y : y + len - 4, bw, 4);
    });
    const x0 = px(stage.cx - stage.wide / 2) + 1;
    c.strokeStyle = '#fff';
    c.lineWidth = 2;
    c.strokeRect(x0, 1, stage.wide * k - 2, h - 2);
  }
}
