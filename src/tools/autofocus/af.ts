/** 2 つの像のずれの計算と、レンズを動かす手順。DOM には依存しない */
import { clamp } from '@lib/num/clamp';
import { depth, moveOf, S_MAX, S_MIN } from './optic';

/** 撮像素子の測る範囲から読んだ信号 */
export interface Sample {
  /** 左右の像（縦に平均した 1 列）。中央の n 個が測る範囲で、その両側に、ずらして探す幅 m 個ずつが付く。写真の外は NaN */
  L: Float32Array;
  R: Float32Array;
  n: number;
  m: number;
  /** 1 個の幅 [mm] */
  pitch: number;
  /** 1 個あたりのノイズの標準偏差 */
  noise: number;
  /** 明暗差（コントラスト方式が使う値） */
  contrast: number;
  /** 平均の明るさ */
  mean: number;
}
export interface Match {
  /** ずらした量 −m〜m ごとの、2 つの像の差 */
  curve: Float32Array;
  /** 差が最も小さくなる、ずらした量 [mm] */
  shift: number;
  ok: boolean;
  /** 差の谷がはっきりしているか。レンズを端まで動かして探す間は、こちらを満たす答えだけを使う */
  sure: boolean;
}

/** 片方の像をずらして引き算し、差の合計が最も小さくなるずらし量を探す */
export function match({ L, R, n, m, pitch, noise }: Sample): Match {
  const curve = new Float32Array(2 * m + 1);
  let lo = Infinity,
    hi = 0,
    at = 0;
  for (let k = -m; k <= m; k++) {
    /* 左右に半分ずつずらして、測る範囲の中央を動かさない */
    const a = Math.floor(k / 2),
      b = k - a;
    let sum = 0,
      count = 0;
    for (let i = m; i < m + n; i++) {
      const p = i + a,
        q = i - b;
      const v = L[p] - R[q];
      if (Number.isNaN(v)) continue;
      sum += Math.abs(v);
      count++;
    }
    const v = count ? sum / count : 1;
    curve[k + m] = v;
    if (v < lo) {
      lo = v;
      at = k;
    }
    if (v > hi) hi = v;
  }
  at = nearest(curve, m, at, lo, hi);

  /* 谷の両側の傾きから、画素より細かい位置を求める */
  let sub = 0;
  if (at > -m && at < m) {
    const p = curve[at + m - 1],
      q = curve[at + m + 1],
      w = Math.max(p, q) - curve[at + m];
    if (w > 1e-9) sub = (p - q) / (2 * w);
  }
  /* 差の絶対値の平均は、ノイズだけでも 2σ/√π になる。谷の深さをそのばらつきと比べる */
  const floor = (2 * noise) / Math.sqrt(Math.PI),
    spread = Math.max(1e-4, floor / Math.sqrt(n)),
    clear = hi - lo > 0.006 && (hi - lo) / spread > 9 && lo - floor < 0.55 * (hi - floor);
  return {
    curve,
    shift: (at + sub) * pitch,
    ok: clear && Math.abs(at) < m,
    sure: clear && hi - lo > 0.05 && lo - floor < 0.3 * (hi - floor),
  };
}

/**
 * 山で隔てられた、同じくらい深い谷がほかにもあれば、今の位置にいちばん近い谷を選ぶ。
 * 間に山がなければ、1 つの谷の底がノイズで割れただけとみなす
 */
function nearest(curve: Float32Array, m: number, deepest: number, lo: number, hi: number): number {
  let at = deepest;
  for (let k = -m + 1; k < m; k++) {
    const v = curve[k + m];
    if (Math.abs(k) >= Math.abs(at) || v > curve[k + m - 1] || v > curve[k + m + 1]) continue;
    if (v > lo + 0.12 * (hi - lo)) continue;
    let top = 0;
    for (let i = Math.min(k, deepest); i <= Math.max(k, deepest); i++) top = Math.max(top, curve[i + m]);
    if (top > lo + 0.3 * (hi - lo)) at = k;
  }
  return at;
}

/** レンズの駆動。加速してから一定の速さで動き、手前で減速する。速さは mm/s */
export class Drive {
  v = 0;
  target: number;
  constructor(
    public s: number,
    readonly vmax = 45,
    readonly acc = 1100,
  ) {
    this.target = s;
  }
  go(to: number): void {
    this.target = clamp(to, S_MIN, S_MAX);
  }
  /** その場に置く */
  put(s: number): void {
    this.s = clamp(s, S_MIN, S_MAX);
    this.target = this.s;
    this.v = 0;
  }
  get idle(): boolean {
    return this.v === 0 && this.s === this.target;
  }
  step(dt: number): void {
    const d = this.target - this.s,
      dir = Math.sign(d),
      stop = (this.v * this.v) / (2 * this.acc),
      want = Math.abs(d) <= stop + 1e-6 && this.v * dir > 0 ? 0 : dir * this.vmax,
      dv = this.acc * dt;
    this.v += clamp(want - this.v, -dv, dv);
    const next = this.s + this.v * dt;
    if ((this.target - next) * d <= 0 || Math.abs(this.target - next) < 0.002) {
      this.s = this.target;
      this.v = 0;
    } else this.s = next;
  }
}

/** read 測っている、move 動かしている、scan 測れないので端まで動かして探している */
export type Phase = 'idle' | 'read' | 'move' | 'scan' | 'done' | 'fail';
/** 1 回測る時間 [s] */
export const FRAME = 1 / 60;

