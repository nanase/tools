/** チューブラーベルの立体: 管・ふた・枠・ペダル・ハンマー。x は低い音から高い音へ、y は上、z は手前 [mm]。手前の列のふたの上面が y = 0 */
import { cross, dirOf, ident, look, type M4, move, mul, norm, type P3, persp, Solid } from '@lib/gfx/solid';
import { isBlack } from '@lib/music/note';
import { LO, NT, tubes } from './chimes';
import type { Point, Swing } from './hands';
import { type Mat, type Part, StageGL } from './stage-gl';
import { HAMMERS, HANG, type HamId } from './tone';

/** 隣の管との間隔、奥の列の高さと奥行き、管の半径 [mm] */
const GAP = 76,
  UP = 190,
  BACK = -135,
  R = 17,
  /** 柱の左右の位置と、床の高さ */
  POST = 5 * GAP + 62,
  FLOOR_Y = -1560;
export interface Slot {
  i: number;
  /** ふたの上面の中央 */
  x: number;
  y: number;
  z: number;
  /** 管の長さ */
  L: number;
  /** 奥の列（ピアノの黒鍵に当たる管）か */
  acc: boolean;
}
function layout(): Slot[] {
  let col = -1;
  return Array.from({ length: NT }, (_, i) => {
    const acc = isBlack(LO + i);
    if (!acc) col++;
    return {
      i,
      acc,
      x: (col + (acc ? 0.5 : 0) - 5) * GAP,
      y: acc ? UP : 0,
      z: acc ? BACK : 0,
      L: tubes[i].L * 1000,
    };
  });
}
export const slots: readonly Slot[] = layout();
/** 管 i を叩くとき、ハンマーの面の中央が来る位置。面の下寄りがふたの手前の角に当たる */
export const spot = (i: number): Point => ({ x: slots[i].x, y: slots[i].y + 5, z: slots[i].z + 15.3 });

const BRASS: Mat = { c: [0.95, 0.68, 0.32], metal: 1, rough: 0.16, kind: 1 },
  CAP: Mat = { c: [0.9, 0.62, 0.28], metal: 1, rough: 0.24 },
  STEEL: Mat = { c: [0.55, 0.57, 0.6], metal: 1, rough: 0.28 },
  DARK: Mat = { c: [0.035, 0.036, 0.04], metal: 0, rough: 0.45 },
  FELT: Mat = { c: [0.2, 0.03, 0.035], metal: 0, rough: 0.95, kind: 4 },
  CORD: Mat = { c: [0.62, 0.5, 0.34], metal: 0, rough: 0.8 },
  SHAFT: Mat = { c: [0.62, 0.38, 0.17], metal: 0, rough: 0.35, kind: 3 },
  FLOOR: Mat = { c: [0.19, 0.1, 0.055], metal: 0, rough: 0.35, kind: 2 };

const up = (u: number, v: number, w: number): P3 => [u, w, -v],
  same = (u: number, v: number, w: number): P3 => [u, v, w];
/** 管。曲げて描くので、長さの向きに細かく分ける */
function pipe(L: number): Solid {
  const N = 32,
    wall = Array.from({ length: N }, (_, k): [number, number] => [-14 - ((L - 14) * (N - 1 - k)) / N, R]);
  return new Solid().lathe([[-L + 0.1, R - 2], [-L, R - 2], [-L, R], ...wall], 28, up, dirOf(up));
}
const capSolid = (): Solid =>
  new Solid().lathe(
    [
      [-15, R],
      [-15, R + 1.6],
      [-2.5, R + 1.6],
      [-0.6, R + 0.4],
      [0, R - 2.4],
      [0, 3],
      [-3, 2.6],
      [-3, 0],
    ],
    32,
    up,
    dirOf(up),
  );
