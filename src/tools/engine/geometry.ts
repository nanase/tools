/**
 * エンジンの図の寸法と動き（DOM には依存しない）。
 * 断面の座標は、単位 mm、クランク軸の中心が原点、y がシリンダーの軸に沿って上向き、x > 0 が排気側。
 * 内径・行程・連接棒・圧縮比・弁の径とリフトは諸元（spec.ts）から取る。公表されていない寸法（シリンダーの中心のずれ、
 * 弁の傾き、動弁系の位置）はこのファイルで仮定する
 */

import { type EngineSpec, liftAt } from '@lib/acoustics/engine/spec';

export type Pt = [number, number];
const RAD = Math.PI / 180;

/* ---------- 折れ線と曲線 ---------- */
/** 属性に書く数。小数第 2 位まで */
export const num = (v: number): string => String(Math.round(v * 100) / 100);

/** 点の列 → path の d */
export const pathOf = (ps: readonly Pt[], close = true): string =>
  ps.map(([x, y], i) => `${i ? 'L' : 'M'}${num(x)} ${num(y)}`).join('') + (close ? 'Z' : '');

/** 3 次ベジェ曲線を n 等分した点の列 */
export function bezier([a, b, c, d]: readonly [Pt, Pt, Pt, Pt], n = 24): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      u = 1 - t,
      at = (k: 0 | 1) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
    return [at(0), at(1)];
  });
}

/** 中心線 → 左右の縁。w は太さ（t は点の番号の割合） */
export function edges(center: readonly Pt[], w: (t: number) => number): [Pt[], Pt[]] {
  const left: Pt[] = [],
    right: Pt[] = [],
    last = center.length - 1;
  center.forEach((p, i) => {
    const a = center[Math.max(0, i - 1)],
      b = center[Math.min(last, i + 1)],
      h = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = -(b[1] - a[1]) / h,
      ny = (b[0] - a[0]) / h,
      r = w(i / last) / 2;
    left.push([p[0] + nx * r, p[1] + ny * r]);
    right.push([p[0] - nx * r, p[1] - ny * r]);
  });
  return [left, right];
}

/** 折れ線を、進む向きに対して一定の側へ d ずらした線（上へ向かう線は右へ、左へ向かう線は上へ。SVG の座標）。角は角のまま残す */
export function offset(ps: readonly Pt[], d: number): Pt[] {
  const normal = (i: number): Pt => {
    const [a, b] = [ps[i], ps[i + 1]],
      h = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / h, (b[0] - a[0]) / h];
  };
  return ps.map((p, i) => {
    const m = normal(Math.max(0, i - 1)),
      n = normal(Math.min(ps.length - 2, i)),
      k = d / (1 + m[0] * n[0] + m[1] * n[1]);
    return [p[0] + (m[0] + n[0]) * k, p[1] + (m[1] + n[1]) * k];
  });
}

/** 折れ線の角を半径 r くらいで丸める。隣の角と重ならないよう、角と角の間は半分までしか使わない */
export function roundCorners(ps: readonly Pt[], r: number): Pt[] {
  const out: Pt[] = [ps[0]],
    toward = (from: Pt, to: Pt, k: number): Pt => [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
  for (let i = 1; i < ps.length - 1; i++) {
    const [a, b, c] = [ps[i - 1], ps[i], ps[i + 1]],
      la = Math.hypot(a[0] - b[0], a[1] - b[1]),
      lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (la < 0.5 || lc < 0.5) continue;
    const k = Math.min(r, la * (i > 1 ? 0.49 : 0.95), lc * (i < ps.length - 2 ? 0.49 : 0.95)),
      p = toward(b, a, k / la),
      q = toward(b, c, k / lc);
    out.push(...bezier([p, toward(p, b, 0.55), toward(q, b, 0.55), q], 18));
  }
  out.push(ps[ps.length - 1]);
  return out;
}

/** 道のりで位置を指せる折れ線 */
export class Polyline {
  private readonly s: number[] = [0];
  readonly len: number;
  constructor(private readonly p: readonly Pt[]) {
    for (let i = 1; i < p.length; i++)
      this.s.push(this.s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    this.len = this.s[p.length - 1];
  }
  at(v: number): Pt {
    const d = Math.max(0, Math.min(this.len, v));
    let i = 1;
    while (i < this.s.length - 1 && this.s[i] < d) i++;
    const t = (d - this.s[i - 1]) / (this.s[i] - this.s[i - 1] || 1),
      a = this.p[i - 1],
      b = this.p[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  /** 進む向き（長さ 1） */
  dir(v: number): Pt {
    const a = this.at(v - 1),
      b = this.at(v + 1),
      h = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / h, (b[1] - a[1]) / h];
  }
  /** 中心線から横へ d ずらした点（SVG の座標で、進む向きの右が正） */
  side(v: number, d: number): Pt {
    const p = this.at(v),
      k = this.dir(v);
    return [p[0] - k[1] * d, p[1] + k[0] * d];
  }
  /** 道のり a〜b の、太さ w の左右の縁 */
  walls(a: number, b: number, w: number): [Pt[], Pt[]] {
    const mid = this.p.filter((_, i) => this.s[i] > a + 0.3 && this.s[i] < b - 0.3);
    return edges([this.at(a), ...mid, this.at(b)], () => w);
  }
  /** 道のり a〜b の、太さ w の管の形 */
  strip(a: number, b: number, w: number): string {
    const [l, r] = this.walls(a, b, w);
    return pathOf([...l, ...r.reverse()]);
  }
}

/** (u, r) の並びを直線でつないだ半径 */
export const radiusAt =
  (pr: readonly Pt[]) =>
  (u: number): number => {
    let i = 1;
    while (i < pr.length - 1 && pr[i][0] < u) i++;
    const a = pr[i - 1],
      b = pr[i],
      t = Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0] || 1)));
    return a[1] + (b[1] - a[1]) * t;
  };

