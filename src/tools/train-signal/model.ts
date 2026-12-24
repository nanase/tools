/** 例・条件・発車の遅延・時刻を持ち、変わるたびに全体を計算し直す */
import { minHeadway } from './headway';
import { LENGTH } from './line';
import { makeNet, type Net, type SceneId } from './net';
import { SCENES, type Scene, servicesOf } from './scenes';
import {
  type Hold,
  LATE,
  type Mode,
  REC,
  type Run,
  type Service,
  type Setup,
  simulate,
  stateAt,
  type Track,
  timeAt,
} from './sim';

/** 図に出す時間の範囲 [s]。はじめから線路に列車がいるように、少し後から出す */
export const T0 = 900;
export const SPAN_T = 2400;
export const T1 = T0 + SPAN_T;

/** 列車ごとの予定 */
export interface Plan {
  track: Track;
  shift: number;
}

export class Model {
  scene!: Scene;
  net!: Net;
  run!: Run;
  plans!: Plan[];
  holds: Hold[] = [];
  t = T0;
  private services!: Service[];
  private order!: number[][] | undefined;

  constructor(
    public setup: Setup,
    id: SceneId,
    sec?: number,
  ) {
    this.pick(id, setup.headway, sec);
  }

  /** 例を替える。間隔と発車の遅延は、その例の初めの値にする */
  pick(id: SceneId, headway: number, sec?: number): void {
    this.scene = SCENES.find((s) => s.v === id) as Scene;
    this.setup = { ...this.setup, headway };
    this.holds = [];
    this.lay();
    const { way, stop, at } = this.scene.first,
      k = this.near(way, false, stop, T0 + at);
    /* 発車を遅らせる列車が駅に着く少し前から見せる */
    this.t = k < 0 ? T0 : Math.max(T0, this.planArr(k, stop) - 20);
    if (k >= 0) this.holds = [{ train: k, stop, sec: sec ?? this.scene.first.sec }];
    this.update();
  }
  /** 予定の発車が時刻 t の後で最初になる列車 */
  private near(way: 0 | 1, fast: boolean, stop: number, t: number): number {
    return this.services.findIndex((s, k) => s.way === way && !!s.fast === fast && this.planDep(k, stop) >= t);
  }
  planDep(k: number, stop: number): number {
    const p = this.plans[k];
    return (p.track.dep[stop] ?? Number.POSITIVE_INFINITY) + p.shift;
  }
  planArr(k: number, stop: number): number {
    const p = this.plans[k];
    return (p.track.arr[stop] ?? Number.POSITIVE_INFINITY) + p.shift;
  }

  /** 線路と予定を作る */
  private lay(): void {
    const { setup, scene } = this,
      fixed: Setup = { ...setup, mode: 'fixed' },
      end = T1 + 200;
    this.net = makeNet(scene.v, setup.blocks);
    const { list, order } = servicesOf(this.net, setup.headway, end);
    this.services = list;
    if (scene.alone) {
      const one = scene.ways.map(
        (_, w) =>
          simulate(this.net, fixed, [{ ...(list.find((s) => s.way === w) as Service), start: 0 }], 1600, {
            plan: true,
            bare: true,
          }).tracks[0],
      );
      this.plans = list.map((s) => ({ track: one[s.way], shift: s.start - one[s.way].t0 }));
      this.order = undefined;
    } else {
      const plan = simulate(this.net, fixed, list, end + 900, { plan: true, bare: true, order });
      this.plans = plan.tracks.map((track) => ({ track, shift: 0 }));
      this.order = scene.ordered ? plan.order : undefined;
    }
  }
  update(): void {
    const due = this.plans.map((p) => p.track.dep.map((d) => d + p.shift));
    this.run = simulate(this.net, this.setup, this.services, T1 + 60, {
      holds: this.holds,
      due,
      order: this.order,
      from: T0,
    });
    if (this.scene.alone) this.min = minHeadway(this.net.legs.a, this.plans[0].track, this.setup.mode);
    this.lates = this.run.tracks.map((tr, k) =>
      Float32Array.from({ length: Math.max(0, tr.p.length - 1) }, (_, i) => this.delay(k, tr.t0 + i * REC)),
    );
  }
  /** 列車ごとの、線路に入ってから 1 秒ごとの遅れ [s] */
  lates: Float32Array[] = [];
  lateAt(k: number, t: number): number {
    return this.lates[k][Math.floor(t - this.run.tracks[k].t0)] ?? 0;
  }
  set(p: Partial<Setup>): void {
    const old = this.setup,
      when = this.holds.map((h) => ({
        ...h,
        way: this.services[h.train].way,
        fast: !!this.services[h.train].fast,
        t: this.planDep(h.train, h.stop),
      }));
    this.setup = { ...old, ...p };
    if (p.mode === undefined || Object.keys(p).length > 1) {
      this.lay();
      /* 時刻がずれるので、発車を遅らせる列車を近い時刻の列車へ移す */
      this.holds = when.flatMap((h) => {
        const train = this.near(h.way, h.fast, h.stop, h.t - this.setup.headway / 2);
        return train < 0 ? [] : [{ train, stop: h.stop, sec: h.sec }];
      });
    }
    this.update();
  }

