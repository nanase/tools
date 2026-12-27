/**
 * 6 本の枝を同じ時刻までそろえて進め、1 つの結晶にまとめる。計算は Worker に分け、使えなければメインスレッドで行う。
 * 枝どうしは STEPS 手ごとに境の状態をやり取りする。手数で区切るので、同じ種と条件からは、機械の速さによらず同じ結晶が育つ
 */
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import type { Border, Measure } from './growth';
import { type Texel, texelRadius, texels } from './lattice';
import { AGE_MAX, ARMS, type Ask, type FromWorker, Limb, type Part, RADIUS, stack, type ToWorker } from './limb';

/** 枝が境の状態をやり取りする間隔（手数）と、初めの 1 回の手数 */
const STEPS = 8;
const FIRST_STEPS = 16;
/** 1 回にかける時間の下限と、図を描き直す間隔 [ms] */
const ROUND_MS = 20;
const SHOW_MS = 45;
/** 温度の色の番号を 1 つ進める手数と、育て終える手数 */
const STEPS_PER_AGE = 4.6;
const STEPS_MAX = STEPS_PER_AGE * AGE_MAX;

/** 育った間の 1 時点: まわりの空気と、そのときの結晶の大きさ */
export interface Moment {
  t: number;
  g: number;
  r: number;
  z: number;
}

/** 結晶の今の姿 */
export interface Crystal {
  /** 3D テクスチャの大きさと中身（RG8: 氷の濃さ・凍った順の番号） */
  width: number;
  depth: number;
  data: Uint8Array<ArrayBuffer>;
  /** 半径と、上半分の高さ（格子の間隔が単位） */
  r: number;
  z: number;
  /** 育った時間 [s] */
  time: number;
  done: boolean;
  t: number;
  g: number;
  /** 凍った順の番号ごとの記録。0 は始まり */
  history: readonly Moment[];
  measure: Measure;
  /** 折れた枝の数 */
  broken: number;
}

export interface GrowerOptions {
  spawn: () => Worker;
  onShow: (c: Crystal) => void;
}

export class Grower {
  private readonly lists: readonly Texel[][] = Array.from({ length: ARMS }, (_, a) => texels(a, texelRadius(RADIUS)));
  private workers: Worker[] = [];
  private limbs: Limb[] | null = null;
  private waiting = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  private air = { t: -15, g: 0.2 };
  private amp = 0;
  private running = true;

  /** 今の結晶の番号。前の結晶への答えを捨てるのに使う */
  private id = 0;
  private seed = 0;
  private busy = false;
  private parts: Part[] = [];
  private borders: [Border, Border][] | null = null;
  private history: Moment[] = [];
  private age = 1;
  private time = 0;
  private dt = 0;
  private r = 0;
  private z = 0;
  private shownAt = -SHOW_MS;
  private sentAt = 0;
  /** 描いていない分がある */
  private stale = true;
  /** 頼んだ画素の範囲 */
  private asked = { radius: 0, layers: 0 };
  /** 決めた大きさまで育った */
  done = false;

  constructor(private readonly opt: GrowerOptions) {
    const n = clamp((navigator.hardwareConcurrency || 4) - 2, 1, ARMS);
    this.waiting = n;
    try {
      for (let i = 0; i < n; i++) {
        const w = opt.spawn();
        w.onmessage = (e: MessageEvent<FromWorker>) => this.receive(e.data);
        w.onerror = (e) => {
          e.preventDefault();
          this.goLocal();
        };
        this.workers.push(w);
        this.post(w, { arms: Array.from({ length: ARMS }, (_, a) => a).filter((a) => a % n === i) });
      }
    } catch {
      this.goLocal();
    }
  }

  /** 新しい結晶を育て始める。同じ種なら同じ乱れ方になる */
  start(seed: number): void {
    clearTimeout(this.timer);
    this.id++;
    this.seed = seed;
    this.busy = false;
    this.done = false;
    this.running = true;
    this.stale = true;
    this.borders = null;
    this.history = [];
    this.age = 1;
    this.time = this.dt = this.r = this.z = 0;
    this.shownAt = -SHOW_MS;
    this.next();
  }

  /** まわりの空気と形の乱れを変える。育っている途中なら、これから凍る部分に反映する */
  setAir(t: number, g: number, amp: number): void {
    this.air = { t, g };
    this.amp = amp;
  }