abstract class Unit {
  phase: Phase = 'idle';
  /** 測った回数 */
  reads = 0;
  /** 始めてからの時間 [s] */
  time = 0;
  readonly drive: Drive;
  protected from = 0;
  private wait = 0;
  constructor(
    s: number,
    private readonly read: (s: number) => Sample,
    protected readonly N: () => number,
  ) {
    this.drive = new Drive(s);
  }
  get busy(): boolean {
    return this.phase === 'read' || this.phase === 'move' || this.phase === 'scan';
  }
  start(): void {
    this.reads = 0;
    this.time = 0;
    this.phase = 'read';
    this.wait = FRAME;
    this.from = this.drive.s;
    this.drive.put(this.drive.s);
    this.begin();
  }
  stop(): void {
    this.phase = 'idle';
    this.drive.put(this.drive.s);
  }
  step(dt: number): void {
    if (this.busy || !this.drive.idle) this.time += dt;
    this.drive.step(dt);
    if (!this.busy) return;
    /* レンズが止まってから測る。端まで動かして探す間だけは、動かしながら測る */
    if (!this.drive.idle && this.phase !== 'scan') {
      this.wait = FRAME;
      return;
    }
    this.wait -= dt;
    if (this.wait > 1e-9) return;
    this.wait += FRAME;
    this.reads++;
    this.act(this.read(this.drive.s));
  }
  protected abstract begin(): void;
  protected abstract act(m: Sample): void;
}

/** 位相差方式。2 つの像のずれを測って計算した量だけ動かし、もう一度測って確かめる */
export class PhaseAF extends Unit {
  last: Match | null = null;
  /** 直前に計算した、動かす量 [mm] */
  delta = 0;
  /** 最初に使った答え。動く範囲から外れるなどして捨てた答えは含めない */
  first: { shift: number; delta: number } | null = null;
  private moves = 0;
  /** 探すときの、端から端までの何本目か */
  private leg = 0;
  /** 一度でも測れなかったら、終わるまでははっきりした谷だけを使う */
  private wary = false;
  protected begin(): void {
    this.last = null;
    this.delta = 0;
    this.first = null;
    this.moves = 0;
    this.leg = 0;
    this.wary = false;
  }
  protected act(m: Sample): void {
    const r = match(m),
      s = this.drive.s,
      N = this.N(),
      d = moveOf(r.shift, s, N),
      near = Math.max(depth(s, N) * 0.8, 0.02);
    this.last = r;
    /* レンズの動く範囲から大きく外れる答えは、測り違いとみなす */
    if (r.ok && (!this.wary || r.sure) && s + d > S_MIN - 0.4 && s + d < S_MAX + 0.4) {
      this.delta = d;
      this.first ??= { shift: r.shift, delta: d };
      if ((Math.abs(d) <= near && this.phase !== 'scan') || this.moves >= 5) {
        this.phase = 'done';
        this.drive.go(s);
        return;
      }
      if (Math.abs(d) > near) {
        this.drive.go(s + d);
        this.moves++;
      } else this.drive.go(s);
      this.phase = 'move';
      this.leg = 0;
      return;
    }
    this.search(s);
  }
  /** 測れないとき、近いほうの端から始めて端から端まで動かし、測れる所を探す */
  private search(s: number): void {
    if (this.phase !== 'scan') {
      this.phase = 'scan';
      this.wary = true;
      this.leg = 1;
      this.drive.go(s - S_MIN < S_MAX - s ? S_MIN : S_MAX);
    } else if (this.drive.idle) {
      if (this.leg >= 3) {
        this.phase = 'fail';
        this.drive.go(this.from);
        return;
      }
      this.leg++;
      this.drive.go(s < (S_MIN + S_MAX) / 2 ? S_MAX : S_MIN);
    }
  }
}

/** 明暗差がこれより小さければ、模様のない物とみなす */
const FLAT = 8e-5;
/** 初めの歩幅 [mm] */
const STRIDE = 1.6;
/** コントラスト方式。少し動かしては明暗差を比べ、山を越えたら戻って歩幅を縮める */
export class ContrastAF extends Unit {
  private dir = 1;
  private stride = STRIDE;
  private prev = -1;
  private turns = 0;
  private best: { s: number; c: number } = { s: 0, c: -1 };
  protected begin(): void {
    this.dir = this.drive.s < (S_MIN + S_MAX) / 2 ? 1 : -1;
    this.stride = STRIDE;
    this.prev = -1;
    this.turns = 0;
    this.best = { s: this.drive.s, c: -1 };
  }
  protected act({ contrast: c, noise }: Sample): void {
    const s = this.drive.s,
      fine = Math.max(depth(s, this.N()) * 0.8, 0.05);
    this.phase = 'move';
    if (c > this.best.c) this.best = { s, c };
    if (this.prev >= 0 && c < this.prev * 0.985 - noise * noise * 0.6) {
      this.turn(this.turns === 0 && this.reads <= 2 ? 1 : 0.36);
      if (this.stride < fine) {
        this.drive.go(this.best.s);
        this.phase = this.best.c < FLAT + noise * noise * 3 ? 'fail' : 'done';
        return;
      }
    }
    this.prev = c;
    let to = s + this.dir * this.stride;
    if (to < S_MIN - 1e-6 || to > S_MAX + 1e-6) {
      const end = to < S_MIN ? S_MIN : S_MAX;
      if (Math.abs(end - s) > fine) to = end;
      else {
        /* 端に着いたら折り返す */
        this.turn(0.6);
        to = s + this.dir * this.stride;
        if (this.turns > 8) {
          this.phase = 'fail';
          return;
        }
      }
    }
    this.drive.go(to);
  }
  /** 向きを変えて歩幅を縮める */
  private turn(k: number): void {
    this.turns++;
    this.dir = -this.dir;
    this.stride *= k;
  }
}
