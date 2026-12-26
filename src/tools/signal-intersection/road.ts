/**
 * 信号つき交差点の寸法と、車と歩行者の道すじ。長さは m、座標は中心が原点で x が東・y が南（画面と同じ下向き）。
 * 腕（道）の番号は 0 東・1 南・2 西・3 北。腕の座標は x が外向き・y が正の側が入口で、入る車は −x の向きに走る。
 * 左側通行なので、腕 k の入口から左折した車は腕 k + 1 の出口へ、右折した車は腕 k + 3 の出口へ出る
 */
import { clamp } from '@lib/num/clamp';

export const ARMS = 4;
export const TAU = 2 * Math.PI;
/** 計算する道の長さ（中心から） */
export const REACH = 130;
/** 車線の幅・車道の端の余り・横断歩道の幅・角の縁石の半径 */
export const LANE = 3.2;
const EDGE = 0.6;
export const CROSSWALK = 4;
export const CORNER = 8;
/** 横断歩道と停止線の間 */
export const STOP_GAP = 2;
/** 右左折の専用レーンの長さと、そこへ移る区間の長さ */
export const BAY = 38;
export const TAPER = 16;
/** 歩道の幅 */
export const SIDEWALK = 4;
/** 道すじの点の間隔 */
const STEP = 0.25;
/** 車体の中心どうしがこれより近い所を、交わる所とみなす */
const TOUCH = 2.45;
/** どちらかが曲がるバスどうしの、同じ距離。向かい合う右折のバスは、車体の後ろがふくらむので 1 台ずつ通す */
const TOUCH_BUS = 3.6;
const TOUCH_BUS_FACING = 5;

export type Move = 'L' | 'S' | 'R';
export type Cross = 'none' | 'zebra' | 'scramble';

/** 向かい合う 2 本の腕の車線。through は直進できる車線の数 */
export interface Axis {
  through: number;
  left: boolean;
  right: boolean;
}
export interface Layout {
  axes: readonly [Axis, Axis];
  cross: Cross;
}

export interface Pose {
  x: number;
  y: number;
  hx: number;
  hy: number;
}

/** 腕の断面。y は道の中心からの距離 */
interface Section extends Axis {
  /** 直進の車線の内側の縁 */
  mid: number;
  /** 入口側・出口側の縁石 */
  in: number;
  out: number;
  /** 専用レーンの外での、入口側の縁石 */
  far: number;
}

/** 車の道すじ */
export interface Path {
  id: number;
  arm: number;
  move: Move;
  /** 入口の車線。0 が中央寄りの直進の車線で、右折専用は −1、左折専用は through */
  lane: number;
  /** 専用レーンへ移る前に走る車線をまとめた番号 */
  group: number;
  to: number;
  exit: number;
  /** 停止線・曲がり始め・曲がり終わり・出口の横断歩道・終わりの位置 */
  stop: number;
  arc0: number;
  arc1: number;
  out: readonly [number, number];
  /** 出口の車線の、出口の腕の座標での y */
  outY: number;
  end: number;
  /** 曲がる所の半径。直進は 0 */
  radius: number;
  pts: Float64Array;
}

/** 道すじ a が b と交わる区間 */
export interface Zone {
  a0: number;
  a1: number;
  /** 同じ出口の車線に入る組で、a が出口の車線に乗り終える位置 */
  joined: number | null;
}

/** 歩行者の道すじ。k0 で縁石を離れ、k1 で向こうの縁石に着く。arm は渡る腕で、斜めに渡るときは −1 */
export interface WalkRoute {
  arm: number;
  pts: readonly { x: number; y: number }[];
  at: readonly number[];
  k0: number;
  k1: number;
  /** 腕の座標での、渡り始めの y と向き */
  y0: number;
  dir: number;
}

