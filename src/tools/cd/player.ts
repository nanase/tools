/** プレーヤーの中の部品と動き。ディスクの記録面の中心を原点とし、読み取り部は X 軸に沿って動く */
import {
  cyl,
  gear,
  group,
  lathe,
  type M4,
  move,
  mul,
  rackTeeth,
  ribbon,
  rod,
  rotY,
  rotZ,
  Shape,
  slab,
  type V3,
} from './shapes';
import { type Camera, type Item, type Material, type Mesh, Solid } from './solid';
import { R_IN } from './travel';

const STEEL: Material = { color: [0.72, 0.74, 0.77], metal: 1, gloss: 0.8 },
  BASE: Material = { color: [0.105, 0.118, 0.135], gloss: 0.35 },
  DARK: Material = { color: [0.05, 0.055, 0.065], gloss: 0.6 },
  BODY: Material = { color: [0.17, 0.19, 0.22], gloss: 0.45 },
  CREAM: Material = { color: [0.8, 0.76, 0.66], gloss: 0.45 },
  BRASS: Material = { color: [0.83, 0.62, 0.28], metal: 1, gloss: 0.7 },
  COPPER: Material = { color: [0.8, 0.36, 0.17], metal: 1, gloss: 0.6 },
  FLEX: Material = { color: [0.62, 0.3, 0.08], gloss: 0.7 },
  GLASS: Material = { color: [0.22, 0.36, 0.46], gloss: 1 },
  RUBBER: Material = { color: [0.03, 0.032, 0.036], gloss: 0.2 },
  DISC: Material = { color: [1, 1, 1], kind: 'disc' },
  LAYER: Material = { color: [0.82, 0.83, 0.85], metal: 1, gloss: 0.8 },
  CLEAR: Material = { color: [0.34, 0.5, 0.58], gloss: 1 },
  BEAM: Material = { color: [1, 0.16, 0.08], kind: 'beam', alpha: 0.55 },
  GLOW: Material = { ...BEAM, alpha: 1.4 };

/** 送りの歯車。ラックとかみ合う歯車と同じ軸の大きな歯車を、モータの小さな歯車が回す */
const RACK_Z = 21.4,
  MOD = 0.9,
  PINION = 14,
  WHEEL_MOD = 0.7,
  WHEEL = 40,
  SMALL = 11,
  PINION_R = (MOD * PINION) / 2,
  PINION_AT = [45, RACK_Z + PINION_R] as const,
  FEED_AT = [PINION_AT[0] + 11.6, PINION_AT[1] + 13.6] as const;
/** 対物レンズの中心の高さ */
export const LENS_Y = -3.4;
/** 光がディスクの記録面に集まる高さ（レンズから） */
const FOCAL = 4.32;
/** ディスクを切り取る角度 [rad] */
const CUT = 1.75;
const DISC_R = 60;

/** 断面で見える面。樹脂の上に、薄い反射膜と保護膜がある（膜は見えるように厚くした） */
const face = (y0: number, y1: number, r0: number, r1: number): Shape =>
  new Shape().quad([r0, y0, 0], [r1, y0, 0], [r1, y1, 0], [r0, y1, 0], [0, 0, 1]);

