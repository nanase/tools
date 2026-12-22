/**
 * エンジンの断面（製図の描き方）。切り口には斜線を引き、動く部品は塗りだけ、奥に隠れたカムチェーンは破線にする。
 * 弁・ロッカーアーム・カムの輪郭は、弁のリフトの図と同じ色で吸気と排気を分ける。
 * 寸法と動きは geometry.ts。向きと大きさは Placement で決め、同じ断面を全体の図とヘッドの拡大の両方に使う。
 * 動く部品は moving.ts が描き、速く回るときは残像（afterimage.ts）にする
 */

import { svgEl } from '@lib/ui/dom';
import { Afterimage, type Shot } from './afterimage';
import { Ink } from './brush';
import type { CycleLog } from './cycle';
import {
  type EngineGeometry,
  edges,
  num as n,
  OFFSET,
  type Pt,
  pathOf,
  SPRING_SEAT,
  type ValveTrain,
} from './geometry';
import { domeOf, MovingParts } from './moving';
import { type Hatch, Paint } from './paint';

const DEG = 180 / Math.PI;

/** 断面の置き方: クランク軸の中心の位置 [px]、縮尺 [px/mm]、傾き [°]、左右を反転するか */
export interface Placement {
  cx: number;
  cy: number;
  s: number;
  rot?: number;
  mirror?: boolean;
}
/** 断面の座標 [mm] → 図の座標 [px] */
export function place({ cx, cy, s, rot = 0, mirror }: Placement, [x, y]: Pt): Pt {
  const X = (mirror ? -s : s) * x,
    Y = -s * y,
    c = Math.cos(rot / DEG),
    q = Math.sin(rot / DEG);
  return [cx + X * c - Y * q, cy + X * q + Y * c];
}
/** 管の口の位置と、外へ向かう向き（長さ 1） */
export interface Mouth {
  at: Pt;
  dir: Pt;
}
export interface SectionState {
  /** 重ねる姿の角度（サイクルの角度 [°]。0 が吸気の上死点、360 が燃焼の上死点） */
  shots: readonly Shot[];
  /** その角度での筒内の様子 */
  cycle: CycleLog;
  /** エンジンが回っているか */
  running: boolean;
  /** 吸気・排気のポートの圧力の、大気との差 [kPa] */
  portIn: number;
  portEx: number;
}

/** クランクケースの外と内の半径、シリンダーのライナーの厚さ、フィンの枚数 */
const CASE_R = 58,
  CASE_IN = 52,
  LINER = 3,
  FINS = 8;

export class EngineSection extends Ink {
  private readonly parts: Afterimage<MovingParts>;
  private readonly ports: { in: Paint; ex: Paint };

  constructor(
    parent: Element,
    readonly geo: EngineGeometry,
    readonly at: Placement,
    hatch: Hatch,
    /** 奥のカムチェーンを破線で描くか */
    chain: boolean,
    id: string,
  ) {
    const { cx, cy, s, rot = 0, mirror } = at;
    super(
      svgEl('g', { transform: `translate(${cx} ${cy}) rotate(${rot}) scale(${mirror ? -s : s} ${-s})` }, parent),
      hatch,
    );
    this.drawCase();
    this.drawCylinder();
    this.drawHead();
    if (chain) this.drawChain();
    this.ports = { in: this.drawPort(geo.intake), ex: this.drawPort(geo.exhaust) };
    /* 燃焼室と、動く部品 */
    const { a, R } = geo.dome,
      b = geo.bore / 2,
      y = geo.deck;
    const dome = domeOf(geo);
    this.path('en-open', `${dome}H${n(b)}V${n(y - 0.4)}H${n(-b)}V${n(y)}Z`);
    this.parts = new Afterimage(this.g, (g, k) => new MovingParts(g, hatch, geo, `${id}${k}`));
    /* 天井の線は、弁の口を除いて引く */
    const { intake, exhaust } = geo,
      ends: [Pt, Pt][] = [
        [[-a, y], intake.at(0, intake.r)],
        [intake.at(0, -intake.r), exhaust.at(0, -exhaust.r)],
        [exhaust.at(0, exhaust.r), [a, y]],
      ];
    for (const [p, q] of ends)
      this.path('en-line', `M${p.map(n).join(' ')}A${n(R)} ${n(R)} 0 0 0 ${q.map(n).join(' ')}`);
  }

  /** 断面の座標 [mm] → 図の座標 [px] */
  toFig(p: Pt): Pt {
    return place(this.at, p);
  }
  /** ポートの口の位置と、外へ向かう向き（図の座標） */
  portMouth(side: -1 | 1): Mouth {
    const p = this.geo.port(side),
      e = p[p.length - 1],
      a = this.toFig(e),
      b = this.toFig([e[0] + side, e[1]]);
    return { at: a, dir: [(b[0] - a[0]) / this.at.s, (b[1] - a[1]) / this.at.s] };
  }

