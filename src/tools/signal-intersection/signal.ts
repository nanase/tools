/**
 * 信号の切り替わり。1 周は 東西の青 → 黄 →（右折矢印 → 黄）→ 全方向の赤 → 南北の同じ並び →（歩行者だけの青）で、これを繰り返す。
 * 歩行者の青は同じ向きの車の青と一緒に始まり、渡りきる時間を残して点滅に変わる
 */
import type { Move, Road } from './road';

/** 切り替わりの設定 [s]。green・arrow は東西・南北の順 */
export interface Timing {
  green: readonly [number, number];
  /** 右折矢印。0 なら矢印を出さない */
  arrow: readonly [number, number];
  yellow: number;
  allRed: number;
  /** スクランブルの歩行者の青（点滅を含む） */
  walk: number;
}

export type StageKind = 'green' | 'yellow' | 'arrow' | 'arrowYellow' | 'red' | 'walk';
export interface Stage {
  kind: StageKind;
  /** 0 東西・1 南北・−1 どちらでもない */
  axis: number;
  /** 設定を変えた後に、同じ所を探すための名前 */
  id: string;
  t0: number;
  t1: number;
}
export type Lamp = 'G' | 'Y' | 'R';
export type WalkLamp = 'G' | 'F' | 'R';

/** 歩行者の青の最短と、歩行者の赤から車の黄までの間 [s] */
const WALK_MIN = 5;
const WALK_CLEAR = 2;
/** 点滅の長さを決める歩く速さ [m/s] */
const FLASH_PACE = 1.25;
/** 歩行者がいないときの、車の青の最短 [s] */
const GREEN_MIN = 8;

export class Plan {
  readonly stages: readonly Stage[];
  readonly cycle: number;
  /** 歩行者の点滅の長さ。軸ごとの横断歩道と、斜め */
  readonly flash: readonly [number, number];
  readonly flashAll: number;
  /** 歩行者が渡りきれる、青の最短 */
  readonly min: readonly [number, number];
  readonly minWalk: number;
  readonly green: readonly [number, number];
  readonly walk: number;
  private readonly zebra: boolean;

  constructor(
    road: Road,
    readonly timing: Timing,
  ) {
    const { cross } = road.layout,
      secs = (m: number): number => Math.ceil(m / FLASH_PACE);
    this.zebra = cross === 'zebra';
    /* 東西の青と一緒に渡るのは、南と北の腕の横断歩道 */
    this.flash = [secs(road.crossing(1)), secs(road.crossing(0))];
    this.flashAll = secs(road.diagonal);
    this.min = this.zebra
      ? [this.flash[0] + WALK_MIN + WALK_CLEAR, this.flash[1] + WALK_MIN + WALK_CLEAR]
      : [GREEN_MIN, GREEN_MIN];
    this.minWalk = this.flashAll + 2 * WALK_MIN;
    this.green = [Math.max(timing.green[0], this.min[0]), Math.max(timing.green[1], this.min[1])];
    this.walk = Math.max(timing.walk, this.minWalk);
    const stages: Stage[] = [];
    let t = 0;
    const add = (kind: StageKind, axis: number, len: number, after = axis): void => {
      if (len <= 0) return;
      stages.push({ kind, axis, id: `${kind}${after}`, t0: t, t1: t + len });
      t += len;
    };
    for (const a of [0, 1]) {
      add('green', a, this.green[a]);
      add('yellow', a, timing.yellow);
      if (this.arrow(road, a)) {
        add('arrow', a, timing.arrow[a]);
        add('arrowYellow', a, timing.yellow);
      }
      add('red', -1, timing.allRed, a);
    }
    if (cross === 'scramble') {
      add('walk', -1, this.walk);
      add('red', -1, Math.max(2, timing.allRed));
    }
    this.stages = stages;
    this.cycle = t;
  }

  private arrow(road: Road, a: number): boolean {
    return this.timing.arrow[a] > 0 && road.layout.axes[a].right;
  }

  stage(t: number): Stage {
    return this.stages.find((s) => t < s.t1) ?? this.stages[this.stages.length - 1];
  }

  /** 軸 axis の、行き先 move の車から見た信号 */
  lamp(axis: number, move: Move, t: number): Lamp {
    const s = this.stage(t);
    if (s.axis !== axis) return 'R';
    if (s.kind === 'green') return 'G';
    if (s.kind === 'yellow') return 'Y';
    if (move !== 'R') return 'R';
    return s.kind === 'arrow' ? 'G' : s.kind === 'arrowYellow' ? 'Y' : 'R';
  }

  /** 軸 axis の灯器が次に変わるまでの時間 [s] */
  left(axis: number, t: number): number {
    const n = this.stages.length,
      i = this.stages.indexOf(this.stage(t)),
      look = (k: number): string => {
        const h = this.head(axis, this.stages[k % n].t0 + 0.01);
        return h.main + h.arrow;
      };
    let sum = this.stages[i].t1 - t;
    for (let k = i + 1; k < i + n && look(k) === look(i); k++) sum += this.stages[k % n].t1 - this.stages[k % n].t0;
    return sum;
  }

  /** 灯器の見た目 */
  head(axis: number, t: number): { main: Lamp; arrow: boolean } {
    const s = this.stage(t);
    if (s.axis !== axis) return { main: 'R', arrow: false };
    if (s.kind === 'green') return { main: 'G', arrow: false };
    if (s.kind === 'arrow') return { main: 'R', arrow: true };
    return { main: s.kind === 'red' ? 'R' : 'Y', arrow: false };
  }

  /** 軸 axis の車と同じ向きに渡る歩行者の信号 */
  walker(axis: number, t: number): WalkLamp {
    const s = this.stage(t);
    if (s.kind === 'walk') return t < s.t1 - this.flashAll ? 'G' : 'F';
    if (!this.zebra || s.kind !== 'green' || s.axis !== axis) return 'R';
    const end = s.t1 - WALK_CLEAR;
    return t < end - this.flash[axis] ? 'G' : t < end ? 'F' : 'R';
  }

  /** 腕 arm の横断歩道の信号。斜めは −1 */
  crossing(arm: number, t: number): WalkLamp {
    return this.walker(arm < 0 ? 0 : (arm + 1) % 2, t);
  }

  /** 設定を変えた後も同じ所から続くように、前の計画の時刻 t を移す */
  follow(old: Plan, t: number): number {
    const was = old.stage(t),
      find = (id: string): Stage | undefined => this.stages.find((s) => s.id === id),
      same = find(was.id);
    if (same) return Math.min(same.t0 + (t - was.t0), same.t1 - 0.05);
    /* 今の信号がなくなったら、前の計画の並びで次に来る信号へ移る */
    const i = old.stages.indexOf(was),
      n = old.stages.length;
    for (let k = 1; k < n; k++) {
      const next = find(old.stages[(i + k) % n].id);
      if (next) return next.t0;
    }
    return 0;
  }
}
