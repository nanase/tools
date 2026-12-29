/** 映像に重ねる線・点・名前（2D のキャンバス） */
import { fitContext } from '@lib/gfx/canvas';
import { behind, type Camera, FOCAL } from './camera';
import { type Box, FONT, type LabelOptions, Labels, type Placed } from './labels';
import { add, type V } from './vec';

const TAU = 2 * Math.PI;
/** 図に描く文字の書体 */
export const FACE = '"LINE Seed JP","Hiragino Sans",system-ui,sans-serif';
/** 線を隠す球。中心と半径 [km] */
export type Ball = readonly [V, number];

export interface LineOptions {
  alpha?: number;
  dash?: readonly number[];
  ball?: Ball;
  /** 光らせ、球の裏に回った部分は点線で続ける */
  glow?: boolean;
  /** 名前に必ず避けさせる線か、できれば避けさせる線か */
  avoid?: 'path' | 'faint';
}

/** 縁取りをした文字。(x, y) は揃える側の端と、文字の高さの中央 */
export function outlined(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  o: { color?: string; size?: number; align?: CanvasTextAlign; weight?: number } = {},
): void {
  c.font = `${o.weight ?? 600} ${o.size ?? 12}px ${FACE}`;
  c.textAlign = o.align ?? 'left';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = 3.4;
  c.strokeStyle = 'rgba(3,6,12,.85)';
  c.strokeText(text, x, y);
  c.fillStyle = o.color ?? '#e6e8e4';
  c.fillText(text, x, y);
}

export class Overlay {
  readonly labels: Labels;
  /** 前のコマで置いた名前 */
  placed: Placed[] = [];
  /** 図に重なっている画面の部品。名前が避ける */
  covers: readonly Box[] = [];
  private readonly widths = new Map<string, number>();

  constructor(
    readonly c: CanvasRenderingContext2D,
    readonly cam: Camera,
  ) {
    this.labels = new Labels((s) => this.width(s));
  }

  private width(s: string): number {
    let w = this.widths.get(s);
    if (w === undefined) {
      this.c.font = `600 ${FONT}px ${FACE}`;
      w = this.c.measureText(s).width;
      this.widths.set(s, w);
    }
    return w;
  }

  begin(dpr: number): void {
    const { c, cam } = this;
    fitContext(c.canvas, cam.w, cam.h, dpr);
    c.clearRect(0, 0, cam.w, cam.h);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    this.labels.begin();
    this.labels.boxes.push(...this.covers);
  }
  /** 頼まれた名前を置いて描く */
  end(dt: number): void {
    const { c, cam } = this;
    this.placed = this.labels.place(cam.w, cam.h, dt);
    for (const p of this.placed) {
      c.globalAlpha = p.alpha;
      if (p.lead) {
        c.strokeStyle = 'rgba(230,236,240,.7)';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(p.lead[0], p.lead[1]);
        c.lineTo(p.lead[2], p.lead[3]);
        c.stroke();
      }
      outlined(c, p.text, p.box[0], (p.box[1] + p.box[3]) / 2 + 0.5, { color: p.color, size: FONT });
    }
    c.globalAlpha = 1;
  }
  name(key: string, text: string, x: number, y: number, color: string, o?: LabelOptions): void {
    this.labels.add(key, text, x, y, color, o);
  }

  /** 点を順に結ぶ */
  line(ps: readonly V[], color: string, w: number, o: LineOptions = {}): void {
    if ((o.alpha ?? 1) < 0.01) return;
    if (this.stroke(ps, color, w, o, false) && o.glow) this.stroke(ps, color, w * 0.8, o, true);
  }

  /** 球の表にある部分か、裏（rear）にある部分だけを描く。描かずに残した部分があれば true を返す */
  private stroke(ps: readonly V[], color: string, w: number, o: LineOptions, rear: boolean): boolean {
    const { c, cam } = this,
      alpha = (o.alpha ?? 1) * (rear ? 0.6 : 1),
      center = o.ball && cam.relative(o.ball[0]),
      radius = o.ball ? o.ball[1] / cam.scale : 0,
      avoid = o.avoid && this.labels[o.avoid];
    let on = false,
      rest = false,
      lx = 0,
      ly = 0;
    c.beginPath();
    for (const [i, p] of ps.entries()) {
      const r = cam.relative(p);
      if (r[2] > FOCAL - 0.05) {
        on = false;
        continue;
      }
      if (center && behind(r, center, radius) !== rear) {
        rest = true;
        on = false;
        continue;
      }
      const [x, y] = cam.screen(r);
      if (Math.abs(x) > 2e5 || Math.abs(y) > 2e5) {
        on = false;
        continue;
      }
      if (!on) c.moveTo(x, y);
      else if (Math.abs(x - lx) + Math.abs(y - ly) < 0.7 && i < ps.length - 1) continue;
      else {
        c.lineTo(x, y);
        avoid?.push(lx, ly, x, y);
      }
      on = true;
      lx = x;
      ly = y;
    }
    c.setLineDash(rear ? [2, 5] : [...(o.dash ?? [])]);
    c.strokeStyle = color;
    if (o.glow && !rear) {
      c.globalAlpha = alpha * 0.22;
      c.lineWidth = w * 3.6;
      c.stroke();
    }
    c.globalAlpha = alpha;
    c.lineWidth = w;
    c.stroke();
    c.globalAlpha = 1;
    c.setLineDash([]);
    return rest;
  }

  /** 中心 o のまわりの円。a・b は円の面の 2 つの向き */
  ring(o: V, a: V, b: V, r: number, color: string, alpha: number): void {
    const ps: V[] = [];
    for (let i = 0; i <= 160; i++) {
      const t = (i / 160) * TAU;
      ps.push(add(add(o, a, r * Math.cos(t)), b, r * Math.sin(t)));
    }
    this.line(ps, color, 1, { alpha, avoid: 'faint' });
  }

  dot(x: number, y: number, r: number, color: string, alpha = 1): void {
    const { c } = this;
    c.globalAlpha = alpha;
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
    c.globalAlpha = 1;
  }

  /** a から b への矢印。先の画面での位置と、長さ [px] を返す */
  arrow(a: V, b: V, color: string, w: number, alpha: number, ball: Ball): { x: number; y: number; length: number } {
    const { cam, c } = this,
      tip = cam.relative(b),
      [x0, y0] = cam.project(a),
      [x, y] = cam.screen(tip),
      dir = Math.atan2(y - y0, x - x0),
      length = Math.hypot(y - y0, x - x0),
      head = Math.min(length * 0.5, 5 + w * 2.6);
    c.globalAlpha = alpha * (behind(tip, cam.relative(ball[0]), ball[1] / cam.scale) ? 0.25 : 1);
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x - Math.cos(dir) * head * 0.8, y - Math.sin(dir) * head * 0.8);
    c.stroke();
    c.beginPath();
    c.moveTo(x, y);
    for (const k of [-0.42, 0.42]) c.lineTo(x - Math.cos(dir + k) * head, y - Math.sin(dir + k) * head);
    c.closePath();
    c.fill();
    c.globalAlpha = 1;
    this.labels.faint.push(x0, y0, x, y);
    return { x, y, length };
  }
}