/** 管を吊す横木と、くぎとひも */
function hanger(): { rail: Solid; pegs: Solid; cord: Solid } {
  const rail = new Solid(),
    pegs = new Solid(),
    cord = new Solid(),
    drop = -HANG * slots[0].L;
  for (const acc of [false, true]) {
    const row = slots.filter((s) => s.acc === acc),
      y = row[0].y + drop,
      z = row[0].z - 42,
      w = acc ? POST + 34 : POST;
    rail.box(-w, w, y - 15, y + 15, z - 8, z + 8);
    for (const s of row)
      for (const e of [-1, 1]) {
        pegs.box(s.x + e * 27 - 3, s.x + e * 27 + 3, y - 3, y + 3, z + 8, s.z + 3);
        const far = s.x + e * 28,
          near = s.x + e * 15;
        cord.quad([far, y + 1.6, s.z + 2], [near, y - 0.4, s.z + 2], [near, y - 4, s.z + 2], [far, y - 1.6, s.z + 2]);
        cord.quad([far, y - 1.6, s.z + 1], [near, y - 4, s.z + 1], [near, y - 0.4, s.z + 1], [far, y + 1.6, s.z + 1]);
      }
  }
  /* 響きを止めるフェルトの後ろの横木 */
  rail.box(-POST, POST, -885, -830, -58, -44).box(-POST - 34, POST + 34, -665, -610, BACK - 58, BACK - 44);
  return { rail, pegs, cord };
}
/** 左右の柱と、車輪の付いた台 */
function stand(): { post: Solid; base: Solid } {
  const post = new Solid(),
    base = new Solid(),
    F = FLOOR_Y;
  for (const e of [-1, 1]) {
    const c = (u: number, v: number, w: number): P3 => [e * POST + u, w, BACK / 2 - 40 - v];
    post.lathe(
      [
        [F + 60, 17],
        [UP + 40, 17],
        [UP + 50, 11],
        [UP + 52, 0],
      ],
      24,
      c,
      dirOf(c),
    );
    base.box(e * POST - 26, e * POST + 26, F + 26, F + 62, BACK / 2 - 300, BACK / 2 + 260);
    for (const z of [-270, 230]) {
      const w = (u: number, v: number, q: number): P3 => [e * POST + q, F + 22 + u, BACK / 2 + z + v];
      base.lathe(
        [
          [-12, 0],
          [-12, 22],
          [12, 22],
          [12, 0],
        ],
        20,
        w,
        dirOf(w),
      );
    }
  }
  base.box(-POST, POST, F + 90, F + 118, BACK / 2 - 58, BACK / 2 - 30);
  return { post, base };
}
/** ハンマーの頭（直径 41 mm・長さ 70 mm）・頭の輪・先が太い柄 */
function hammerSolids(): { head: Solid; ring: Solid; stick: Solid } {
  const turn = (prof: readonly (readonly [number, number])[], n: number): Solid =>
    new Solid().lathe(prof, n, same, dirOf(same));
  return {
    head: turn(
      [
        [0, 0],
        [0, 17.5],
        [3, 20.5],
        [67, 20.5],
        [70, 17.5],
        [70, 0],
      ],
      28,
    ),
    ring: turn(
      [
        [12, 20.4],
        [12, 21.5],
        [18, 21.5],
        [18, 20.4],
      ],
      28,
    ),
    stick: turn(
      [
        [0, 7.5],
        [60, 7.5],
        [150, 10.5],
        [320, 11.5],
        [330, 8],
        [330, 0],
      ],
      16,
    ),
  };
}
/** 頭が進む向き。手前の少し上から、ふたの角へ斜めに当てる */
const AIM = norm([0, -0.42, -0.9]);
const frame = (x: P3, y: P3, z: P3, p: readonly number[]): M4 => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...p, 1]);