  /** 発車の遅延を sec にする。0 なら消す */
  hold(train: number, stop: number, sec: number): void {
    this.holds = this.holds.filter((h) => h.train !== train || h.stop !== stop);
    if (sec > 0) this.holds.push({ train, stop, sec });
    this.update();
  }
  /** 入っている発車の遅延を、すべて同じ秒数にする */
  setSec(sec: number): void {
    this.holds = this.holds.map((h) => ({ ...h, sec }));
    this.update();
  }
  clear(): void {
    this.holds = [];
    this.update();
  }
  extra(train: number, stop: number): number {
    return this.holds.find((h) => h.train === train && h.stop === stop)?.sec ?? 0;
  }

  /** 時刻 t の遅れ [s] */
  delay(k: number, t: number): number {
    const s = stateAt(this.run, k, t);
    if (!s) return 0;
    const { stops } = this.run.paths[k],
      tr = this.run.tracks[k],
      i = stops.findIndex((q, j) => Math.abs(q.p - s.p) < 1 && (tr.arr[j] ?? 1e9) <= t + REC);
    if (i >= 0) return Math.max(0, t - this.planDep(k, i), tr.arr[i] - this.planArr(k, i) - this.setup.slack);
    const p = this.plans[k];
    return Math.max(0, t - timeAt(p.track, s.p) - p.shift - 1);
  }

  /** 発車を遅らせなくても、この間隔では予定どおりに走れないか */
  get tight(): boolean {
    return this.scene.alone
      ? this.setup.headway < this.min
      : this.plans.some(
          (p, k) =>
            p.track.t0 - this.services[k].start > 20 || (this.services[k].start < T1 - 900 && p.track.arr.length < 2),
        );
  }
  /** 前の列車にじゃまされずに走れる、いちばん短い発車の間隔 [s] */
  min = 0;

  /** 図に出す時間に遅れた本数（行き先ごと）と、駅の間で止まった回数 */
  summary(): { late: [number, number]; halts: number } {
    const late: [number, number] = [0, 0];
    let halts = 0;
    this.run.tracks.forEach((tr, k) => {
      const hit = [false, false];
      for (let t = Math.max(T0, tr.t0); t <= T1; t += 5) {
        const s = stateAt(this.run, k, t);
        if (!s) break;
        const w = s.leg.dir > 0 ? 0 : 1;
        if (hit[w] || s.head < 0 || s.head > LENGTH || this.lateAt(k, t) <= LATE) continue;
        hit[w] = true;
        late[w]++;
      }
      halts += tr.halts.filter(([a, b]) => a < T1 && a > T0 && b - a > 1).length;
    });
    return { late, halts };
  }
}
export type { Mode };
