/**
 * ラウンドアバウトの寸法と、車と歩行者の道すじ。長さは m、座標は中心が原点で x が東・y が南（画面と同じ下向き）。
 * 左側通行なので環道は時計回りで、画面では角度が増える向きになる。腕（道）の番号は 0 東・1 南・2 西・3 北。
 * 外径 27 m の寸法は国土交通省の通知（平成 26 年 8 月 8 日）の四方向の例により、ほかの外径は環道とエプロンの幅を保って作る
 */
import { clamp } from '@lib/num/clamp';
import { mod } from '@lib/num/mod';

/** 位置と向き（単位ベクトル） */
export interface Pose {
  x: number;
  y: number;
  hx: number;
  hy: number;
}

/** 車の道すじ。腕 from の入口から入り、腕 to の出口へ出る。s は前輪が道すじを進んだ長さ、lap は環道の上を走る長さ */
export interface Route {
  from: number;
  to: number;
  s: number;
  lap: number;
}

/** 横断歩道を渡る人。腕 arm の横断歩道を、分離島をはさんで y（腕の座標）の向きに渡る */
export interface Crossing {
  arm: number;
  /** 進む向き。1 なら入口側から出口側へ */
  dir: number;
  /** 横断歩道の中での、中心からの距離 */
  x: number;
}

export const ARMS = 4;
export const TAU = 2 * Math.PI;
/** 計算する道の長さ（中心から） */
export const REACH = 130;
/** 外径の下限・上限・通知の例の値 */
export const SIZE_MIN = 25;
export const SIZE_MAX = 50;
export const SIZE = 27;

/** 車線の中心の、道の中央線からの距離。分離島のある所と、遠い所 */
export const LANE = 3;
const LANE_FAR = 1.6;
/** 分離島の縁・車道の外側の縁 */
export const ISLAND_HALF = 1.5;
export const KERB = 5;
/** 横断歩道と停止線の間 */
export const STOP_GAP = 1.5;
/** 横断歩道の幅 */
const CROSSWALK = 3;
/** 横断歩道の奥から、ゆずれの線まで。乗用車 1 台が収まる */
const ROOM = 6;
/** 分離島が細くなって消えるまでの長さ */
const TAPER = 19;
/** 外径 27 m の走行線の半径。ほかの外径の速さの基準にする */
const R27 = 10.5;

/** 歩行者が現れる所と、歩道を離れて渡り始める所（腕の座標の y） */
export const WALK_START = 46;
const WALK_TURN = 6.7;

/** 腕 arm の座標（外向き x・入口側が正の y）を平面へ移す。入口は中心から見て、角度が増える側にある */
export function armPoint(arm: number, x: number, y: number): { x: number; y: number } {
  const g = (arm * Math.PI) / 2,
    c = Math.cos(g),
    s = Math.sin(g);
  return { x: c * x - s * y, y: s * x + c * y };
}

export class Road {
  /** 環道の外側の半径・白線の内側・エプロンの外側・エプロンの内側・中央の島 */
  readonly outer: number;
  readonly laneOut: number;
  readonly laneIn: number;
  readonly apron: number;
  readonly island: number;
  /** 環道の走行線の半径と 1 周 */
  readonly ring: number;
  readonly circ: number;
  /** 入口と出口の円弧の半径と、円弧が始まる位置（腕の x） */
  readonly bend: number;
  readonly bendX: number;
  /** 入口の道の長さ。s がこの値になると環道に入る */
  readonly entry: number;
  /** ゆずれの線の位置（s） */
  readonly giveWay: number;
  /** 横断歩道の手前と奥（腕の x） */
  readonly cross0: number;
  readonly cross1: number;
  /** 横断歩道の位置。入口側は s、出口側は環道を離れてからの長さ */
  readonly inCross: readonly [number, number];
  readonly outCross: readonly [number, number];
  /** 分離島の先端と、車線の間隔が狭まり終わる位置（腕の x） */
  readonly tip: number;
  readonly narrow: number;
  /** 走る速さの上限 [m/s]。環道・出口 */
  readonly vRing: number;
  readonly vExit: number;
  /** 腕の向きと、入口の円弧が環道に接する点の角 */
  private readonly alpha: number;
  private readonly arc: number;