/** 部品の置き方。fixed は土台、spin は回る軸、sled は読み取り部、lens は対物レンズ */
type Frame = 'fixed' | 'spin' | 'disc' | 'sled' | 'lens' | 'pinion' | 'feed';
interface Part {
  shape: Shape;
  mat: Material;
  frame: Frame;
  /** ディスクより上にあり、影を落とさない */
  above?: boolean;
}
const parts = (): Part[] => {
  const part = (frame: Frame, mat: Material, ...shapes: Shape[]): Part => ({ frame, mat, shape: group(...shapes) });
  return [
    /* 土台。読み取り部の動く所を開ける */
    part(
      'fixed',
      BASE,
      slab([-74, 96], [-31, -27.5], [-56, 56], 6),
      slab([-70, 14], [-27.5, -25.5], [-52, 52], 4),
      slab([80, 92], [-27.5, -11], [-23, 16.9], 3),
      slab([9.6, 15.6], [-25.5, -12.4], [13.2, 17], 0.8),
      slab([9.6, 15.6], [-25.5, -12.4], [-17, -13.2], 0.8),
    ),
    part(
      'fixed',
      STEEL,
      ...[-46, 46].map((z) => new Shape().add(cyl(3, -25.5, -24, 6), move(-64, 0, z))),
      ...[-48, 48].map((z) => new Shape().add(cyl(3, -27.5, -26, 6), move(88, 0, z))),
      rod(12, 81, -15.5, -15, 1.5),
      rod(12, 81, -15.5, 15, 1.5),
      cyl(14.8, -25.5, -10, 64, 1),
      cyl(10, -10, -7.5),
      cyl(1.6, -8, 5.2, 24),
      new Shape().add(cyl(7.6, -27.5, -14.6, 48, 1), move(FEED_AT[0], 0, FEED_AT[1])),
    ),
    /* ディスクを載せる台 */
    part(
      'spin',
      DARK,
      lathe(
        [
          [0, -6],
          [6, -6],
          [7, -3],
          [15.6, -2.4],
          [16, -2],
          [16, -0.35],
          [0, -0.35],
        ],
        72,
      ),
    ),
    part(
      'spin',
      RUBBER,
      lathe(
        [
          [9, -0.4],
          [15.4, -0.4],
          [15.4, 0],
          [9, 0],
        ],
        72,
      ),
    ),
    /* 読み取り部。中心がレンズに来る */
    part(
      'sled',
      BODY,
      slab([-9, 13], [-19, -11.6], [-18.5, 17.8], 2, 0.8),
      slab([-9, 9], [-11.6, -9.8], [-10, 10], 1.4),
    ),
    part(
      'sled',
      CREAM,
      slab([-24, 24], [-17, -13], [17.6, RACK_Z - 1], 0.6, 0.2),
      rackTeeth(17, MOD, -17, -13, RACK_Z),
    ),
    part(
      'sled',
      STEEL,
      slab([-6.4, -4.4], [-9.8, -4.6], [-5.5, 5.5], 0.3, 0.3),
      slab([4.4, 6.4], [-9.8, -4.6], [-5.5, 5.5], 0.3, 0.3),
    ),
    part('sled', DARK, slab([-5, 5], [-9.8, -3.8], [-13.6, -11.6], 0.6, 0.3)),
    /* レンズと、上下に動かすコイル。4 本の針金の代わりに 2 本でつる */
    part(
      'lens',
      BRASS,
      ...[-3.1, 3.1].map((x) =>
        new Shape().add(rod(-3.4, 3.4, 0, 0, 0.16), mul(move(x, -4.6, -8.6), rotY(Math.PI / 2))),
      ),
    ),
    part('lens', COPPER, slab([-3.9, 3.9], [-7.6, -5], [-4.4, 4.4], 1.6, 0.3)),
    part(
      'lens',
      DARK,
      slab([-4.1, 4.1], [-5, -3.9], [-5, 5], 1.6, 0.3),
      lathe(
        [
          [2.6, -3.9],
          [3.2, -3.9],
          [3.1, -3.3],
          [2.5, -3.3],
        ],
        40,
      ),
    ),
    part(
      'lens',
      GLASS,
      lathe([
        [0, -4],
        [2.6, -4],
        [2.6, -3.6],
        [2.2, -3.2],
        [1.6, -2.92],
        [0.9, -2.76],
        [0, -2.7],
      ]),
    ),
    part(
      'pinion',
      CREAM,
      gear(PINION, MOD, -17.4, -12.6),
      cyl(1.3, -27.5, -9.4, 20),
      gear(WHEEL, WHEEL_MOD, -12.2, -9.8),
      cyl(4, -9.8, -8.8, 32),
    ),
    part('feed', BRASS, gear(SMALL, WHEEL_MOD, -12.4, -9.2), cyl(0.9, -15, -8.6, 16)),
    {
      ...part(
        'disc',
        DISC,
        lathe(
          [
            [7.5, 0],
            [DISC_R, 0],
            [DISC_R, 1.2],
            [7.5, 1.2],
            [7.5, 0],
          ],
          180,
        ),
      ),
      above: true,
    },
  ];
};
/** ディスクの断面 */
const sections = (): { shape: Shape; mat: Material }[] => [
  { shape: face(0, 0.92, 16.2, DISC_R), mat: CLEAR },
  { shape: face(0.92, 1.2, 22.5, 58.8), mat: LAYER },
  { shape: group(face(0.92, 1.2, 16.2, 22.5), face(0.92, 1.2, 58.8, DISC_R)), mat: CLEAR },
];
/** ディスクを上から押さえる部品 */
const clamps = (): { shape: Shape; mat: Material }[] => [
  {
    shape: lathe(
      [
        [0, 1.25],
        [14, 1.25],
        [15, 1.9],
        [14.6, 3.2],
        [9, 4.4],
        [4, 4.8],
        [3.4, 5.6],
        [0, 5.6],
      ],
      72,
    ),
    mat: DARK,
  },
  {
    shape: group(
      ...[0, 1, 2].map((i) =>
        new Shape().add(cyl(1, 3.7, 4.35, 20), mul(rotY((i * 2 * Math.PI) / 3), move(10.4, 0, 0))),
      ),
    ),
    mat: STEEL,
  },
];
/** レンズからディスクへ集まる光と、記録面の光の点 */
const beams = (): { shape: Shape; mat: Material }[] => [
  {
    shape: lathe(
      [
        [2.3, 0],
        [0.42, 3.4],
        [0.03, FOCAL],
      ],
      36,
    ),
    mat: BEAM,
  },
  {
    shape: lathe(
      [
        [0, FOCAL + 0.04],
        [0.42, FOCAL + 0.04],
      ],
      20,
    ),
    mat: GLOW,
  },
];