  private drawCase(): void {
    /* 口の角を斜めに広げて、傾いた連接棒が当たらないようにする */
    const w = this.geo.bore / 2 + LINER + 0.4,
      m = w + 9,
      y = (r: number, x: number) => n(Math.sqrt(r * r - (x + OFFSET) ** 2)),
      i = CASE_IN,
      o = CASE_R;
    this.path('en-open', `M${n(-m)} ${y(i, -m)}A${i} ${i} 0 1 1 ${n(m)} ${y(i, m)}L${n(w)} 64V66H${n(-w)}V64Z`);
    this.cut(
      `M-50 67V60L-49 ${y(o, -49)}A${o} ${o} 0 1 1 42 ${y(o, 42)}L50 60V67H${n(w)}V64L${n(m)} ${y(i, m)}A${i} ${i} 0 1 0 ${n(-m)} ${y(i, -m)}L${n(-w)} 64V67Z`,
    );
  }
  private drawCylinder(): void {
    const b = this.geo.bore / 2,
      y = this.geo.deck,
      y0 = 80,
      step = (y - 9 - y0) / (FINS - 1),
      root = b + 8;
    for (const sd of [-1, 1]) {
      let d = `M${n(sd * (b + LINER))} 67.4H${sd * 47}V73H${n(sd * root)}`;
      for (let i = 0; i < FINS; i++) {
        const fy = y0 + i * step,
          tip = sd * (49 + i * 0.9);
        d += `V${n(fy - 1.5)}L${n(tip)} ${n(fy - 0.8)}V${n(fy + 0.8)}L${n(sd * root)} ${n(fy + 1.5)}`;
      }
      this.cut(`${d}V${n(y - 4.5)}H${sd * 44}V${n(y - 0.4)}H${n(sd * (b + LINER))}Z`);
      this.cut(`M${n(sd * b)} 62H${n(sd * (b + LINER))}V${n(y - 0.4)}H${n(sd * b)}Z`, true);
    }
  }
  private drawHead(): void {
    const y = this.geo.deck,
      top = y + 84,
      fin = (sd: number, i: number, up: boolean) => {
        const f = y + 40.5 + i * 7,
          ys = up ? [f, f + 0.6, f + 2, f + 2.8] : [f + 2.8, f + 2, f + 0.6, f];
        return `V${n(ys[0])}L${sd * 67} ${n(ys[1])}V${n(ys[2])}L${sd * 58} ${n(ys[3])}`;
      };
    this.cut(
      `M-44 ${n(y)}H44V${n(y + 4)}H62V${n(y + 28)}H58${fin(1, 0, true)}${fin(1, 1, true)}V${n(y + 57)}H-58${fin(-1, 1, false)}${fin(-1, 0, false)}V${n(y + 30)}H-62V${n(y + 5)}H-44Z`,
    );
    /* カバーと、カムとロッカーアームの入る部屋 */
    this.cut(
      `M-60 ${n(y + 57)}V${n(y + 62)}H-58V${n(top - 8)}Q-57 ${n(top + 9)} -38 ${n(top + 12)}H38Q57 ${n(top + 9)} 58 ${n(top - 8)}V${n(y + 62)}H60V${n(y + 57)}Z`,
    );
    const at = (v: ValveTrain, t: number) => v.at(SPRING_SEAT, t).map(n).join(' '),
      { intake: a, exhaust: b } = this.geo,
      ya = n(a.at(SPRING_SEAT, 14)[1] + 9),
      yb = n(b.at(SPRING_SEAT, 14)[1] + 9);
    this.path(
      'en-void',
      `M${at(a, 14)}L-55 ${ya}V${n(top - 9)}Q-54 ${n(top + 5)} -37 ${n(top + 8)}H37Q54 ${n(top + 5)} 55 ${n(top - 9)}V${yb}L${at(b, 14)}L${at(b, -12)}Q0 ${n(y + 33)} ${at(a, -12)}Z`,
    );
  }
  /** ポートと弁座。口は管へ続くので、縁だけに線を引く */
  private drawPort(v: ValveTrain): Paint {
    const w0 = v.r * 1.72,
      w1 = v.side < 0 ? 23 : 20,
      [l, r] = edges(this.geo.port(v.side), (t) => w0 + (w1 - w0) * t),
      /* 口の外の管と少し重ねて、継ぎ目に地が出ないようにする */
      lap = ([x, y]: Pt): Pt => [x + v.side * 0.8, y],
      gas = new Paint(this.path('', pathOf([...l, lap(l[l.length - 1]), lap(r[r.length - 1]), ...[...r].reverse()])));
    this.path('en-line', pathOf(l, false));
    this.path('en-line', pathOf(r, false));
    for (const t of [-1, 1])
      this.cut(
        pathOf([
          v.at(-0.6, t * v.r),
          v.at(-0.2, t * (v.r + 1.8)),
          v.at(5.5, t * (v.r + 1.8)),
          v.at(5.5, t * (v.r - 2.2)),
          v.at(2.6, t * (v.r - 1.6)),
        ]),
        true,
      );
    return gas;
  }
  /** 奥のカムチェーン: カム軸のスプロケットはクランク軸の 2 倍の歯数 */
  private drawChain(): void {
    const y = this.geo.camY,
      r1 = 13,
      r2 = 26,
      k = Math.asin((r2 - r1) / y);
    svgEl('circle', { class: 'en-hid', cx: 0, cy: n(y), r: r2 }, this.g);
    for (const s of [-1, 1])
      this.path(
        'en-hid',
        `M${n(-OFFSET + s * r1 * Math.cos(k))} ${n(-r1 * Math.sin(k))}L${n(s * r2 * Math.cos(k))} ${n(y - r2 * Math.sin(k))}`,
      );
  }

  update(st: SectionState, range: number): void {
    this.ports.in.pressure(st.portIn, range);
    this.ports.ex.pressure(st.portEx, range);
    this.parts.show(st.shots, (p, deg) => {
      const { cylinder, spark } = st.cycle.at(deg);
      p.pose(deg, { cylinder, spark: spark && st.running }, range);
    });
  }
}
