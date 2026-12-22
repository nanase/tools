/**
 * エンジンの断面の動く部品: 筒内のガス・クランク・ピストン・連接棒・カム・ロッカーアーム・弁。
 * 重なりの順を保つため、間に挟まる動かない部品（点火プラグ・弁の案内）もここで描く
 */

import { svgEl } from '@lib/ui/dom';
import { Ink } from './brush';
import {
  type EngineGeometry,
  edges,
  num as n,
  OFFSET,
  type Pt,
  pathOf,
  ROLLER,
  SPRING_SEAT,
  STEM_TIP,
  type ValveTrain,
} from './geometry';
import { type Hatch, Paint } from './paint';

const DEG = 180 / Math.PI;

/** 燃焼室の天井の弧（左の端から右の端まで） */
export function domeOf({ dome: { a, R }, deck }: EngineGeometry): string {
  return `M${n(-a)} ${n(deck)}A${n(R)} ${n(R)} 0 0 0 ${n(a)} ${n(deck)}`;
}
/** 点火プラグの先の位置 [mm] */
export const plugOf = ({ dome, deck }: EngineGeometry): Pt => [0, deck + dome.h - 7];

interface MovingValve {
  train: ValveTrain;
  valve: SVGGElement;
  rocker: SVGGElement;
  cam: SVGPathElement;
  /** ばねの奥の線と、手前の線（縁と芯） */
  springBack: SVGPathElement;
  springFront: SVGPathElement[];
}

export class MovingParts extends Ink {
  private readonly valves: MovingValve[];
  private readonly gas: Paint;
  private readonly dome: string;
  private readonly glowClip: SVGPathElement;
  private readonly glow: SVGGElement;
  private readonly web: SVGGElement;
  private readonly piston: SVGGElement;
  private readonly rod: SVGGElement;

  constructor(
    g: SVGGElement,
    hatch: Hatch,
    private readonly geo: EngineGeometry,
    id: string,
  ) {
    super(g, hatch);
    this.dome = domeOf(geo);
    this.gas = new Paint(this.path('', ''));
    /* 点火プラグは奥にあり、先だけが見える */
    const py = plugOf(geo)[1];
    svgEl('ellipse', { class: 'en-part', cx: 0, cy: n(py), rx: 4.6, ry: 4 }, g);
    svgEl('circle', { class: 'en-tip', cx: 0, cy: n(py), r: 1.3 }, g);
    this.path('en-earth', `M-3.4 ${n(py - 1)}V${n(py - 4.6)}H1.6`);
    this.glowClip = svgEl<SVGPathElement>('path', {}, svgEl('clipPath', { id }, g));
    this.glow = svgEl<SVGGElement>('g', { visibility: 'hidden', 'clip-path': `url(#${id})` }, g);
    for (const [r, opacity] of [
      [17, 0.16],
      [10, 0.32],
      [4.5, 0.9],
    ])
      svgEl('circle', { class: 'en-spark', cx: 0, cy: n(py - 2.5), r, opacity }, this.glow);
    this.web = this.drawWeb();
    this.piston = this.drawPiston();
    this.rod = this.drawRod();
    /* カムを先に描き、奥にあるもう 1 つのカムのローラーを隠さないようにする */
    const trains = [geo.intake, geo.exhaust],
      cams = trains.map((v) =>
        this.path(`en-cam ${v.side < 0 ? 'en-in' : 'en-ex'}`, pathOf(v.camProfile((deg) => geo.lift(v.side, deg)))),
      );
    this.valves = trains.map((v, i) => this.drawValve(v, cams[i]));
    svgEl('circle', { class: 'en-shaft', cx: 0, cy: n(geo.camY), r: 5.5 }, g);
  }