  constructor(readonly size: number = SIZE) {
    this.outer = size / 2;
    this.laneOut = this.outer - 0.5;
    this.laneIn = this.laneOut - 5;
    this.apron = this.laneIn - 1.5;
    this.island = this.apron - 0.5;
    this.ring = this.laneIn + 2.5;
    this.circ = TAU * this.ring;
    this.bend = size < SIZE ? 12 - (SIZE - size) * 0.7 : Math.min(18, 12 + (size - SIZE) * 0.26);
    this.alpha = Math.asin((LANE + this.bend) / (this.ring + this.bend));
    this.bendX = Math.sqrt((this.ring + this.bend) ** 2 - (LANE + this.bend) ** 2);
    this.arc = this.bend * (Math.PI / 2 - this.alpha);
    this.entry = REACH - this.bendX + this.arc;

    /* 分離島の先は横断歩道の位置が決まってから置くので、線の位置は車線の間隔が一定として求める */
    this.tip = Number.POSITIVE_INFINITY;
    this.narrow = Number.POSITIVE_INFINITY;
    this.giveWay = this.findGiveWay();
    this.cross0 = Math.max(this.bendX + 1, REACH - (this.giveWay - ROOM));
    this.cross1 = this.cross0 + CROSSWALK;
    this.tip = this.cross1 + 3.8;
    this.narrow = this.tip + TAPER;
    this.inCross = [REACH - this.cross1, REACH - this.cross0];
    this.outCross = [this.entry - this.inCross[1], this.entry - this.inCross[0]];

    /* 環道を回るときの横向きの加速度が、外径 27 m と同じになる速さ */
    this.vRing = 5.6 * Math.sqrt(this.ring / R27);
    this.vExit = 6.2 + (this.vRing - 5.6) * 0.8;
  }

  /** 環道の走行線が、外径 27 m よりどれだけ外にあるか */
  get wider(): number {
    return this.ring - R27;
  }

  /** 入る車に譲る環道の車が止まる位置。合流する点からの距離。大きいほど斜めに合流するので手前にする */
  get yieldBack(): number {
    return 5 + Math.max(0, this.wider) * 0.4;
  }

  /** 環道に入る速さまで落とし終える位置（s） */
  get entrySlow(): number {
    return REACH - this.bendX - 2;
  }

  /** 方向指示器を消す位置。環道を離れてからの長さ */
  get signalOff(): number {
    return this.arc + 2;
  }

  /**
   * 入る車と環道の車の車体が触れうる最初の所の、合流する点からの長さ。
   * 入口の円弧と環道は外側へ開いていくので、中心どうしが車 1 台分離れるまで合流する点からさかのぼる
   */
  get meet(): number {
    return this.apart(2.2);
  }

  /** 環道のバスが通っても触れない所の、合流する点からの長さ。前輪より前が外側へ張り出すので、meet より手前になる */
  get clearOfBus(): number {
    return this.apart(3);
  }

  /** 入口の円弧と環道が side だけ離れる所の、合流する点からの長さ */
  private apart(side: number): number {
    return Math.sqrt((2 * side) / (1 / this.bend + 1 / this.ring));
  }

  private findGiveWay(): number {
    const r = this.outer + 1.1;
    for (let s = REACH - this.bendX - 8; s < this.entry; s += 0.02) {
      const p = this.inbound(0, s);
      if (Math.hypot(p.x, p.y) <= r) return s;
    }
    return this.entry;
  }

  /** 車線の中心の、中央線からの距離。分離島の先で狭まる */
  lane(x: number): number {
    if (x <= this.tip) return LANE;
    if (x >= this.narrow) return LANE_FAR;
    const t = (x - this.tip) / (this.narrow - this.tip);
    return LANE + (LANE_FAR - LANE) * t * t * (3 - 2 * t);
  }

