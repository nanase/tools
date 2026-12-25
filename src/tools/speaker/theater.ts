/** スピーカの立体の図。外観から断面へ切り開き、部品・空気・名前・縮尺を合わせて描く */
import { fitContext, pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import type { Pose } from '@lib/ui/turn';
import { identity, lookAt, type M4, multiply, perspective, projectPoint, type V3 } from './matrix';
import { type BoxId, PEAK, PORT_S, SOUND } from './model';
import type { Now } from './motion';
import { HIST, type Item, Painter } from './paint';
import { block, type Scene, scene } from './parts';

export const HOME: Pose = { yaw: 0.78, pitch: 0.16 };
export const LIMIT = { yaw: 1.25, low: -0.35, high: 0.8 };
/** 縦の画角 [rad] */
const FOV = 0.42,
  BACK: V3 = [0.03, 0.037, 0.046],
  FLOOR: V3 = [0.1, 0.075, 0.057],
  WALL: V3 = [0.05, 0.057, 0.066],
  /** 空気の色の濃さを求める点の間隔 [mm] */
  RING = 40;
const mix = (a: number, b: number, k: number): number => a + (b - a) * k,
  /** v を ±m の中へなめらかに収める */
  soft = (v: number, m: number): number => m * Math.tanh(v / m);
/** 図の中のコーンが動ける幅 [mm]（外観・断面） */
export const travel = (open: number): number => mix(20, 15, open);
/** 図の中のコーンの位置 [mm]。限りを越える動きは収める。断面では、コイルが後ろの板に当たらない所まで */
export const placeOf = (x: number, boost: number, id: BoxId, open: number): number =>
  soft(x * 1000 * boost, id === 'phone' ? 0.42 : travel(open));

export interface Shot {
  id: BoxId;
  /** スピーカユニットだけを大きく見せるか */
  unit: boolean;
  /** 0 なら外観、1 なら断面 */
  open: number;
  /** 遅れ [s] ごとの動き */
  at: (late: number) => Now;
  /** 動きの倍率 */
  boost: number;
  /** コイルの明るさ 0〜1 */
  heat: number;
  pose: Pose;
  /** 図の大きさと、図を避ける四方の余白 [px] */
  w: number;
  h: number;
  pad: { left: number; right: number; top: number; bottom: number };
  /** 前のコマからの時間 [s] */
  dt: number;
}

export class Theater {
  /** 用意ができるまでは null */
  private painter: Painter | null = null;
  private readonly made = new Map<BoxId, Scene>();
  private readonly look: [number, number, number] = [0, 0, 0];
  private tall = 0;
  /** 床と壁。床の高さと大きさごとに 1 組だけ作る */
  private readonly rooms = new Map<string, readonly Item[]>();
  private was: BoxId | null = null;
  private readonly hist = new Float32Array(HIST * 4);
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly over: HTMLCanvasElement,
    private readonly sans: string,
  ) {}
  /** 描く用意をする。WebGL2 が使えなければ失敗する */
  async init(): Promise<void> {
    this.painter = await Painter.make(this.cv);
  }
  private get(id: BoxId): Scene {
    let s = this.made.get(id);
    if (!s) {
      s = scene(id);
      /* 手前の半分は、奥の半分を切り口の面で鏡に写した形。閉じると外観になる */
      const flip = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
        near = s.items
          .filter((i) => !i.flat && !i.solo)
          .map((i) => ({ ...i, at: multiply(flip, i.at ?? identity()), near: true }));
      s = { ...s, items: [...s.items, ...near] };
      this.made.set(id, s);
    }
    return s;
  }
  /** 外観の床と壁。切り開くと暗くなって消える */
  private around(s: Scene, id: BoxId, open: number): Item[] {
    const dim = 1 - open * 1.7,
      mini = id === 'phone',
      k = mini ? 0.32 : 1,
      base = s.air.mode ? s.air.outside[1] : s.air.wall[0],
      key = `${base},${k}`;
    if (dim <= 0) return [];
    let room = this.rooms.get(key);
    if (!room) {
      const under = base - 30 * k,
        far = 620 * k;
      room = [
        block(-3000 * k, 3000 * k, -2500 * k, far, under, base, { col: FLOOR, rough: 0.5, grain: 0.5 }),
        block(-3000 * k, 3000 * k, far, far + 20, under, base + 2600 * k, { col: WALL, rough: 0.95 }),
      ];
      this.rooms.set(key, room);
    }
    return room.map((r) => ({ ...r, col: [r.col[0] * dim, r.col[1] * dim, r.col[2] * dim] }));
  }
  /** 見る所と大きさを、目標へなめらかに寄せる */
  private aim({ id, unit, open, w, h, pad, dt }: Shot, s: Scene): number {
    const mini = id === 'phone',
      size = unit ? 232 : mini ? mix(178, s.tall, open) : s.tall,
      to: V3 = unit ? [-20, 0, 0] : mini ? [-3, 0, mix(64, s.look[2], open)] : s.look,
      jump = !this.was || (this.was === 'phone') !== mini || !dt,
      k = jump ? 1 : 1 - Math.exp(-dt * 7),
      usableW = w - pad.left - pad.right,
      usableH = h - pad.bottom - pad.top;
    this.was = id;
    this.tall = mix(this.tall, Math.max(size, (size * 1.16 * usableH) / usableW), k);
    for (let i = 0; i < 3; i++) this.look[i] = mix(this.look[i], to[i], k);
    return ((this.tall * h) / usableH / 2 / Math.tan(FOV / 2)) * 1.02;
  }
  draw(shot: Shot): void {
    const { painter } = this;
    if (!painter) return;
    const { id, open, at, boost, pose, w, h, pad } = shot,
      s = this.get(id),
      ratio = pixelRatio(2),
      mini = id === 'phone',
      far = this.aim(shot, s),
      c = this.look,
      flat = Math.cos(pose.pitch) * far,
      eye: V3 = [c[0] + flat * Math.sin(pose.yaw), c[1] - flat * Math.cos(pose.yaw), c[2] + far * Math.sin(pose.pitch)],
      lens = perspective(FOV, w / h, far * 0.25, far * 4, (pad.top - pad.bottom) / h);
    lens[8] = (pad.right - pad.left) / w;
    const view = multiply(lens, lookAt(eye, c)),
      now = at(0),
      move = placeOf(now.x, boost, id, open);
    /* 色は、中音の大きさの半分ほどで濃くする。箱の中は圧力で決める */
    for (let i = 0; i < HIST; i++) {
      const q = at((i * RING * s.air.size) / 1000 / SOUND);
      this.hist.set([q.front * 1.7, q.flow * 1.7, now.p / (mini ? 420 : 170), 0], i * 4);
    }
    resizeCanvas(this.cv, w, h, ratio);
    if (mini) painter.field(-110, 110, -70, 80, 1.05);
    else painter.field(-1300, 1300, -800, 800, 12.5);
    painter.lit = mini ? { c: [-4, 0, 62], r: 125 } : { c: [-90, 60, -50], r: 430 };
    painter.draw([...s.items, ...this.around(s, id, open)], {
      eye,
      view,
      back: BACK,
      move,
      slug: soft((now.port / PORT_S) * 1000 * boost, 62),
      air: s.air,
      hist: this.hist,
      shut: open > 0.995 ? 0 : (1 - open) * (mini ? 38 : id === 'board' ? 305 : 155) + 0.2,
      fade: Math.max(0, open * 3 - 2),
      heat: shot.heat,
      px: ratio * (w < 620 ? 0.85 : 1),
      /* 断面のスマートフォンは下の端だけを大きく見せ、上は操作のボタンの手前で背景に消す */
      lid: mini ? { from: (h - pad.top - 56) * ratio, to: (h - pad.top - 6) * ratio, k: open } : null,
    });
    this.label(shot, s, view, move, now);
  }
  /** 部品の名前・コイルに働く力・縮尺 */
  private label({ id, unit, open, w, h, pad }: Shot, s: Scene, view: M4, move: number, now: Now): void {
    const g = fitContext(this.over, w, h, pixelRatio(2));
    if (!g) return;
    g.clearRect(0, 0, w, h);
    const px = (x: number, z: number, y = 0): [number, number] => {
        const [a, b] = projectPoint(view, [x, y, z]);
        return [((a + 1) / 2) * w, ((1 - b) / 2) * h];
      },
      word = (t: string, x: number, y: number): void => {
        g.strokeStyle = 'rgb(7 10 13/.88)';
        g.lineWidth = 4;
        g.lineJoin = 'round';
        g.strokeText(t, x, y);
        g.fillText(t, x, y);
      };
    g.textBaseline = 'middle';
    const show = Math.max(0, open * 4 - 3);
    if (show > 0) {
      g.globalAlpha = show;
      g.font = `600 12.5px ${this.sans}`;
      g.fillStyle = '#fff';
      for (const t of !unit && id === 'bare' ? [] : s.tags) {
        const a = px(t.at[0] + (t.move ? move : 0), t.at[1], t.y),
          to = px(t.to[0], t.to[1]),
          right = to[0] > a[0],
          wide = g.measureText(t.k).width + 14,
          x = right ? Math.min(to[0], w - pad.right - wide) : Math.max(to[0], wide),
          y = Math.max(pad.top + 12, to[1]);
        g.strokeStyle = 'rgb(255 255 255/.75)';
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(...a);
        g.lineTo(x, y);
        g.stroke();
        g.beginPath();
        g.arc(a[0], a[1], 2.6, 0, 7);
        g.fill();
        g.textAlign = right ? 'left' : 'right';
        word(t.k, x + (right ? 6 : -6), y);
      }
      if (unit) {
        const v = clamp(now.i / PEAK, -1, 1) * 34;
        if (Math.abs(v) > 2.5) this.force(g, px(-56 + move, 15), px(-56 + move + v, 15), word);
      }
      g.globalAlpha = 1;
    }
    /* 縮尺 */
    const mini = id === 'phone',
      l = Math.abs(px(0, 0)[1] - px(0, mini ? 10 : 100)[1]),
      X = w - pad.right - 14,
      Y = h - 14;
    g.strokeStyle = 'rgb(255 255 255/.8)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(X - l, Y - 4);
    g.lineTo(X - l, Y);
    g.lineTo(X, Y);
    g.lineTo(X, Y - 4);
    g.stroke();
    g.fillStyle = '#dfe7ee';
    g.font = `500 12px ${this.sans}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText(mini ? '1 cm' : '10 cm', X - l / 2, Y - 8);
  }
  /** a から b への力の矢印 */
  private force(
    g: CanvasRenderingContext2D,
    a: [number, number],
    b: [number, number],
    word: (t: string, x: number, y: number) => void,
  ): void {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      ux = (b[0] - a[0]) / l,
      uy = (b[1] - a[1]) / l,
      q = Math.min(1, l / 26);
    g.save();
    g.strokeStyle = g.fillStyle = '#ffd75e';
    g.shadowColor = '#000';
    g.shadowBlur = 6;
    g.lineWidth = 7 * q;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
    g.beginPath();
    g.moveTo(b[0] + ux * 15 * q, b[1] + uy * 15 * q);
    g.lineTo(b[0] - uy * 10 * q, b[1] + ux * 10 * q);
    g.lineTo(b[0] + uy * 10 * q, b[1] - ux * 10 * q);
    g.fill();
    g.shadowBlur = 0;
    g.font = `700 14px ${this.sans}`;
    g.textAlign = 'center';
    word('力', b[0] + uy * 20, b[1] - Math.abs(ux) * 20);
    g.restore();
  }
}
