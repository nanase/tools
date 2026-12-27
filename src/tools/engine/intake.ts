/**
 * 吸気の管の断面: ポートの口から、インジェクター、スロットルボディ、エアクリーナーの箱まで。
 * モデルの吸気の区間はスロットルの弁から吸気弁までなので、弁より手前は大気の圧力（背景色）のままにする。
 * 寸法は断面と同じ縮尺 s [px/mm]。公表されていないので、形は仮定である
 */

import { svgEl } from '@lib/ui/dom';
import { Brush, type Cell } from './brush';
import { num as n, type Polyline, type Pt, pathOf } from './geometry';
import type { Hatch } from './paint';

/** 管の太さ [mm] */
export const INTAKE_D = 23;
/** エアクリーナーの箱の長さと、管の中心から上の面・下の面まで [mm] */
const BOX_L = 82,
  BOX_TOP = 43,
  BOX_BOTTOM = 27;

export class Intake {
  readonly cells: Cell[];
  /** スロットルの弁の軸の位置と、管の向き */
  readonly throttle: Pt;
  private readonly along: Pt;
  private readonly plate: SVGPathElement;
  /** エアクリーナーの箱の、下の面の中央 */
  readonly boxBottom: Pt;
  /** エアクリーナーの吸い込み口 */
  readonly mouth: Pt;

  constructor(
    g: Element,
    line: Polyline,
    private readonly s: number,
    hatch: Hatch,
    clip: string,
  ) {
    const b = new Brush(g, hatch),
      w = INTAKE_D * s,
      /* スロットルボディの範囲と、その中の弁の位置 */
      body1 = line.len - 16 * s,
      body0 = body1 - 27 * s,
      valve = body1 - 13 * s;
    this.cells = b.cells;
    /* 弁の手前まで塗り、スロットルボディの中には壁の線を引かない（切り口の縁が壁になる） */
    b.tube(line, [0, body0], w, 0, [1, 0], 14);
    b.fill(line, [body0, valve], w, 0, [0, 0], 1);
    b.sleeve(line, [body0, body1], [w, w + 11 * s]);
    b.sleeve(line, [body0 - 4 * s, body0], [w, w + 19 * s]);
    b.sleeve(line, [0, 4.5 * s], [w, w + 16 * s]);
    /* 箱へつなぐ、ひだのあるゴムの管 */
    for (const side of [-1, 1]) {
      const ps = Array.from({ length: 13 }, (_, i) => {
        const fold = i % 4 === 2 ? 3 : i % 2 ? 1.5 : 0;
        return line.side(body1 + ((line.len - body1) * i) / 12, side * (w / 2 + (1.5 + fold) * s));
      });
      b.path('en-rubber', pathOf(ps, false));
    }
    this.throttle = line.at(valve);
    this.along = line.dir(valve);
    this.plate = b.path('en-plate', '');
    svgEl('circle', { class: 'en-shaft', cx: n(this.throttle[0]), cy: n(this.throttle[1]), r: n(2.4 * s) }, g);
    /* 箱は、管の続きの向きに置く */
    const o = line.at(line.len),
      dir = line.dir(line.len - 1),
      turn = Math.atan2(-dir[1], -dir[0]),
      box = svgEl('g', { transform: `translate(${n(o[0])} ${n(o[1])}) rotate(${n((turn * 180) / Math.PI)})` }, g),
      toFig = ([u, v]: Pt): Pt => [
        o[0] + u * s * Math.cos(turn) - v * s * Math.sin(turn),
        o[1] + u * s * Math.sin(turn) + v * s * Math.cos(turn),
      ];
    this.boxBottom = toFig([-BOX_L / 2, BOX_BOTTOM]);
    this.mouth = toFig([-BOX_L + 30.5, -BOX_TOP - 13]);
    this.drawBox(new Brush(box, hatch), clip);
  }