/** 管ごとのたわみ（長さの向きに 17 点 [mm]）と、光り方（0〜1） */
export type Bends = ReadonlyMap<number, readonly [Float32Array, number]>;
export class Stage {
  private readonly gl: StageGL;
  private w = 1;
  private h = 1;
  private vp: M4 = ident();
  private eye: P3 = [0, 0, 1];
  private fixed: Part[] = [];
  private pipes: Part[] = [];
  private caps: Part[] = [];
  /** 0 は叩く位置に寄った図、1 は全体の図 */
  full = 0;
  /** ペダルの踏み込み（0〜1）。離すとフェルトが管に触れる */
  pedal = 1;
  ham: HamId = 'std';
  constructor(cv: HTMLCanvasElement) {
    this.gl = new StageGL(cv);
  }
  async init(): Promise<void> {
    const { gl } = this;
    await gl.init();
    for (const { i, x, y, z, L } of slots) {
      gl.mesh(`t${i}`, pipe(L));
      this.pipes.push({ mesh: `t${i}`, mat: { ...BRASS }, at: move(x, y, z), len: L, seed: (i * 0.618) % 1 });
      this.caps.push({ mesh: 'cap', mat: { ...CAP }, at: move(x, y, z), len: L });
    }
    const F = FLOOR_Y,
      meshes: Record<string, Solid> = {
        cap: capSolid(),
        ...hanger(),
        ...stand(),
        ...hammerSolids(),
        felt: new Solid()
          .box(-POST + 20, POST - 20, -880, -835, -44, -30)
          .box(-POST + 60, POST - 60, -660, -615, BACK - 44, BACK - 30),
        rod: new Solid().box(-5, 5, 0, 640, -5, 5),
        lever: new Solid().box(-34, 34, -7, 7, -10, 150),
        floor: new Solid().quad([-2600, F, 1900], [2600, F, 1900], [2600, F, -1900], [-2600, F, -1900]),
      };
    for (const [id, s] of Object.entries(meshes)) gl.mesh(id, s);
    this.fixed = (
      [
        ['rail', STEEL],
        ['pegs', STEEL],
        ['cord', CORD],
        ['post', STEEL],
        ['base', DARK],
        ['floor', FLOOR],
      ] as const
    ).map(([mesh, mat]) => ({ mesh, mat, at: ident() }));
  }
  /** 図の大きさと full から、見る位置を決める */
  aim(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const a = w / h,
      e = this.full ** 2 * (3 - 2 * this.full),
      mix = (p: number, q: number): number => p + (q - p) * e,
      half = Math.tan(0.19),
      tall = mix(Math.max(470, 960 / a), Math.max(1960, 1180 / a)),
      d = tall / 2 / half,
      yaw = mix(-0.07, -0.34),
      pitch = mix(0.24, 0.1),
      to: P3 = [0, mix(262 - tall * 0.5, -655), mix(-50, -60)];
    this.eye = [
      to[0] + d * Math.sin(yaw) * Math.cos(pitch),
      to[1] + d * Math.sin(pitch),
      to[2] + d * Math.cos(yaw) * Math.cos(pitch),
    ];
    this.vp = mul(persp(1 / half, a, 200, 20000), look(this.eye, to));
    this.gl.shade(mix(620, 1250), mix(560, 1150), mix(0, -650));
  }
  draw(dpr: number, bends: Bends, swings: readonly Swing[]): void {
    const parts: Part[] = [...this.fixed];
    this.pipes.forEach((p, i) => {
      const [bend, glow] = bends.get(i) ?? [undefined, 0];
      for (const q of [p, this.caps[i]]) parts.push({ ...q, bend, mat: { ...q.mat, glow } });
    });
    parts.push(...this.damper());
    for (const s of swings) parts.push(...this.hammer(s));
    this.gl.draw(this.vp, this.eye, parts, this.w, this.h, dpr);
  }
  /** フェルト・棒・ペダル */
  private damper(): Part[] {
    const tilt = -0.02 - 0.14 * this.pedal,
      c = Math.cos(tilt),
      s = Math.sin(tilt);
    return [
      { mesh: 'felt', mat: FELT, at: move(0, 0, 14 - 10 * this.pedal) },
      { mesh: 'rod', mat: STEEL, at: move(0, -1500 - 18 * this.pedal, BACK / 2 + 6) },
      { mesh: 'lever', mat: STEEL, at: frame([1, 0, 0], [0, c, -s], [0, s, c], [0, -1500, BACK / 2]) },
    ];
  }
  /** 頭は AIM の向きにふたの角へ当たる。柄は頭と直角で、手前の下へ伸びる */
  private hammer({ x, y, z, back, side }: Swing): Part[] {
    const axis: P3 = [-AIM[0], -AIM[1], -AIM[2]],
      stick = norm([side * 0.62, -0.72, 0.336]),
      across = norm(cross(stick, axis)),
      face = [x, y, z].map((v, k) => v + axis[k] * back),
      mid = face.map((v, k) => v + axis[k] * 35),
      head = frame(across, cross(axis, across), axis, face),
      { color } = HAMMERS[this.ham];
    return [
      {
        mesh: 'head',
        mat: {
          c: color,
          metal: 0,
          rough: this.ham === 'soft' ? 0.95 : 0.42,
          kind: this.ham === 'hard' ? 0 : 4,
        },
        at: head,
      },
      { mesh: 'ring', mat: DARK, at: head },
      { mesh: 'stick', mat: SHAFT, at: frame(axis, cross(stick, axis), stick, mid) },
    ];
  }
  /** 立体の点の、図の中の位置 [px] */
  project([x, y, z]: P3): [number, number] {
    const { vp } = this,
      [a, b, w] = [0, 1, 3].map((i) => vp[i] * x + vp[4 + i] * y + vp[8 + i] * z + vp[12 + i]);
    return [((a / w + 1) * this.w) / 2, ((1 - b / w) * this.h) / 2];
  }
  /** 図の点が指す管。手前の列を先に見る */
  pick(px: number, py: number): number | null {
    for (const acc of [false, true]) {
      let best: number | null = null,
        gap = Number.POSITIVE_INFINITY;
      for (const s of slots) {
        if (s.acc !== acc) continue;
        const [ax, ay] = this.project([s.x, s.y, s.z]),
          [bx, by] = this.project([s.x, s.y - s.L, s.z]),
          reach = Math.max(8, Math.abs(this.project([s.x + (acc ? 30 : 27), s.y, s.z])[0] - ax)),
          d = Math.abs(px - ax - ((bx - ax) * (py - ay)) / (by - ay));
        if (py < ay - 16 || py > by + 6 || d >= reach || d >= gap) continue;
        gap = d;
        best = s.i;
      }
      if (best !== null) return best;
    }
    return null;
  }
}