  /** 腕 arm の入口の道。s は 0（外の端）から entry（環道に接する点）まで */
  private inbound(arm: number, s: number): Pose {
    const straight = REACH - this.bendX;
    let x: number, y: number, hx: number, hy: number;
    if (s <= straight) {
      const e = 0.05;
      x = REACH - s;
      y = this.lane(x);
      const dy = (this.lane(x - e) - this.lane(x + e)) / (2 * e),
        n = Math.hypot(1, dy);
      hx = -1 / n;
      hy = dy / n;
    } else {
      const t = Math.min(s - straight, this.arc) / this.bend;
      x = this.bendX - this.bend * Math.sin(t);
      y = LANE + this.bend - this.bend * Math.cos(t);
      hx = -Math.cos(t);
      hy = Math.sin(t);
    }
    const p = armPoint(arm, x, y),
      h = armPoint(arm, hx, hy);
    return { x: p.x, y: p.y, hx: h.x, hy: h.y };
  }

  /** 腕 arm の出口の道。e は環道を離れてからの長さ。入口を腕の軸で折り返した形 */
  private outbound(arm: number, e: number): Pose {
    const q = this.inbound(0, this.entry - e),
      p = armPoint(arm, q.x, -q.y),
      h = armPoint(arm, -q.hx, q.hy);
    return { x: p.x, y: p.y, hx: h.x, hy: h.y };
  }

  /** 腕 arm の入口が環道に入る角 */
  mergeAngle(arm: number): number {
    return (arm * Math.PI) / 2 + this.alpha;
  }

  /** 腕 arm の出口が環道を離れる角 */
  leaveAngle(arm: number): number {
    return (arm * Math.PI) / 2 - this.alpha;
  }

  /** 角 from から角 to まで、環道を進む長さ */
  along(from: number, to: number): number {
    return mod(to - from, TAU) * this.ring;
  }

  lap(from: number, to: number): number {
    return this.along(this.mergeAngle(from), this.leaveAngle(to));
  }

  /** 車がいる環道の角。環道の外にいるときは、環道に入る所か離れる所からの長さをそのまま延ばした角 */
  angleOf(r: Route): number {
    return this.mergeAngle(r.from) + (r.s - this.entry) / this.ring;
  }

  /** 道すじの長さ s の点。出口の道の端より先は、向きを変えずに延ばす */
  at(r: Route, s: number): Pose {
    if (s <= this.entry) return this.inbound(r.from, Math.max(0, s));
    if (s <= this.entry + r.lap) {
      const g = this.mergeAngle(r.from) + (s - this.entry) / this.ring,
        c = Math.cos(g),
        n = Math.sin(g);
      return { x: this.ring * c, y: this.ring * n, hx: -n, hy: c };
    }
    const e = s - this.entry - r.lap,
      p = this.outbound(r.to, Math.min(e, this.entry)),
      over = Math.max(0, e - this.entry);
    return { ...p, x: p.x + p.hx * over, y: p.y + p.hy * over };
  }

  /** 歩行者の位置と向き [rad]。歩道に沿って来て、縁石の手前で曲がって渡る */
  walk(c: Crossing, y: number): { x: number; y: number; turn: number } {
    const g = (c.arm * Math.PI) / 2,
      far = Math.abs(y) - WALK_TURN;
    if (far <= 0) return { ...armPoint(c.arm, c.x, y), turn: g + (c.dir > 0 ? -Math.PI / 2 : Math.PI / 2) };
    const side = Math.sign(y),
      x = c.x + far;
    return {
      ...armPoint(c.arm, x, side * (WALK_TURN + (this.lane(x) - LANE))),
      turn: g + (side === c.dir ? Math.PI : 0),
    };
  }

  /** 車道の外側の縁の、中央線からの距離 */
  kerb(x: number): number {
    return this.lane(x) + (KERB - LANE);
  }

  /** 分離島の半分の幅 */
  splitter(x: number): number {
    const r = this.bend + 1.75,
      u = x - this.bendX,
      round = this.tip - 1;
    let y = x < this.bendX ? LANE + this.bend - Math.sqrt(Math.max(0, r * r - u * u)) : this.lane(x) - 1.75;
    if (x > round) y = Math.min(y, 1.25 * Math.sqrt(Math.max(0, 1 - ((x - round) / 2.4) ** 2)));
    return clamp(y, 0, 1.75);
  }

  /** 分離島の区間（腕の x）。横断歩道の所で 2 つに分かれる */
  get splitters(): readonly (readonly [number, number])[] {
    return [
      [this.outer + 1.1, this.cross0],
      [this.cross1, this.tip + 1.4],
    ];
  }
}