/** 等しい間隔の値の列を、0〜1 の位置 q で読む（直線補間） */
export function sampleAt(row: readonly number[], q: number): number {
  const last = row.length - 1,
    z = Math.max(0, Math.min(last, q * last)),
    i = Math.min(last - 1, Math.floor(z));
  return row[i] + (row[i + 1] - row[i]) * (z - i);
}

/* ---------- 断面 ---------- */
/** クランク軸の中心から見た、シリンダーの軸のずれ [mm]（オフセットシリンダー） */
export const OFFSET = 5;
/** ピストンのピンから頂面までの高さと、上死点での頂面とシリンダーの上面のすき間 [mm] */
export const CROWN = 17;
const SQUISH = 0.6;
/** 弁の傾き（シリンダーの軸から） */
const VALVE_ANGLE = 28 * RAD;
/** 弁座から、ばね受けまで・軸の先まで [mm] */
export const SPRING_SEAT = 34;
export const STEM_TIP = 67;
/** カムの基礎円とローラーの半径、ロッカーアームの支点からローラーまで [mm] */
const CAM_BASE = 10;
export const ROLLER = 5.5;
const ROCKER_ARM = 15;

/** 弁 1 本と、それを押すロッカーアームとカム。side は吸気が −1、排気が 1 */
export class ValveTrain {
  /** 弁の傘の半径 [mm] */
  readonly r: number;
  /** 軸の向き（弁座から外へ）と、その横の向き */
  readonly u: Pt;
  private readonly q: Pt;
  /** ロッカーアームの支点と、弁が閉じているときのローラーの中心 */
  readonly pivot: Pt;
  readonly roller: Pt;
  private readonly origin: Pt;

  constructor(
    readonly side: -1 | 1,
    d: number,
    dome: { cy: number; R: number },
    readonly camY: number,
  ) {
    this.r = d / 2;
    this.u = [side * Math.sin(VALVE_ANGLE), Math.cos(VALVE_ANGLE)];
    this.q = [side * Math.cos(VALVE_ANGLE), -Math.sin(VALVE_ANGLE)];
    /* 傘の縁が燃焼室の球面に乗る位置 */
    const d0 = Math.sqrt(dome.R ** 2 - this.r ** 2);
    this.origin = [this.u[0] * d0, dome.cy + this.u[1] * d0];
    this.pivot = this.at(STEM_TIP - 3.5, -20);
    /* 支点から ROCKER_ARM、カムの中心から基礎円＋ローラーの距離にある点のうち、上のほう */
    const dx = this.pivot[0],
      dy = this.pivot[1] - camY,
      dd = Math.hypot(dx, dy),
      reach = CAM_BASE + ROLLER,
      a = Math.acos(Math.max(-1, Math.min(1, (dd * dd + reach * reach - ROCKER_ARM ** 2) / (2 * dd * reach)))),
      on = (t: number): Pt => [reach * Math.cos(t), camY + reach * Math.sin(t)],
      base = Math.atan2(dy, dx),
      [p, q] = [on(base + a), on(base - a)];
    this.roller = p[1] > q[1] ? p : q;
  }
  /** 弁座から軸に沿って s、外へ t の点 */
  at(s: number, t: number): Pt {
    return [this.origin[0] + this.u[0] * s + this.q[0] * t, this.origin[1] + this.u[1] * s + this.q[1] * t];
  }
  /** 弁を lift [mm] 押し下げるロッカーアームの角度 [rad]（軸の先が、弁の軸の向きに lift だけ動く） */
  rockerAngle(lift: number): number {
    const tip = this.at(STEM_TIP, 0),
      x = tip[0] - this.pivot[0],
      y = tip[1] - this.pivot[1];
    let t = 0;
    for (let i = 0; i < 12; i++) {
      const c = Math.cos(t),
        s = Math.sin(t),
        moved = (x * c - y * s - x) * this.u[0] + (x * s + y * c - y) * this.u[1],
        rate = (-x * s - y * c) * this.u[0] + (x * c - y * s) * this.u[1];
      t -= (moved + lift) / rate;
    }
    return t;
  }
  /** ロッカーアームの上の点 p が、角度 t だけ回った後の位置 */
  swing(p: Pt, t: number): Pt {
    const x = p[0] - this.pivot[0],
      y = p[1] - this.pivot[1],
      c = Math.cos(t),
      s = Math.sin(t);
    return [this.pivot[0] + x * c - y * s, this.pivot[1] + x * s + y * c];
  }
  /**
   * カムの輪郭（カム軸の中心が原点、サイクルの角度 0 の姿勢）。ローラーの中心の動きをカムに固定した座標へ変換し、
   * ローラーの半径だけ内側へ寄せる。これでローラーはどの角度でもカムに接する
   */
  camProfile(lift: (deg: number) => number, n = 240): Pt[] {
    const pitch = Array.from({ length: n }, (_, k): Pt => {
      const deg = (k * 720) / n,
        c = this.swing(this.roller, this.rockerAngle(lift(deg))),
        /* カム軸はクランク軸の半分の速さで右へ回る */
        w = (deg / 2) * RAD,
        y = c[1] - this.camY;
      return [c[0] * Math.cos(w) - y * Math.sin(w), c[0] * Math.sin(w) + y * Math.cos(w)];
    });
    return pitch.map((p, i) => {
      const a = pitch[(i + n - 1) % n],
        b = pitch[(i + 1) % n],
        h = Math.hypot(b[0] - a[0], b[1] - a[1]),
        nx = -(b[1] - a[1]) / h,
        ny = (b[0] - a[0]) / h,
        k = nx * p[0] + ny * p[1] > 0 ? -ROLLER : ROLLER;
      return [p[0] + nx * k, p[1] + ny * k];
    });
  }
}