export function armPoint(arm: number, x: number, y: number): { x: number; y: number } {
  const g = (arm * Math.PI) / 2,
    c = Math.round(Math.cos(g)),
    s = Math.round(Math.sin(g));
  return { x: c * x - s * y, y: s * x + c * y };
}
/** 平面の点を腕の座標へ移す */
export function toArm(arm: number, x: number, y: number): { x: number; y: number } {
  return armPoint((4 - arm) % 4, x, y);
}

const smooth = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export class Road {
  readonly sections: readonly [Section, Section];
  /** 腕の軸ごとの、横断歩道の手前と奥・停止線（腕の x） */
  readonly c0: readonly [number, number];
  readonly c1: readonly [number, number];
  readonly stopX: readonly [number, number];
  readonly paths: readonly Path[];
  /** 道すじの組ごとの交わる区間。交わらなければ undefined */
  private readonly zones = new Map<number, Zone>();
  private readonly busZones = new Map<number, Zone>();
  private readonly apart = new Map<number, number>();

  constructor(readonly layout: Layout) {
    const section = (a: Axis): Section => {
      const mid = a.right ? LANE / 2 : 0,
        out = mid + LANE * a.through + EDGE;
      return { ...a, mid, out, far: out, in: out + (a.left ? LANE : 0) };
    };
    this.sections = [section(layout.axes[0]), section(layout.axes[1])];
    const walk = layout.cross !== 'none',
      box = [this.sections[1].in, this.sections[0].in];
    /* 右折専用レーンのない道では、中央で待つ右折車の後ろが掛からないように、横断歩道を外へ離す */
    const clear = layout.axes.map((a) => (a.right ? 5 : 6.3));
    this.c0 = [box[0] + clear[0], box[1] + clear[1]];
    this.c1 = [this.c0[0] + CROSSWALK, this.c0[1] + CROSSWALK];
    this.stopX = walk
      ? [this.c1[0] + STOP_GAP, this.c1[1] + STOP_GAP]
      : [this.leftStart(1) + 2.6, this.leftStart(0) + 2.6];
    const paths: Path[] = [];
    for (let arm = 0; arm < ARMS; arm++) paths.push(...this.pathsOf(arm, paths.length));
    this.paths = paths;
    this.relate();
  }

  sec(arm: number): Section {
    return this.sections[arm % 2];
  }
  other(arm: number): Section {
    return this.sections[(arm + 1) % 2];
  }

  /** 左折の円弧の半径。縁石の角と同じ中心にする */
  private get leftR(): number {
    return CORNER + EDGE + LANE / 2;
  }
  /** 出口の軸 axis へ左折する車が曲がり始める所（腕の x） */
  private leftStart(axis: number): number {
    return this.sections[axis].out + CORNER;
  }

  /** 右折の円弧の半径。向かいの右折車とすれ違えるだけ大きくする */
  private rightR(y: number, e: number, box: number): number {
    const top = box + y + 7;
    for (let r = 8; r < top; r += 0.25) if (Math.hypot(r - e, r - y) - r >= 1.95) return r;
    return top;
  }

  /** 入口の車線の中心の y。s ではなく腕の x で引く */
  laneY(arm: number, lane: number, x: number): number {
    const { mid, through } = this.sec(arm),
      at = (l: number): number => (l < 0 ? 0 : mid + LANE * (l + 0.5));
    if (lane >= 0 && lane < through) return at(lane);
    const parent = lane < 0 ? 0 : through - 1,
      t = smooth((x - this.stopX[arm % 2] - BAY) / TAPER);
    return at(lane) + (at(parent) - at(lane)) * t;
  }

  /** 入口側の縁石の y。左折専用レーンの所で広がる */
  kerbIn(arm: number, x: number): number {
    const { in: near, far } = this.sec(arm);
    return near + (far - near) * smooth((x - this.stopX[arm % 2] - BAY) / TAPER);
  }

  private pathsOf(arm: number, first: number): Path[] {
    const here = this.sec(arm),
      { through } = here,
      list: { move: Move; lane: number }[] = [
        { move: 'L', lane: here.left ? through : through - 1 },
        ...Array.from({ length: through }, (_, lane) => ({ move: 'S' as const, lane })),
        { move: 'R', lane: here.right ? -1 : 0 },
      ];
    return list.map(({ move, lane }, i) => this.path(first + i, arm, move, lane));
  }

  private path(id: number, arm: number, move: Move, lane: number): Path {
    const there = this.other(arm),
      parent = clamp(lane, 0, this.sec(arm).through - 1),
      y = this.laneY(arm, lane, 0),
      stop = REACH - this.stopX[arm % 2],
      pts: number[] = [],
      add = (x: number, v: number): void => {
        const p = armPoint(arm, x, v);
        pts.push(p.x, p.y);
      },
      line = (x0: number, y0: number, x1: number, y1: number): void => {
        const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / STEP));
        for (let i = 1; i <= n; i++) add(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
      };
    let to: number,
      exit: number,
      radius = 0,
      start: number;
    if (move === 'S') {
      to = (arm + 2) % 4;
      exit = lane;
      start = 0;
    } else if (move === 'L') {
      to = (arm + 1) % 4;
      exit = there.through - 1;
      radius = this.leftR;
      start = there.mid + LANE * (exit + 0.5) + radius;
    } else {
      to = (arm + 3) % 4;
      exit = 0;
      const e = there.mid + LANE / 2;
      radius = this.rightR(y, e, this.sec(arm).in);
      start = radius - e;
    }
    add(REACH, this.laneY(arm, lane, REACH));
    for (let x = REACH - STEP; x >= start; x -= STEP) add(x, this.laneY(arm, lane, x));
    const arc0 = (pts.length / 2 - 1) * STEP;
    let arc1 = arc0;
    if (move === 'S') line(start, y, -REACH, y);
    else {
      const side = move === 'L' ? 1 : -1,
        n = Math.round((radius * Math.PI) / 2 / STEP);
      for (let i = 1; i <= n; i++) {
        const t = ((i / n) * Math.PI) / 2;
        add(start - radius * Math.sin(t), y + side * radius * (1 - Math.cos(t)));
      }
      arc1 = (pts.length / 2 - 1) * STEP;
      line(start - radius, y + side * radius, start - radius, side * REACH);
    }
    const data = Float64Array.from(pts),
      end = (pts.length / 2 - 1) * STEP,
      reach = (x: number): number => {
        for (let i = pts.length / 2 - 1; i > 0; i--)
          if (toArm(to, data[2 * i], data[2 * i + 1]).x <= x) return i * STEP;
        return 0;
      },
      sec = this.sec(to);
    return {
      id,
      arm,
      move,
      lane,
      group: arm * 4 + parent,
      to,
      exit,
      stop,
      arc0,
      arc1,
      out: [reach(this.c0[to % 2]), reach(this.c1[to % 2])],
      outY: -(sec.mid + LANE * (exit + 0.5)),
      end,
      radius,
      pts: data,
    };
  }

  /** 道すじの長さ s の点と向き。端より先は、向きを変えずに延ばす */
  at(p: Path, s: number): Pose {
    const n = p.pts.length / 2 - 1,
      u = clamp(s / STEP, 0, n),
      i = Math.min(n - 1, Math.floor(u)),
      f = u - i,
      x0 = p.pts[2 * i],
      y0 = p.pts[2 * i + 1],
      dx = p.pts[2 * i + 2] - x0,
      dy = p.pts[2 * i + 3] - y0,
      l = Math.hypot(dx, dy) || 1,
      over = Math.max(0, s - p.end);
    return { x: x0 + dx * f + (dx / l) * over, y: y0 + dy * f + (dy / l) * over, hx: dx / l, hy: dy / l };
  }

  /* ---------- 道すじどうしの関係 ---------- */

  private relate(): void {
    for (const a of this.paths)
      for (const b of this.paths) {
        if (a === b) continue;
        if (a.arm === b.arm) {
          if (a.group === b.group) this.apart.set(a.id * 64 + b.id, this.divergence(a, b));
          continue;
        }
        const key = a.id * 64 + b.id,
          z = this.zone(a, b, TOUCH),
          bus =
            a.radius || b.radius
              ? this.zone(
                  a,
                  b,
                  a.move === 'R' && b.move === 'R' && (a.arm + b.arm) % 2 === 0 ? TOUCH_BUS_FACING : TOUCH_BUS,
                )
              : z;
        if (z) this.zones.set(key, z);
        if (bus) this.busZones.set(key, bus);
      }
  }

  /** 同じ車線から来る 2 つの道すじが、並んで通れるまで離れる位置 */
  private divergence(a: Path, b: Path): number {
    const n = Math.min(a.pts.length, b.pts.length) / 2;
    for (let i = 0; i < n; i++)
      if (Math.hypot(a.pts[2 * i] - b.pts[2 * i], a.pts[2 * i + 1] - b.pts[2 * i + 1]) > 2.75) return i * STEP + 1;
    return n * STEP;
  }

  private zone(a: Path, b: Path, touch: number): Zone | null {
    const merge = a.to === b.to && a.exit === b.exit,
      last = (p: Path): number => p.out[1] + (merge ? 6 : 0),
      near = (p: Path, q: Path, s: number): boolean => {
        const i = 2 * Math.round(s / STEP);
        for (let u = q.stop; u <= last(q); u += 0.5) {
          const j = 2 * Math.round(u / STEP);
          if (Math.hypot(p.pts[i] - q.pts[j], p.pts[i + 1] - q.pts[j + 1]) < touch) return true;
        }
        return false;
      };
    let a0 = -1,
      a1 = -1;
    for (let s = a.stop; s <= last(a); s += 0.5)
      if (near(a, b, s)) {
        if (a0 < 0) a0 = s;
        a1 = s;
      }
    return a0 < 0 ? null : { a0, a1, joined: merge ? Math.max(a.arc1, a0) + 1 : null };
  }

  /** a が b と交わる区間。buses はどちらもバスのとき */
  meet(a: Path, b: Path, buses = false): Zone | undefined {
    return (buses ? this.busZones : this.zones).get(a.id * 64 + b.id);
  }

  /** 右折車が、向かいから来る車を待つ位置（車の先端） */
  waitAt(p: Path): number {
    let first = p.out[0] - 0.7;
    for (const q of this.paths)
      if (q.arm === (p.arm + 2) % 4) first = Math.min(first, (this.meet(p, q)?.a0 ?? 1e9) - 0.6);
    return first;
  }

  /** 同じ車線から来た b の後ろがここを過ぎれば、a は b を追わない */
  parts(a: Path, b: Path): number {
    return a === b ? Number.POSITIVE_INFINITY : (this.apart.get(a.id * 64 + b.id) ?? 0);
  }

  /* ---------- 横断歩道と歩道 ---------- */

  /** 縁石の y（腕の x の所）。角の丸みで広がる。side は入口側が 1・出口側が −1。back を渡すと、縁石から歩道の側へ back だけ離れた線の y */
  kerb(arm: number, side: number, x: number, back = 0): number {
    const sec = this.sec(arm),
      r = CORNER - back,
      base = side > 0 ? this.kerbIn(arm, x) : sec.out,
      across = side > 0 ? this.other(arm).out : this.other(arm).in,
      u = across + CORNER - x;
    return u <= 0 ? base + back : base + CORNER - Math.sqrt(Math.max(0, r ** 2 - Math.min(u, r) ** 2));
  }

  /** 腕 arm の横断歩道の長さ */
  crossing(arm: number): number {
    const x = this.c0[arm % 2] + CROSSWALK / 2;
    return this.kerb(arm, 1, x) + this.kerb(arm, -1, x);
  }

  /** 腕 i の入口側と、次の腕の出口側の間の角の、縁石の中ほどの点と外向き */
  cornerPoint(i: number): Pose {
    const sec = this.sec(i),
      next = this.other(i),
      k = CORNER * (1 - Math.SQRT1_2),
      p = armPoint(i, next.out + k, sec.in + k),
      h = armPoint(i, Math.SQRT1_2, Math.SQRT1_2);
    return { x: p.x, y: p.y, hx: h.x, hy: h.y };
  }

  /** 斜めの横断歩道の長さ */
  get diagonal(): number {
    const [p, q, r, s] = [0, 1, 2, 3].map((i) => this.cornerPoint(i));
    return Math.max(Math.hypot(p.x - r.x, p.y - r.y), Math.hypot(q.x - s.x, q.y - s.y));
  }

  private route(arm: number, pts: { x: number; y: number }[], k: number, y0: number, dir: number): WalkRoute {
    const at = [0];
    for (let i = 1; i < pts.length; i++)
      at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    return { arm, pts, at, k0: at[k], k1: at[k + 1], y0, dir };
  }

  /** 腕 arm の横断歩道を渡る道すじ。u・v（0〜1）は、横断歩道の中の位置と歩道の中の位置 */
  walkAcross(arm: number, dir: 1 | -1, u: number, v: number): WalkRoute {
    const x = this.c0[arm % 2] + 0.5 + u * (CROSSWALK - 1),
      far = x + 26 + v * 8,
      from = this.kerb(arm, dir, x),
      dest = this.kerb(arm, -dir, x),
      deep = 1.1 + v * 1.7,
      p = (a: number, b: number) => armPoint(arm, a, b);
    return this.route(
      arm,
      [
        p(far, dir * (from + deep)),
        p(x + deep, dir * (from + deep)),
        p(x, dir * (from + 0.35)),
        p(x, -dir * (dest + 0.35)),
        p(x + deep, -dir * (dest + deep)),
        p(far, -dir * (dest + deep)),
      ],
      2,
      dir * (from + 0.35),
      -dir,
    );
  }

  /** 角 i から向かいの角へ斜めに渡る道すじ */
  walkDiagonal(i: number, u: number, v: number): WalkRoute {
    const a = this.cornerPoint(i),
      b = this.cornerPoint((i + 2) % 4),
      /* 列の幅は、角に立つ信号機の柱に体が触れない広さ */
      side = (u - 0.5) * 3,
      deep = 0.4 + v * 1.4,
      on = (c: Pose, d: number, k: number) => ({ x: c.x + c.hx * d - c.hy * k, y: c.y + c.hy * d + c.hx * k }),
      out = (arm: number, c: Pose, k: number) => {
        const q = on(c, deep + 0.6, k),
          l = toArm(arm, q.x, q.y);
        return [q, armPoint(arm, l.x + 24, this.kerbIn(arm, l.x + 24) + 1.2 + v * 1.6)];
      };
    return this.route(
      -1,
      [...out(i, a, side).reverse(), on(a, 0.35, side), on(b, 0.35, -side), ...out((i + 2) % 4, b, -side)],
      2,
      0,
      0,
    );
  }

  /** 歩行者の道すじの長さ s の点と向き。off だけ、渡る腕の外側へずらす */
  walkAt(r: WalkRoute, s: number, off = 0): Pose {
    let i = 0;
    while (i < r.pts.length - 2 && s > r.at[i + 1]) i++;
    const p = r.pts[i],
      q = r.pts[i + 1],
      l = r.at[i + 1] - r.at[i] || 1,
      f = (s - r.at[i]) / l,
      dx = q.x - p.x,
      dy = q.y - p.y,
      o = armPoint(Math.max(0, r.arm), off, 0);
    return { x: p.x + dx * f + o.x, y: p.y + dy * f + o.y, hx: dx / l, hy: dy / l };
  }
}
