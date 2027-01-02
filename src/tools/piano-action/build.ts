/**
 * 立体の部品を組み立てる道具: 部品の一覧（名前・動く本体・解説の線を引く点・分解したときに動く向き）と、ねじ・軸のピン。
 * 形は solid-*.ts が部品の軸を原点にした座標で書く。x は鍵の前が正、y は上、z は低音の側が正 [mm]
 */

import { SOLID } from './parts';
import { type P3, path, Shape, STRIDE } from './shape';

/** 材質の番号 */
export const M = {
  spruce: 0,
  maple: 1,
  mapleY: 2,
  ivory: 3,
  ebony: 4,
  felt: 5,
  under: 6,
  red: 7,
  green: 8,
  leather: 9,
  brass: 10,
  steel: 11,
  alu: 12,
  lead: 13,
  dfelt: 14,
  black: 15,
  copper: 16,
  beech: 17,
  iron: 18,
  white: 19,
  cord: 20,
} as const;
export type Mat = keyof typeof M;
export interface PartDef {
  /** 部品の番号（PARTS の位置） */
  no: number;
  id: string;
  name: string;
  /** 一緒に動く本体 */
  body: string;
  /** 分解したときに動く向きと長さ [mm] */
  ex: P3;
  /** 名前を添える点（本体の座標） */
  at?: P3;
}
/** 部品の一覧。形を初めて作ったときに、その順で加わる */
export const PARTS: PartDef[] = [];
const byId = new Map<string, PartDef>();
export const partOf = (id: string): PartDef | undefined => byId.get(id);

export class Build {
  readonly s = new Shape();
  constructor(readonly body: string) {}
  /** 部品 id を材質 mat で作り始める。ex は分解したときに動く向き */
  p(id: string, name: string, mat: Mat, ex: P3 = [0, 0, 0], at?: P3): Shape {
    let d = byId.get(id);
    if (!d) {
      d = { no: PARTS.length, id, name, body: this.body, ex: [ex[0] * 1.3, ex[1] * 0.72, ex[2] * 1.5] };
      byId.set(id, d);
      PARTS.push(d);
    }
    if (at) d.at = at;
    this.s.part = d.no;
    this.s.ex = d.ex;
    return this.m(mat);
  }
  /** 同じ部品の続きを別の材質で */
  m(mat: Mat): Shape {
    this.s.mat = M[mat];
    return this.s;
  }
}
/** 整調で動く所の、標準からのずれ [mm] */
export const RG = { str: 0, button: 0, drop: 0, front: 0, cx: 0, cy: 0 };
export const face = (b: keyof typeof SOLID, i: number) => path(SOLID[b][i][1]);
/** xz の輪郭を y の向きに押し出す */
export const top = (x: number, y: number, z: number): P3 => [x, z, -y];
/** ねじ: 頭は下の端が o。dir は頭のある向き */
export function screw(s: Shape, o: P3, dir: P3, r: number, len: number, head = r * 2.1, hh = 2.2) {
  s.spin(
    o,
    dir,
    [
      [-len, r * 0.6],
      [-len + 2, r],
      [0, r],
    ],
    14,
  );
  s.spin(
    o,
    dir,
    [
      [0, head],
      [hh * 0.5, head],
      [hh, head * 0.55],
    ],
    20,
  );
  /* 上を向く頭には、ねじ回しの溝の線を付ける */
  if (Math.abs(dir[1]) > 0.7)
    s.box(
      o[0] - head * 0.5,
      o[0] + head * 0.5,
      o[1] + dir[1] * hh - 0.1,
      o[1] + dir[1] * hh + 0.15,
      o[2] - 0.45,
      o[2] + 0.45,
      0,
    );
}
export const pin = (b: Build, id: string, name: string, x: number, y: number, h: number, ex: P3) => {
  b.p(id, name, 'red', ex);
  for (const s of [-1, 1])
    b.s.spin(
      [x, y, s * (h - 0.35)],
      [0, 0, s],
      [
        [0, 2],
        [0.45, 2],
      ],
      18,
    );
  b.m('steel').spin(
    [x, y, -h - 0.35],
    [0, 0, 1],
    [
      [0, 0.64],
      [2 * h + 0.7, 0.64],
    ],
    12,
  );
};

/** 一部の部品だけを取り出す */
export function pickParts(b: Build, body: string, keep: (id: string) => boolean): Build {
  const o = new Build(body),
    d = b.s.d,
    tri = STRIDE * 3;
  for (let i = 0; i < d.length; i += tri)
    if (keep(PARTS[d[i + 6]].id)) for (let k = 0; k < tri; k++) o.s.d.push(d[i + k]);
  return o;
}
