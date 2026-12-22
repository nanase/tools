/** 温度と水蒸気の図。小さな結晶の絵の上に、今の空気の点とその軌跡を描く。点を引くと空気が変わる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { minus } from '@lib/num/format';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { TEMPS, TILE, VAPORS } from './atlas';
import type { Moment } from './grower';
import { G_STEP, T_STEP } from './params';
import { G_MAX, G_MIN, saturatedExcess, T_MAX, T_MIN } from './physics';
import { tempCss } from './tint';

/** 図のまわりの余白 [px] */
const PAD = { left: 40, right: 14, top: 22, bottom: 34 };
/** 温度の色の目盛りの太さ [px] */
const SCALE_PX = 5;
/** 指で触れたとき、点をつかんだとみなす距離と、押しただけとみなすずれ [px] */
const GRAB_PX = 34;
const TAP_PX = 10;
/** 軌跡の点を置く間隔 */
const TRAIL_STEP = 0.15;
/** 縦の 1 を横の何 °C とみなすか（軌跡の間隔を測るため） */
const G_AS_T = 60;

type Point = readonly [t: number, g: number];

export interface DiagramOptions {
  /** 空気を変えた */
  onPick: (t: number, g: number) => void;
  /** 点をつかんでいる間は true */
  onHold: (held: boolean) => void;
}