  run(on: boolean): void {
    this.running = on;
    this.next();
  }

  /** 次の回を頼む。止めた後と育ち切った後は、まだ描いていない分だけを頼む */
  private next(): void {
    if (this.busy || this.waiting || !this.id) return;
    const grow = this.running && !this.done;
    if (!grow && !this.stale) return;
    this.busy = true;
    const id = this.id;
    this.timer = setTimeout(() => this.send(id, grow), Math.max(0, this.sentAt + ROUND_MS - perfNow()));
  }

  private send(id: number, grow: boolean): void {
    if (id !== this.id) return;
    const now = perfNow(),
      first = !this.borders,
      show = first || !grow || now - this.shownAt >= SHOW_MS;
    this.sentAt = now;
    if (show) {
      this.shownAt = now;
      this.asked = { radius: Math.min(texelRadius(RADIUS), Math.max(this.r, 2) + 4), layers: this.z + 5 };
    }
    this.parts = [];
    if (first) this.history = [{ ...this.air, r: 0, z: 0 }];
    const ask: Ask = {
      id,
      seed: first ? this.seed : undefined,
      ...this.air,
      amp: this.amp,
      age: this.age,
      steps: grow ? (first ? FIRST_STEPS : STEPS * 4) : 0,
      until: first || !this.dt ? 0 : this.time + this.dt * STEPS,
      wholeR: this.r,
      wholeZ: this.z,
      borders: this.borders,
      show: show ? this.asked : null,
    };
    if (this.limbs) this.receive({ id, parts: this.limbs.map((l) => l.run(ask)) });
    else for (const w of this.workers) this.post(w, { ask });
  }

  private post(w: Worker, m: ToWorker): void {
    w.postMessage(m);
  }

  private receive(m: FromWorker): void {
    if ('ready' in m) {
      this.waiting--;
      this.next();
      return;
    }
    if (m.id !== this.id) return;
    this.parts.push(...m.parts);
    if (this.parts.length < ARMS) return;
    this.busy = false;
    this.gather();
    this.next();
  }

  /** 6 本の答えをまとめる */
  private gather(): void {
    const parts = this.parts.sort((p, q) => p.arm - q.arm),
      most = (f: (p: Part) => number): number => Math.max(...parts.map(f));
    this.borders = parts.map((p) => p.border);
    this.r = most((p) => p.r);
    this.z = most((p) => p.z);
    this.time = Math.min(...parts.map((p) => p.time));
    this.dt = Math.min(...parts.map((p) => p.dt));
    const steps = most((p) => p.steps),
      age = Math.min(AGE_MAX, 1 + Math.floor(steps / STEPS_PER_AGE));
    for (let i = this.age; i <= age; i++) this.history[i] = { ...this.air, r: this.r, z: this.z };
    this.age = age;
    this.done = parts.some((p) => p.full) || steps >= STEPS_MAX;
    this.stale = !parts[0].pixels;
    if (!this.stale) this.show(parts);
  }

  /** 枝ごとの画素を 1 つの立体の画像に並べ、図へ渡す */
  private show(parts: readonly Part[]): void {
    const { radius, layers } = this.asked,
      sum: Measure = { area: 0, edge: 0, volume: 0, middle: 0, end: 0 };
    for (const { measure } of parts) {
      if (!measure) return;
      sum.area += measure.area / ARMS;
      sum.edge += measure.edge / ARMS;
      sum.volume += measure.volume / ARMS;
      sum.middle = Math.max(sum.middle, measure.middle);
      sum.end = Math.max(sum.end, measure.end);
    }
    this.opt.onShow({
      ...stack(parts, this.lists, radius, layers),
      r: this.r,
      z: this.z,
      time: this.time,
      done: this.done,
      ...this.air,
      history: this.history,
      measure: sum,
      broken: parts.filter((p) => p.broken).length,
    });
  }

  /** Worker を使えないので、同じ計算をメインスレッドで行う */
  private goLocal(): void {
    if (this.limbs) return;
    for (const w of this.workers) {
      w.onmessage = w.onerror = null;
      w.terminate();
    }
    this.workers = [];
    this.waiting = 0;
    this.limbs = Array.from({ length: ARMS }, (_, a) => new Limb(a));
    if (this.id) this.start(this.seed);
  }
}