export interface PlayerState {
  /** 読む位置 [mm] */
  r: number;
  /** 回った角度 [rad] */
  angle: number;
  /** レンズを上下させる量 [mm] */
  lift: number;
  /** 反りで傾く角度 [rad] */
  tilt: number;
  /** ディスクの手前を切り取るか */
  cut: boolean;
}
type Placed = { mesh: Mesh; mat: Material };

export class Player {
  private readonly solid: Solid;
  private parts: (Placed & { frame: Frame; above?: boolean })[] = [];
  private sections: Placed[] = [];
  private clamps: Placed[] = [];
  private beams: Placed[] = [];
  private flex: { mesh: Mesh; r: number } | null = null;
  constructor(cv: HTMLCanvasElement) {
    this.solid = new Solid(cv);
  }
  async init(label: HTMLCanvasElement): Promise<void> {
    await this.solid.init(label);
    const upload = <T extends { shape: Shape }>({ shape, ...rest }: T) => ({ ...rest, mesh: this.solid.mesh(shape) });
    this.parts = parts().map(upload);
    this.sections = sections().map(upload);
    this.clamps = clamps().map(upload);
    this.beams = beams().map(upload);
  }
  draw(w: number, h: number, dpr: number, s: PlayerState, cam: Camera): void {
    const spin = rotY(s.angle),
      lens = move(s.r, s.lift, 0),
      /* ラックの歯と歯車の歯がかみ合う向きから、読み取り部の動いた分だけ回す */
      turn = (R_IN - s.r) / PINION_R + ((2 * Math.PI) / PINION) * (4 + (PINION_AT[0] - R_IN) / (Math.PI * MOD)),
      at: Record<Frame, M4> = {
        fixed: move(0, 0, 0),
        spin,
        disc: mul(spin, rotZ(s.tilt)),
        sled: move(s.r, 0, 0),
        lens,
        pinion: mul(move(PINION_AT[0], 0, PINION_AT[1]), rotY(turn)),
        feed: mul(move(FEED_AT[0], 0, FEED_AT[1]), rotY((-turn * WHEEL) / SMALL + 0.14)),
      },
      items: Item[] = this.parts.map(({ mesh, mat, frame, above }) => ({ mesh, mat, at: at[frame], shadow: !above }));
    items.push({ mesh: this.cable(s.r), mat: FLEX, at: at.fixed, shadow: true });
    if (s.cut)
      for (const a of [0, CUT]) {
        /* 断面の高さは、その向きの反りに合わせる */
        const m = mul(rotY(-a), rotZ(s.tilt * Math.cos(s.angle + a)));
        for (const p of this.sections) items.push({ ...p, at: m, shadow: false });
      }
    for (const p of this.clamps) items.push({ ...p, at: spin, shadow: false });
    for (const p of this.beams) items.push({ ...p, at: mul(lens, move(0, LENS_Y, 0)), shadow: false });
    this.solid.draw(items, w, h, dpr, cam, s.cut ? CUT : 0);
  }
  at(p: V3): [number, number] {
    return this.solid.at(p);
  }
  /** 読み取り部につながる平たい電線。長さをほぼ保つよう、読み取り部が近いほど大きくたわませる */
  private cable(r: number): Mesh {
    if (this.flex && Math.abs(r - this.flex.r) < 0.05) return this.flex.mesh;
    const x0 = r + 6,
      x1 = 84,
      sag = Math.max(2, Math.sqrt(Math.max(1, 74 ** 2 - (x1 - x0) ** 2)) * 0.34),
      ps = Array.from({ length: 31 }, (_, i): V3 => {
        const t = i / 30;
        return [x0 + (x1 - x0) * t, -15 + 4 * t, -18.5 - sag * Math.sin(Math.PI * t)];
      });
    if (this.flex) this.solid.drop(this.flex.mesh);
    const mesh = this.solid.mesh(ribbon(ps, 2.6));
    this.flex = { mesh, r };
    return mesh;
  }
}