  /** 奥のクランクの円盤（釣り合いおもりと穴つき） */
  private drawWeb(): SVGGElement {
    const g = svgEl<SVGGElement>('g', {}, this.g),
      /* 下死点でもピストンの裾に当たらない大きさ */
      r = Math.min(45, this.geo.rod - this.geo.throwR - 23.5),
      x = n(r * 0.98),
      y = n(-r * 0.18),
      xi = n(r * 0.42),
      ri = n(r * 0.46);
    svgEl('circle', { class: 'en-web', cx: 0, cy: 0, r: n(r) }, g);
    this.path('en-weight', `M-${x} ${y}A${n(r)} ${n(r)} 0 0 1 ${x} ${y}L${xi} ${y}A${ri} ${ri} 0 0 0 -${xi} ${y}Z`, g);
    for (const sd of [-1, 1]) svgEl('circle', { class: 'en-hole', cx: sd * 25, cy: 14, r: 7 }, g);
    svgEl('circle', { class: 'en-shaft', cx: 0, cy: 0, r: 11 }, g);
    return g;
  }
  private drawPiston(): SVGGElement {
    const g = svgEl<SVGGElement>('g', {}, this.g),
      b = this.geo.bore / 2,
      w = b - 0.25,
      x = (d: number) => n(w - d);
    this.path('en-part', `M-${x(3)} 10H${x(3)}V-6Q${x(8)} -9 11 -10H-11Q-${x(8)} -9 -${x(3)} -6Z`, g);
    this.cut(
      `M-${x(0)} 17H${x(0)}V-21H${x(2.4)}L${x(3.6)} 2Q${x(6)} 11 ${x(13)} 11.5H-${x(13)}Q-${x(6)} 11 -${x(3.6)} 2L-${x(2.4)} -21H-${x(0)}Z`,
      true,
      g,
      'en-cut en-solid',
    );
    for (const [y, height] of [
      [13.4, 1.2],
      [10, 1.2],
      [6, 2.2],
    ])
      for (const sd of [-1, 1])
        svgEl('rect', { class: 'en-ring', x: n(sd < 0 ? -b : b - 3.2), y, width: 3.2, height }, g);
    return g;
  }
  /** 連接棒（I 断面）。小端が原点、大端が下 */
  private drawRod(): SVGGElement {
    const g = svgEl<SVGGElement>('g', {}, this.g),
      y = (d: number) => n(-this.geo.rod + d),
      dot = (cls: string, cy: string, r: number) => svgEl('circle', { class: cls, cx: 0, cy, r }, g);
    this.path(
      'en-move',
      `M-6 -7L-7.2 ${y(20)}Q-8.5 ${y(15)} -14.5 ${y(11)}A18 18 0 1 1 14.5 ${y(11)}Q8.5 ${y(15)} 7.2 ${y(20)}L6 -7A9.6 9.6 0 1 1 -6 -7Z`,
      g,
    );
    this.path('en-slot', `M-2.6 -14L-3.8 ${y(23)}Q0 ${y(19.5)} 3.8 ${y(23)}L2.6 -14Q0 -11.5 -2.6 -14Z`, g);
    dot('en-shaft', '0', 6.5);
    dot('en-hole', '0', 3.8);
    dot('en-hole', y(0), 14.6);
    for (let i = 0; i < 16; i++) {
      const a = (i * 22.5) / DEG;
      svgEl('circle', { class: 'en-lit', cx: n(12.8 * Math.cos(a)), cy: y(12.8 * Math.sin(a)), r: 1.7 }, g);
    }
    dot('en-shaft', y(0), 11);
    return g;
  }
  private drawValve(v: ValveTrain, cam: SVGPathElement): MovingValve {
    const g = this.g,
      r = v.r,
      cls = v.side < 0 ? 'en-in' : 'en-ex',
      /* 軸の両側に同じ形を並べた輪郭 */
      both = (half: readonly Pt[]) =>
        pathOf([...half.map(([s, t]) => v.at(s, t)), ...[...half].reverse().map(([s, t]) => v.at(s, -t))]);
    for (const t of [-1, 1])
      this.cut(
        pathOf([v.at(19, t * 2.4), v.at(20, t * 5), v.at(SPRING_SEAT + 5, t * 5), v.at(SPRING_SEAT + 6, t * 2.4)]),
        true,
      );
    this.path(
      'en-part',
      both([
        [SPRING_SEAT, 11],
        [SPRING_SEAT + 1.6, 11],
      ]),
    );
    const springBack = this.path('en-coil-b', ''),
      springFront = [this.path('en-coil-e', ''), this.path('en-coil', '')],
      valve = svgEl<SVGGElement>('g', {}, g);
    this.path(
      `en-move ${cls}`,
      both([
        [0, r],
        [1.4, r],
        /* 傘から軸へ細くなる首 */
        ...Array.from({ length: 12 }, (_, i): Pt => [2.6 + i * 1.3, 2.3 + (r - 4) * Math.exp(-0.42 * i)]),
        [STEM_TIP, 2.3],
      ]),
      valve,
    );
    this.path(
      'en-part',
      both([
        [STEM_TIP - 7, 5],
        [STEM_TIP - 5, 10],
        [STEM_TIP - 3, 10],
        [STEM_TIP - 2.6, 5],
      ]),
      valve,
    );
    /* 支点で回るロッカーアーム（調整ねじとローラーつき） */
    const rocker = svgEl<SVGGElement>('g', {}, g),
      [px, py] = v.pivot.map(n),
      [rx, ry] = v.roller.map(n),
      [l, q] = edges([v.roller, v.pivot, v.at(STEM_TIP + 5, 0)], (t) => (t === 0.5 ? 12 : 8));
    this.path(`en-move ${cls}`, pathOf([...l, ...q.reverse()]), rocker);
    this.path(
      'en-part',
      both([
        [STEM_TIP, 1],
        [STEM_TIP + 0.6, 2.2],
        [STEM_TIP + 1.8, 2.8],
        [STEM_TIP + 12, 2.8],
      ]),
      rocker,
    );
    this.path(
      'en-part',
      both([
        [STEM_TIP + 8, 4.6],
        [STEM_TIP + 11, 4.6],
      ]),
      rocker,
    );
    svgEl('circle', { class: `en-move ${cls}`, cx: px, cy: py, r: 6.8 }, rocker);
    svgEl('circle', { class: 'en-lit', cx: rx, cy: ry, r: ROLLER }, rocker);
    svgEl('circle', { class: 'en-hole', cx: rx, cy: ry, r: 1.9 }, rocker);
    svgEl('circle', { class: 'en-shaft', cx: px, cy: py, r: 4.6 }, g);
    return { train: v, valve, rocker, cam, springBack, springFront };
  }