  /** エアクリーナー: 上の口から入り、斜めのろ材を抜けて管へ。座標は管の口が原点で、箱は u < 0 */
  private drawBox(b: Brush, clip: string): void {
    const { s } = this,
      mm = (ps: readonly Pt[]) => ps.map(([u, v]): Pt => [u * s, v * s]),
      r = INTAKE_D / 2,
      [L, h, d] = [BOX_L, BOX_TOP, BOX_BOTTOM],
      upper = mm([
        [0, -r],
        [0, -h + 8],
        [-8, -h],
        [-L + 39, -h],
        [-L + 39, -h - 13],
      ]),
      lower = mm([
        [-L + 22, -h - 13],
        [-L + 22, -h],
        [-L, -h + 17],
        [-L + 4, d - 9],
        [-L + 15, d],
        [-6, d],
        [0, d - 6],
        [0, r],
      ]);
    /* ろ材（ひだを折った紙）と、それを留める板。箱の形で切り抜いて、上下の壁まで届かせる */
    svgEl('path', { d: pathOf([...upper.slice(0, 4), ...lower.slice(1)]) }, svgEl('clipPath', { id: clip }, b.g));
    const filter = svgEl(
      'g',
      { transform: `translate(${n(-0.47 * L * s)} 0) rotate(14)` },
      svgEl('g', { 'clip-path': `url(#${clip})` }, b.g),
    );
    const y0 = -70 * s,
      y1 = 54 * s,
      folds = 36;
    svgEl('path', { class: 'en-part', d: `M${n(-13 * s)} ${n(y0)}H${n(2 * s)}V${n(y1)}H${n(-13 * s)}Z` }, filter);
    svgEl(
      'path',
      {
        class: 'en-line',
        d: pathOf(
          Array.from({ length: folds + 1 }, (_, i): Pt => [i % 2 ? -11 * s : 0, y0 + ((y1 - y0) * i) / folds]),
          false,
        ),
      },
      filter,
    );
    b.skin(upper, 2.6 * s);
    b.skin(lower, 2.6 * s);
    /* 箱の中のラッパの形の口 */
    for (const q of [-1, 1])
      b.wall(`M0 ${n(q * r * s)}H${n(-11 * s)}Q${n(-17 * s)} ${n(q * r * s)} ${n(-19 * s)} ${n(q * (r + 6) * s)}`);
    b.arrow(-11 * s, 0);
    /* 吸い込み口へ入る空気 */
    const x = n((-L + 30.5) * s),
      y = (-h - 13) * s;
    b.path('en-flow', `M${x} ${n(y - 17)}V${n(y - 2)}m-3.4 -5l3.4 5l3.4 -5`);
  }

  /** スロットルの弁。閉じて 5°、全開で管と平行 */
  setThrottle(open: number): void {
    const a = ((5 + open * 85) * Math.PI) / 180,
      [dx, dy] = this.along,
      [x, y] = this.throttle,
      w = (INTAKE_D * this.s) / 2 - 1,
      ux = (dx * Math.sin(a) - dy * Math.cos(a)) * w,
      uy = (dy * Math.sin(a) + dx * Math.cos(a)) * w;
    this.plate.setAttribute('d', `M${n(x - ux)} ${n(y - uy)}L${n(x + ux)} ${n(y + uy)}`);
  }
}

/** インジェクター（燃料を噴く弁）。先が at、angle [°] の向きへ伸びる */
export function drawInjector(g: Element, at: Pt, angle: number, s: number): void {
  const b = svgEl('g', { transform: `translate(${n(at[0])} ${n(at[1])}) rotate(${angle}) scale(${s})` }, g);
  svgEl('path', { class: 'en-part', d: 'M0 -2H5V-3.4H9V-4.6H21V-3H26V3H21V4.6H9V3.4H5V2H0Z' }, b);
  svgEl('path', { class: 'en-part', d: 'M12 -4.6L14 -10H21L19 -4.6Z' }, b);
}