/** エンジン 1 台の断面の寸法 [mm] */
export class EngineGeometry {
  readonly bore: number;
  /** クランクの腕の長さ・連接棒の長さ */
  readonly throwR: number;
  readonly rod: number;
  /** シリンダーの上面の高さ */
  readonly deck: number;
  /** 燃焼室: 高さ h の、球（半径 R、中心の高さ cy）の一部。a は縁の半径 */
  readonly dome: { a: number; h: number; R: number; cy: number };
  readonly intake: ValveTrain;
  readonly exhaust: ValveTrain;
  /** シリンダーの軸がずれている分、ピストンの上死点はクランクの腕が真上より進んだ所にある */
  private readonly tdc: number;

  constructor(private readonly spec: EngineSpec) {
    this.bore = spec.bore * 1e3;
    this.throwR = (spec.stroke * 1e3) / 2;
    this.rod = spec.rod * 1e3;
    const reach = this.throwR + this.rod;
    this.tdc = Math.asin(OFFSET / reach);
    this.deck = Math.sqrt(reach ** 2 - OFFSET ** 2) + CROWN + SQUISH;
    /* 燃焼室の高さ: 上死点の容積が、圧縮比から決まる値になるようニュートン法で解く */
    const area = (Math.PI * this.bore ** 2) / 4,
      a = this.bore / 2 - 0.5,
      want = (area * spec.stroke * 1e3) / (spec.cr - 1) - area * SQUISH;
    let h = 10;
    for (let i = 0; i < 40; i++)
      h -= ((Math.PI * h * (3 * a * a + h * h)) / 6 - want) / ((Math.PI * (a * a + h * h)) / 2);
    const R = (a * a + h * h) / (2 * h),
      cy = this.deck + h - R;
    this.dome = { a, h, R, cy };
    const dIn = spec.inValve.d * 1e3,
      dEx = spec.exValve.d * 1e3,
      /* カム軸の高さは、排気側の弁の軸の先から決める */
      tip = new ValveTrain(1, dEx, this.dome, 0).at(STEM_TIP - 3.5, -20),
      camY = tip[1] - 10;
    this.intake = new ValveTrain(-1, dIn, this.dome, camY);
    this.exhaust = new ValveTrain(1, dEx, this.dome, camY);
  }
  get camY(): number {
    return this.exhaust.camY;
  }
  /** 弁のリフト [mm]。deg はサイクルの角度 */
  lift(side: -1 | 1, deg: number): number {
    return liftAt(side < 0 ? this.spec.inValve : this.spec.exValve, deg) * 1e3;
  }
  /** クランクの角度 deg での、クランクピンの位置・ピストンのピンの高さ・クランクの回転と連接棒の傾き [rad] */
  crank(deg: number): { pin: Pt; wristY: number; turn: number; tilt: number } {
    const turn = deg * RAD + this.tdc,
      pin: Pt = [this.throwR * Math.sin(turn) - OFFSET, this.throwR * Math.cos(turn)],
      wristY = pin[1] + Math.sqrt(this.rod ** 2 - pin[0] ** 2);
    return { pin, wristY, turn, tilt: Math.atan2(pin[0], wristY - pin[1]) };
  }
  /** ポートの中心線（弁座からヘッドの側面の外まで） */
  port(side: -1 | 1): Pt[] {
    const v = side < 0 ? this.intake : this.exhaust,
      y = this.deck + (side < 0 ? 18 : 16);
    return bezier([v.at(1, 0), v.at(15, 0), [side * 34, y], [side * 62.6, y]], 30);
  }
}