  /** サイクルの角度 deg [°] の姿にする */
  pose(deg: number, gas: { cylinder: number; spark: boolean }, range: number): void {
    const { geo } = this,
      c = geo.crank(deg),
      b = n(geo.bore / 2);
    this.web.setAttribute('transform', `translate(${-OFFSET} 0) rotate(${n(-c.turn * DEG)})`);
    this.piston.setAttribute('transform', `translate(0 ${n(c.wristY)})`);
    this.rod.setAttribute('transform', `translate(0 ${n(c.wristY)}) rotate(${n(c.tilt * DEG)})`);
    const d = `${this.dome}H${b}V${n(c.wristY + 17)}H-${b}V${n(geo.deck)}Z`;
    this.gas.el.setAttribute('d', d);
    this.gas.cylinder(gas.cylinder, range);
    if (gas.spark) this.glowClip.setAttribute('d', d);
    this.glow.setAttribute('visibility', gas.spark ? 'visible' : 'hidden');
    for (const m of this.valves) {
      const v = m.train,
        lift = this.geo.lift(v.side, deg);
      m.valve.setAttribute('transform', `translate(${n(-v.u[0] * lift)} ${n(-v.u[1] * lift)})`);
      m.rocker.setAttribute('transform', `rotate(${n(v.rockerAngle(lift) * DEG)} ${v.pivot.map(n).join(' ')})`);
      m.cam.setAttribute('transform', `translate(0 ${n(geo.camY)}) rotate(${n(-deg / 2)})`);
      /* ばね: 動かないばね受けと、弁と一緒に動くリテーナーの間で縮む */
      const s0 = SPRING_SEAT + 3,
        s1 = STEM_TIP - 6.4 - lift,
        turns = 5,
        p = (k: number) => v.at(s0 + ((s1 - s0) * k) / turns, k % 1 ? 8.4 : -8.4);
      let back = '',
        front = '';
      for (let k = 0; k < turns; k++) {
        front += pathOf([p(k), p(k + 0.5)], false);
        back += pathOf([p(k + 0.5), p(k + 1)], false);
      }
      m.springBack.setAttribute('d', back);
      for (const e of m.springFront) e.setAttribute('d', front);
    }
  }
}