export class Diagram {
  private point: Point = [-15, 0.2];
  private trail: Point[] = [];
  private atlas: HTMLImageElement | null = null;
  private w = 0;
  private h = 0;
  private raf = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly canvas: HTMLCanvasElement,
    atlasUrl: string,
    private readonly opt: DiagramOptions,
  ) {
    const img = new Image();
    img.onload = () => {
      this.atlas = img;
      this.touch();
    };
    img.src = atlasUrl;
    this.listen();
    new ResizeObserver(() => this.touch()).observe(host);
    onThemeChange(() => this.touch());
  }

  set(t: number, g: number): void {
    this.point = [t, g];
    this.touch();
  }

  /** 結晶が育った間の空気の軌跡 */
  setTrail(history: readonly Moment[]): void {
    const out: Point[] = [];
    for (const { t, g } of history) {
      const last = out[out.length - 1];
      if (!last || Math.abs(last[0] - t) + Math.abs(last[1] - g) * G_AS_T > TRAIL_STEP) out.push([t, g]);
    }
    this.trail = out;
    this.touch();
  }

  private readonly x = (t: number): number => PAD.left + (t / T_MIN) * (this.w - PAD.left - PAD.right);
  private readonly y = (g: number): number => this.h - PAD.bottom - (g / G_MAX) * (this.h - PAD.top - PAD.bottom);

  private touch(): void {
    if (!this.raf)
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.draw();
      });
  }

  private draw(): void {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    this.w = w;
    this.h = h;
    const c = fitContext(this.canvas, w, h, pixelRatio(2));
    if (!c) return;
    c.clearRect(0, 0, w, h);
    const css = cssVars(this.host),
      box = [PAD.left, PAD.top, w - PAD.left - PAD.right, h - PAD.top - PAD.bottom] as const;
    c.fillStyle = css('--sn-sky');
    c.fillRect(...box);
    this.icons(c, w);
    this.scale(c);
    this.axes(c, css);
    c.save();
    c.beginPath();
    c.rect(...box);
    c.clip();
    this.saturation(c, css);
    this.path(c);
    c.restore();
    const [t, g] = this.point;
    c.beginPath();
    c.arc(this.x(t), this.y(g), 9, 0, 7);
    c.fillStyle = tempCss(t);
    c.fill();
    c.lineWidth = 2.5;
    c.strokeStyle = '#fff';
    c.stroke();
  }

  private icons(c: CanvasRenderingContext2D, w: number): void {
    const img = this.atlas;
    if (!img) return;
    const across = ((w - PAD.left) / TEMPS.length) * 1.02,
      down = this.y(VAPORS[1]) - this.y(VAPORS[0]),
      s = Math.min(44, across, down);
    for (const [i, t] of TEMPS.entries())
      for (const [j, g] of VAPORS.entries())
        c.drawImage(img, i * TILE, j * TILE, TILE, TILE, this.x(t) - s / 2, this.y(g) - s / 2, s, s);
  }

  /** 温度の色の目盛り。軌跡・今の点・結晶の「温度の色」と同じ色 */
  private scale(c: CanvasRenderingContext2D): void {
    const y = this.h - PAD.bottom - SCALE_PX;
    for (let x = PAD.left; x < this.w - PAD.right; x++) {
      c.fillStyle = tempCss(((x - PAD.left) / (this.w - PAD.left - PAD.right)) * T_MIN);
      c.fillRect(x, y, 1, SCALE_PX);
    }
  }

  private axes(c: CanvasRenderingContext2D, css: (k: string) => string): void {
    const bottom = this.h - PAD.bottom;
    c.font = `11px ${css('--sans')}`;
    c.fillStyle = css('--ink-3');
    c.textAlign = 'center';
    for (let t = 0; t >= T_MIN; t -= 5) c.fillText(minus(String(t)), this.x(t), bottom + 15);
    c.fillText('温度（°C）', (PAD.left + this.w - PAD.right) / 2, this.h - 4);
    c.textAlign = 'right';
    for (let g = 0; g < G_MAX + 0.01; g += 0.1) c.fillText(g.toFixed(1), PAD.left - 5, this.y(g) + 4);
    c.textAlign = 'left';
    c.fillText('余分な水蒸気（g/m³）', 2, 13);
  }

  /** 水が飽和する線。雲の中の空気は、ほぼこの線の上にある */
  private saturation(c: CanvasRenderingContext2D, css: (k: string) => string): void {
    c.beginPath();
    for (let t = 0; t >= T_MIN; t -= 0.5) c.lineTo(this.x(t), this.y(saturatedExcess(t)));
    c.strokeStyle = css('--sn-sat');
    c.lineWidth = 1.6;
    c.setLineDash([5, 4]);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = css('--sn-sat-ink');
    c.textAlign = 'center';
    c.font = `600 11.5px ${css('--sans')}`;
    c.fillText('水の飽和（湿度 100 %）', this.x(-14), this.y(0.2405) + 4);
  }

  private path(c: CanvasRenderingContext2D): void {
    const L = this.trail;
    if (!L.length) return;
    c.lineCap = c.lineJoin = 'round';
    /* 今の点までつなぐ */
    const all = [...L, this.point];
    for (const [width, color] of [
      [6, () => 'rgb(8 12 18 / .8)'],
      [3, tempCss],
    ] as const) {
      c.lineWidth = width;
      for (let i = 1; i < all.length; i++) {
        c.beginPath();
        c.moveTo(this.x(all[i - 1][0]), this.y(all[i - 1][1]));
        c.lineTo(this.x(all[i][0]), this.y(all[i][1]));
        c.strokeStyle = color(all[i][0]);
        c.stroke();
      }
    }
    c.beginPath();
    c.arc(this.x(L[0][0]), this.y(L[0][1]), 3.5, 0, 7);
    c.fillStyle = '#fff';
    c.fill();
  }

  /** 刻みにそろえて知らせる */
  private pick(t: number, g: number): void {
    const snap = (v: number, step: number): number => Number((Math.round(v / step) * step).toFixed(2));
    this.opt.onPick(clamp(snap(t, T_STEP), T_MIN, T_MAX), clamp(snap(g, G_STEP), G_MIN, G_MAX));
  }

  private listen(): void {
    const el = this.host;
    let held = false,
      /* 点から離れた所に触れた指。動かさずに離したら、そこの空気に変える */
      tap: { id: number; x: number; y: number } | null = null;
    const spot = (e: { clientX: number; clientY: number }): [number, number] => {
      const b = this.canvas.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    const at = (e: PointerEvent): void => {
      const [x, y] = spot(e),
        kx = (x - PAD.left) / (this.w - PAD.left - PAD.right),
        ky = (this.h - PAD.bottom - y) / (this.h - PAD.top - PAD.bottom);
      this.pick(kx * T_MIN, ky * G_MAX);
    };
    const onPoint = (e: { clientX: number; clientY: number }): boolean => {
      const [x, y] = spot(e);
      return Math.hypot(x - this.x(this.point[0]), y - this.y(this.point[1])) < GRAB_PX;
    };
    /* 図の上からも画面を送れるよう、指では点をつかんだときだけ送りを止める */
    el.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1 && onPoint(e.touches[0])) e.preventDefault();
      },
      { passive: false },
    );
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !onPoint(e)) {
        tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
      held = true;
      el.setPointerCapture(e.pointerId);
      this.opt.onHold(true);
      at(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (held) at(e);
    });
    el.addEventListener('pointerup', (e) => {
      if (tap?.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < TAP_PX) at(e);
      tap = null;
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      el.addEventListener(t, () => {
        tap = null;
        if (!held) return;
        held = false;
        this.opt.onHold(false);
      });
    const KEYS: Readonly<Record<string, Point>> = {
      ArrowLeft: [T_STEP, 0],
      ArrowRight: [-T_STEP, 0],
      ArrowUp: [0, G_STEP],
      ArrowDown: [0, -G_STEP],
    };
    el.addEventListener('keydown', (e) => {
      const d = KEYS[e.key];
      if (!d) return;
      e.preventDefault();
      this.pick(this.point[0] + d[0], this.point[1] + d[1]);
    });
  }
}
