/** 「電球の拡大」の図。電球の全体からフィラメントの表面の原子まで続けて拡大する */
import { fitContext } from '@lib/gfx/canvas';
import { bar } from '@lib/gfx/figure-marks';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { mix } from '@lib/num/mix';
import type { Area, FigureNotes, Spot } from '@lib/ui/figure-notes';
import { Steps } from '@lib/ui/zoom-steps';
import { Atoms, flux, UNIT } from './atoms';
import { Camera } from './camera';
import type { Kind } from './lamp';
import { poseAt, spotsAt } from './marks';
import { shapeOf } from './shape';
import type { State } from './state';
import { drawSurface, ground, room, surfaceSpots } from './surface';
import type { BulbView, Look } from './view';

/** 立体の図から原子の図へ切り替える範囲 */
const FADE = [2.55, 2.85] as const;
/** この位置まで、向きを変えられる */
const TURN = 2.5;
/** 段にこれより近いときだけ、名前を付ける */
const NEAR = 0.12;
/** 行き先へ近づく速さ [1/s]。段のボタンと、ホイール・指・キー */
const PACE = { stage: 2.6, step: 9 };
/** フィラメントがまわりを照らす強さ。「全体」と、それより拡大したとき */
const LIGHT: Record<Kind, readonly [number, number]> = { home: [0.08, 0.03], mini: [0.05, 0.012] };

/** 拡大の位置に合わせた、明るさの見せ方。拡大するほど露出とにじみを抑え、ガラスを消す */
export function lookAt(kind: Kind, z: number): Look {
  const near = Math.min(1, z);
  const mid = Math.min(1, z / 2);
  return {
    light: mix(...LIGHT[kind], near),
    expo: 4.5 * (1.15 / 4.5) ** mid,
    amb: mix(1, 0.8, near),
    glass: 1 - Math.min(1, z * 1.3),
    bloom: mix(0.85, 0.4, mid),
  };
}

/** 図を描く先 */
export interface Paper {
  w: number;
  h: number;
  dpr: number;
  /** 解説の文を避けた範囲 */
  A: Area;
  /** 名前と目盛りを描く canvas */
  over: CanvasRenderingContext2D;
}

export class Zoom {
  /** 拡大の位置（lib/ui/zoom-steps.ts）と、その行き先 */
  z = 0;
  goal = 0;
  private pace = PACE.stage;
  private turned = { yaw: 0.35, pitch: 0.1 };
  private readonly steps = new Steps();
  private readonly atoms: Atoms;
  private readonly cam = new Camera();

  constructor(
    private readonly st: State,
    /** WebGL を使えなければ null */
    private readonly view: () => BulbView | null,
    private readonly flat: HTMLCanvasElement,
  ) {
    this.atoms = new Atoms(st.gas);
  }

  /** いちばん近い段 */
  get stage(): number {
    return Math.round(this.z);
  }
  get turns(): boolean {
    return this.z <= TURN;
  }
  /** 原子の図が見えているか */
  get deep(): boolean {
    return this.z > FADE[0];
  }
  /** 電球の種類か封入ガスが変わった */
  refill(): void {
    this.atoms.reset(this.st.gas);
  }
  /** 段のボタン */
  to(n: number): void {
    this.goal = n;
    this.pace = PACE.stage;
  }
  /** スライダー。途中を省いてその位置にする */
  put(z: number): void {
    this.z = this.goal = z;
  }
  /** ホイール・2 本指・キー */
  by(d: number): void {
    const to = this.steps.move(this.goal, d, perfNow());
    if (to === this.goal) return;
    this.goal = to;
    this.pace = PACE.step;
  }
  turn(yaw: number, pitch: number): void {
    const t = this.turned;
    this.turned = { yaw: clamp(t.yaw + yaw, -0.95, 0.95), pitch: clamp(t.pitch + pitch, -0.35, 0.7) };
  }
  /** このホイールを、ページのスクロールに渡すか */
  passes(d: number): boolean {
    return this.steps.passes(this.goal, d, perfNow());
  }
  scrolled(): void {
    this.steps.scrolled = perfNow();
  }

  /** dt 秒だけ進める。still なら途中を省く。拡大がまだ動いている間は true */
  advance(dt: number, still: boolean): boolean {
    this.z += (this.goal - this.z) * (still ? 1 : Math.min(1, dt * this.pace));
    if (Math.abs(this.goal - this.z) < 0.002) this.z = this.goal;
    return this.z !== this.goal;
  }

  draw(p: Paper, notes: FigureNotes, dt: number, still: boolean): void {
    const { st, z, cam } = this;
    const { w, h, dpr, A, over } = p;
    const s = shapeOf(st.kind);
    const [cx, cy] = [A.x + A.w / 2, A.y + A.h / 2];
    const pose = poseAt(st.kind, z, this.turned, A, h);
    cam.aim(pose, w, h, [(cx / w) * 2 - 1, 1 - (cy / h) * 2], s.h * 4);
    const fade = clamp((z - FADE[0]) / (FADE[1] - FADE[0]), 0, 1);
    if (fade < 1) this.view()?.draw(st.kind, cam, (u) => st.F.at(u), dpr, lookAt(st.kind, z));
    this.flat.style.opacity = String(fade);

    const n = this.stage;
    let spots: Spot[] = n < 3 && Math.abs(z - n) < NEAR ? spotsAt(n, st.kind, cam, A) : [];
    const at = ground(w, A.h);
    if (fade > 0) {
      const found = this.drawAtoms(p, dt, still);
      if (n === 3) spots = found;
    }
    notes.place(spots);

    over.clearRect(0, 0, w, h);
    const [x, y] = [A.x + 14, A.y + A.h - 16];
    if (fade < 0.5) bar(over, 1 / cam.scale(pose.to), x, y);
    else {
      over.fillStyle = 'rgb(8 12 17/.78)';
      over.beginPath();
      over.roundRect(A.x + 6, A.y + A.h - 42, 136, 34, 6);
      over.fill();
      bar(over, UNIT / at.k, x, y);
    }
    if (Math.abs(z - n) < NEAR) notes.paint(over);
  }

  private drawAtoms({ w, h, dpr, A }: Paper, dt: number, still: boolean): Spot[] {
    const g = fitContext(this.flat, w, h, dpr);
    if (!g) return [];
    const { atoms, st } = this;
    const T = st.F.mid;
    const at = ground(w, A.h);
    atoms.height = room(at);
    if (still) atoms.still(T, flux(st.kind, T));
    else atoms.step(dt, T, flux(st.kind, T));
    drawSurface(g, atoms, at, w, h, T);
    return surfaceSpots(atoms, at, w, h, A);
  }
}
