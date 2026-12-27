/**
 * 吸気・排気の管を描く道具。座標は図の px で、u が流れの向き、v が流れに対して右（横に置いた管では下）。
 * 管の薄い板は太い実線、厚みのある部品は斜線の切り口で表す
 */

import { svgEl } from '@lib/ui/dom';
import { num as n, offset, type Polyline, type Pt, pathOf } from './geometry';
import { type Hatch, Paint } from './paint';

/** 圧力で塗る 1 か所。モデルの区間の番号 seg と、その中の位置 q（0〜1） */
export interface Cell {
  paint: Paint;
  seg: number;
  q: number;
}
type Range = readonly [number, number];
/** 管や部屋の縁の v。u によって変わるときは関数 */
type Edge = number | ((u: number) => number);

/** 継ぎ目に地が出ないよう、隣の塗りと重ねる長さ [px] */
const LAP = 0.8;

/** 製図の線と切り口 */
export class Ink {
  constructor(
    readonly g: Element,
    protected readonly hatch: Hatch,
  ) {}
  path(cls: string, d: string, parent = this.g): SVGPathElement {
    return svgEl<SVGPathElement>('path', { class: cls, d }, parent);
  }
  /** 切り口（斜線）。鋳物は粗い斜線、薄い部品は細かい斜線 */
  cut(d: string, fine = false, parent = this.g, cls = 'en-cut'): void {
    this.path(cls, d, parent);
    svgEl('path', { d, fill: `url(#${fine ? this.hatch.fine : this.hatch.coarse})` }, parent);
  }
}

export class Brush extends Ink {
  readonly cells: Cell[] = [];

  /** 板の切り口（太い実線） */
  wall(d: string): void {
    this.path('en-wall', d);
  }
  rect(u0: number, u1: number, v0: number, v1: number, fine = false): void {
    this.cut(`M${n(u0)} ${n(v0)}H${n(u1)}V${n(v1)}H${n(u0)}Z`, fine);
  }
  /** 折れ線 ps に沿った、厚さ t の殻の切り口。厚みは offset の向きに付ける */
  skin(ps: readonly Pt[], t: number): void {
    this.cut(pathOf([...ps, ...offset(ps, t).reverse()]));
  }
  /** 流れの向きの矢印。back で逆向き */
  arrow(u: number, v: number, back = false): void {
    const d = back ? -1 : 1;
    this.path('en-flow', `M${n(u - 3.5 * d)} ${n(v - 3.2)}L${n(u + 3 * d)} ${n(v)}L${n(u - 3.5 * d)} ${n(v + 3.2)}`);
  }
  /** u の範囲を count 個に分け、モデルの区間 seg の q の範囲の圧力で塗る */
  gas(seg: number, u: Range, top: Edge, bottom: Edge, q: Range, count: number): void {
    const at = (e: Edge, x: number) => (typeof e === 'number' ? e : e(x));
    this.split(seg, u, q, count, (a, b) =>
      pathOf([
        [a, at(top, a)],
        [b, at(top, b)],
        [b, at(bottom, b)],
        [a, at(bottom, a)],
      ]),
    );
  }
  /** 中心線に沿った太さ w の管。中を圧力で塗り、左右に壁を引く */
  tube(line: Polyline, along: Range, w: number, seg: number, q: Range, count: number): void {
    this.fill(line, along, w, seg, q, count);
    for (const side of line.walls(along[0], along[1], w)) this.wall(pathOf(side, false));
  }
  /** 中心線に沿った太さ w の範囲を、圧力で塗る */
  fill(line: Polyline, along: Range, w: number, seg: number, q: Range, count: number): void {
    this.split(seg, along, q, count, (a, b) => line.strip(a, b, w));
  }
  /** 中心線に沿った管の外側の肉（フランジやスロットルボディ）。w は内側と外側の太さ */
  sleeve(line: Polyline, [a, b]: Range, w: Range): void {
    const inner = line.walls(a, b, w[0]),
      outer = line.walls(a, b, w[1]);
    for (const i of [0, 1]) this.cut(pathOf([...inner[i], ...outer[i].reverse()]));
  }

  private split(seg: number, [a, b]: Range, [q0, q1]: Range, count: number, shape: (a: number, b: number) => string) {
    const step = (b - a) / count;
    for (let k = 0; k < count; k++) {
      /* 隣と重ねる。先頭は、前にある管の側へ重ねる */
      const start = a + step * k - (k ? 0 : LAP),
        end = a + step * (k + 1) + (k < count - 1 ? LAP : 0);
      this.cells.push({
        paint: new Paint(this.path('', shape(start, end))),
        seg,
        q: q0 + ((q1 - q0) * (k + 0.5)) / count,
      });
    }
  }
}
