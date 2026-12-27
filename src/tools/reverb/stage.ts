/**
 * 部屋の図の立体の部分: 正面の壁を外した部屋の 3D モデルと、その中に重ねる波面の面。
 * 3D モデルは部屋・大きさ・色が変わったときだけ、波面は毎コマ描く。どちらも画面に出ない WebGL2 の canvas に描き、図の canvas へ写す
 */

import { onContextLoss } from '@lib/gfx/context-loss';
import { type Camera, camera } from './camera';
import { fronts, type Images } from './image';
import { buildRoom, depthOf, figures, type Walls } from './model';
import { type Look, ModelGL } from './model-gl';
import { OPEN, type Room, type Vec3 } from './room';
import { SheetGL } from './sheet-gl';
import type { RGB } from './solid';

/** 光の来る向き */
const LIGHT: Vec3 = [-0.45, -0.3, 0.84];
const DAY: Look = { amb: 0.78, sun: 0.42, tint: [1, 1, 1], night: false, wash: 0.28 };
const NIGHT: Look = { amb: 0.4, sun: 0.3, tint: [0.95, 0.98, 1.05], night: true, wash: 0 };
/** 波面のない所の面の色 */
const CALM: RGB = [0.95, 0.98, 1];
const CALM_NIGHT: RGB = [0.6, 0.75, 0.85];
/** 図の縁の余白 [CSS px] */
const PAD = 12;

/** 3D モデルで見せる壁の高さ [m]。天井の高い部屋は、床が小さくなりすぎないところで切る */
function showHeight(r: Room): number {
  const [Lx, Ly, H] = r.dim;
  return Math.min(H, Math.max(2.4, 1.12 * Math.max(r.src[2], r.rcv[2]) + 0.25, 0.55 * Math.sqrt(Lx * Ly)));
}

/** 壁の高さ。手前の南の壁は、床を隠さない低さで切る */
export function wallsOf(r: Room): Walls {
  const h = showHeight(r);
  return { w: h, e: h, n: h, s: Math.min(0.3 * r.rcv[2], 0.05 * Math.min(r.dim[0], r.dim[1])) };
}

/** 部屋と、波面の面と、見せる壁がすべて入る視点。w × h は図の画素、dpr は画素密度 */
export function roomCamera(r: Room, kind: string, walls: Walls, w: number, h: number, dpr: number): Camera {
  const [Lx, Ly] = r.dim,
    z = r.rcv[2],
    th = 0.03 * Math.sqrt(Lx * Ly),
    fit: Vec3[] = [];
  /* 壁のない所は、音源と聞き手の頭まで入れる */
  for (const [f, x0, y0, x1, y1] of [
    ['w', -th, -th, -th, Ly + th],
    ['e', Lx + th, -th, Lx + th, Ly + th],
    ['s', -th, -th, Lx + th, -th],
    ['n', -th, Ly + th, Lx + th, Ly + th],
  ] as const)
    for (const q of [-th, z, r.mat[f] === OPEN ? Math.max(r.src[2], z) + 0.2 : walls[f]])
      fit.push([x0, y0, q], [x1, y1, q]);
  /* 建物の奥行き */
  if (kind === 'yamabiko' && r.mat.e !== OPEN) for (const y of [0, Ly]) fit.push([Lx + depthOf(r), y, walls.e + 0.5]);
  return camera(
    { down: 52 * (Math.PI / 180), eye: Math.max(1.7, (3.4 * walls.n) / Math.hypot(Lx, Ly)) },
    r.dim,
    fit,
    w,
    h,
    PAD * dpr,
    z,
  );
}

/** 描く部屋と、図の大きさ・色 */
export interface Shot {
  room: Room;
  /** 部屋の例（家具の見せ方） */
  kind: string;
  w: number;
  h: number;
  dpr: number;
  night: boolean;
  /** 直接音・反射の波面の色（音源と聞き手にも使う） */
  marks: readonly [RGB, RGB];
}

export class Stage {
  /** 準備の途中・描ける・使えない（WebGL2 がない、シェーダを用意できない、文脈を失った） */
  state: 'wait' | 'ready' | 'gone' = 'wait';
  private model: ModelGL | null = null;
  private sheet: SheetGL | null = null;
  private roomKey = '';
  private shotKey = '';
  /** 最後に描いた波面の、部屋と図・鏡像・時刻 */
  private wave: { shot: string; im: Images; t: number } | null = null;

  /** redraw は、準備が済んだときと使えなくなったときに呼ぶ */
  constructor(redraw: () => void) {
    const gone = (): void => {
      this.state = 'gone';
      redraw();
    };
    try {
      const model = new ModelGL(),
        sheet = new SheetGL();
      this.model = model;
      this.sheet = sheet;
      for (const c of [model.canvas, sheet.canvas]) onContextLoss(c, { lost: gone });
      Promise.all([model.prepare(), sheet.prepare()]).then(() => {
        if (this.state !== 'wait') return;
        this.state = 'ready';
        redraw();
      }, gone);
    } catch {
      this.state = 'gone';
    }
  }

  /** 部屋の 3D モデルを g へ描く。視点と、音源・聞き手の立体の半径 [画素] を返す */
  drawRoom(g: CanvasRenderingContext2D, s: Shot): { cam: Camera; radius: number } {
    const { room: r, w, h } = s,
      walls = wallsOf(r),
      cam = roomCamera(r, s.kind, walls, w, h, s.dpr),
      /* 広い部屋では、音源と聞き手だけを実物より大きくする */
      scale = Math.max(1, (6.5 * s.dpr) / (0.15 * cam.k));
    if (this.state !== 'ready' || !this.model) return { cam, radius: 0 };
    const roomKey = JSON.stringify([r.dim, r.mat, s.kind, walls]),
      shotKey = JSON.stringify([roomKey, r.src, r.rcv, w, h, s.dpr, s.night, s.marks]);
    if (shotKey !== this.shotKey) {
      this.shotKey = shotKey;
      if (roomKey !== this.roomKey) {
        this.roomKey = roomKey;
        this.model.setRoom(buildRoom(r, s.kind, walls));
      }
      this.model.setMarks(figures(r, scale, s.marks));
      this.model.draw(cam, r, w, h, LIGHT, s.night ? NIGHT : DAY, Math.max(r.src[2], r.rcv[2], walls.n));
    }
    g.drawImage(this.model.canvas, 0, 0);
    return { cam, radius: 0.115 * scale * cam.k };
  }

  /** 波面の面を g へ重ねる。止めている間は、描いてある面をそのまま写す。drawRoom の後に呼ぶ */
  drawWaves(g: CanvasRenderingContext2D, s: Shot, cam: Camera, im: Images, t: number): void {
    if (this.state !== 'ready' || !this.sheet) return;
    const l = this.wave;
    if (l?.shot !== this.shotKey || l.im !== im || l.t !== t) {
      this.wave = { shot: this.shotKey, im, t };
      this.sheet.draw(cam, s.room, fronts(s.room, im, t), t, s.w, s.h, {
        direct: s.marks[0],
        reflected: s.marks[1],
        calm: s.night ? CALM_NIGHT : CALM,
        calmAlpha: s.night ? 0.07 : 0.1,
        light: LIGHT,
      });
    }
    g.drawImage(this.sheet.canvas, 0, 0);
  }
}
