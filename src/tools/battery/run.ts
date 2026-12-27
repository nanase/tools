/**
 * 電池をつないだまま時間を進めたときの、電圧・電流・電球の計算。
 * 電池は起電力と内部抵抗で表す。内部抵抗の一部は電流と同時に作用し、残りは時定数だけ遅れて作用する（分極）。
 * 電球はフィラメントの温度で抵抗が変わり、冷えているときは点灯中の 1/10 になる
 */
import { type Cell, capacity, lerp } from './cells';

/** 冷えたフィラメントの抵抗（点灯中を 1 とする） */
const COLD = 0.1;
/** 電圧が電流の 1.9 乗に比例することから、出ていく熱は抵抗の 3.22 乗、光の量は抵抗の 7.2 乗に比例する */
const HEAT = 3.22;
const LIGHT = 7.2;
/** フィラメントの温まり方の時定数 [s]。突入電流が 30〜40 ms 続くように合わせた */
const WARM = 0.08;
/** 使い切ったあとの抵抗の増え方。使える物質がなくなると電流が流れなくなることを、抵抗の増加で表す */
const DRY = 300;
const DONE = 1.05;
export const ROOM = 21;
export const FREEZE = -20;

export interface Load {
  cell: Cell;
  /** 電球が定格の電圧で点灯しているときの抵抗 [Ω] */
  ohm: number;
  temp: number;
  charge: boolean;
}
export interface Volts {
  i: number;
  v: number;
  e: number;
}
const loss = (x: number): number => x ** HEAT - COLD ** HEAT;
export const emf = (c: Cell, d: number): number => lerp(c.e, d);
/** 内部抵抗 [Ω]（使った割合 d と温度による） */
export const inner = (l: Load, d: number): number =>
  lerp(l.cell.r, d) * lerp(l.cell.rt, l.temp) + (d > 1 ? 0.05 * (Math.exp((d - 1) * DRY) - 1) : 0);
/** 電圧 e と抵抗 r の電源につないだ電球の、温度が落ち着いたときの抵抗比 */
export function warm(l: Load, e: number, r: number): number {
  let [a, b] = [COLD, 2];
  for (let k = 0; k < 30; k++) {
    const x = (a + b) / 2;
    const i = e / (r + l.ohm * x);
    if ((i * i * l.ohm * x * l.ohm) / l.cell.lamp ** 2 > loss(x)) a = x;
    else b = x;
  }
  return (a + b) / 2;
}
/** 充電器の電流。上限の電圧に届いたら、電圧を保って電流をしぼる */
const feed = (c: Cell, e: number, r: number): number =>
  c.charge ? Math.max(0, Math.min(c.charge[0], (c.charge[1] - e) / Math.max(1e-6, r))) : 0;
/** つないだまま落ち着いたときの値 */
export function steady(l: Load, d: number): Volts {
  const e = emf(l.cell, d);
  const r = inner(l, d);
  if (l.charge) {
    const i = feed(l.cell, e, r);
    return { i, v: e + i * r, e };
  }
  const i = e / (r + l.ohm * warm(l, e, r));
  return { i, v: e - i * r, e };
}
/** 使った割合が from から to まで進むのにかかる時間 [s] */
export function between(l: Load, from: number, to: number, n = 120): number {
  let t = 0;
  for (let k = 0; k < n; k++) {
    const { i } = steady(l, from + ((to - from) * (k + 0.5)) / n);
    t += (Math.abs(to - from) / n) * ((capacity(l.cell, i, l.temp) * 3.6) / Math.max(1e-4, i));
  }
  return t;
}
/** いちばん近い 1-2-5 の切りのよい数 */
export function round125(x: number): number {
  const p = 10 ** Math.floor(Math.log10(x) + 1e-9);
  const m = x / p;
  return (m > 7 ? 10 : m > 3.2 ? 5 : m > 1.45 ? 2 : 1) * p;
}
/** 使い始めから使い切るまでを、画面の上でおよそ何秒で見せるか */
const SHOW_S = 100;
/** つないで少したち、電球が光って電圧が落ち着いたところ [s] */
const SETTLED = 40;

export class Run {
  /** 使った割合（使い切ると 1 を少し超える）と、使い始めからの時間 [s] */
  d = 0;
  t = 0;
  on = true;
  /** フィラメントの抵抗比 */
  hot = COLD;
  /** 遅れて現れる電圧 [V] */
  readonly lag: number[];
  /** スイッチか条件を変えてからの時間 [s] */
  since = 0;
  /** 早送りの上限の倍率 */
  top = 1;
  /** 使い切ったときの電流 [A] */
  private last = 0;
  constructor(public load: Load) {
    this.lag = load.cell.slow.map(() => 0);
    this.reset();
  }
  /** 使い始めに戻す。充電は、いくらか使った電池から始める */
  reset(): void {
    this.jump(this.load.charge ? 0.7 : 0);
    this.t = 0;
    /* ボルタ電池は、つないだ直後に電圧が下がるところから見せる */
    if (this.load.cell.id === 'vol' && this.on) {
      this.lag.fill(0);
      this.since = 1;
    }
  }
  /** 使った割合を d に変え、落ち着いたところへ移す */
  jump(d: number): void {
    this.d = Math.max(0, Math.min(1, d));
    this.rest();
    this.t = this.load.charge ? 0 : between(this.load, 0, this.d);
  }
  /** つなぐ相手か温度を変える。使った割合はそのまま */
  change(load: Load): void {
    this.load = load;
    this.rest();
  }
  /** 落ち着いたところへ移す */
  rest(): void {
    const l = this.load;
    const s = steady(l, this.d);
    const i = this.on ? s.i * (l.charge ? -1 : 1) : 0;
    l.cell.slow.forEach(([k], j) => {
      this.lag[j] = i * inner(l, this.d) * k;
    });
    this.hot = this.on && !l.charge ? warm(l, s.e, inner(l, this.d)) : COLD;
    this.since = SETTLED;
    this.top = Math.max(1, round125(between(l, l.charge ? 1 : 0, l.charge ? 0 : 1) / SHOW_S));
  }
  flip(on: boolean): void {
    this.on = on;
    this.since = 0;
  }
  private get sum(): number {
    return this.lag.reduce((a, b) => a + b, 0);
  }
  private get r0(): number {
    const l = this.load;
    return inner(l, this.d) - inner(l, Math.min(1, this.d)) * (1 - l.cell.quick);
  }
  /** 起電力 [V] */
  get e(): number {
    return emf(this.load.cell, this.d);
  }
  /** 電流 [A]。充電でも正の値 */
  get i(): number {
    if (!this.on) return 0;
    const { cell, ohm, charge } = this.load;
    if (charge) return this.full ? 0 : feed(cell, this.e - this.sum, this.r0);
    return Math.max(0, (this.e - this.sum) / (this.r0 + ohm * this.hot));
  }
  /** 端子の電圧 [V] */
  get v(): number {
    return this.e - this.sum + this.i * this.r0 * (this.load.charge ? 1 : -1);
  }
  /** 電球の光の量（定格を 1 とする） */
  get light(): number {
    return this.load.charge ? 0 : Math.max(0, this.hot ** LIGHT - COLD ** LIGHT);
  }
  get full(): boolean {
    return this.load.charge && this.d <= 0;
  }
  get spent(): boolean {
    return !this.load.charge && this.d >= 1;
  }
  /** もう変わるものがない */
  get still(): boolean {
    if (this.on) return this.full || (this.spent && this.i < 0.002);
    return this.since > 1 && Math.abs(this.sum) < 0.002;
  }
  /** いまの倍率。変化の速い所はゆっくり、落ち着くほど速く進める */
  get rate(): number {
    return this.still ? 0 : Math.min(this.top, 0.06 + 0.9 * this.since);
  }
  /** 画面の時間で dt 秒進める */
  tick(dt: number): void {
    if (!this.still) this.pass(dt * this.rate);
  }
  /** 電池の時間で s 秒進める */
  pass(s: number): void {
    this.t += s;
    this.since += s;
    const l = this.load;
    const lit = this.on && !l.charge;
    let left = s;
    while (left > 1e-9) {
      /* 温度が変わっている間は細かく刻む。長い刻みでは、フィラメントは落ち着いた温度にあるとみなす */
      const h = s > 0.5 ? Math.min(left, 5) : Math.min(left, 5e-4);
      left -= h;
      const i = this.i * (l.charge ? -1 : 1);
      const r = inner(l, Math.min(1, this.d));
      l.cell.slow.forEach(([k, tau], j) => {
        const to = i * r * k;
        this.lag[j] = to + (this.lag[j] - to) * Math.exp(-h / tau);
      });
      if (!lit) this.hot = s > 0.5 ? COLD : Math.max(COLD, this.hot - (h / WARM) * loss(this.hot));
      else if (s > 0.5) this.hot = warm(l, Math.max(0, this.e - this.sum), this.r0);
      else this.hot += (h / WARM) * ((i * i * l.ohm * this.hot * l.ohm) / l.cell.lamp ** 2 - loss(this.hot));
      /* 使い切ったあとは、電流がなくなるまで同じ速さで抵抗を増やす */
      if (!this.spent) this.last = i;
      const use = i && this.spent ? this.last || i : i;
      if (use)
        this.d = Math.max(0, Math.min(DONE, this.d + (use * h) / (capacity(l.cell, Math.abs(use), l.temp) * 3.6)));
    }
  }
}
/** つないだまま使い切るまでの、使った割合と端子電圧の並び */
export function curve(l: Load, n = 80): { d: number; v: number; e: number }[] {
  return Array.from({ length: n + 1 }, (_, k) => {
    const d = k / n;
    const s = steady(l, d);
    return { d, v: s.v, e: s.e };
  });
}
const pair = (a: number, x: string, b: number, y: string): string => (b ? `${a} ${x} ${b} ${y}` : `${a} ${x}`);
/** 経過した時間 */
export function span(s: number): string {
  if (s < 9.95) return `${s < 0.995 ? s.toFixed(2) : s.toFixed(1)} 秒`;
  if (s < 60) return `${Math.floor(s)} 秒`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} 分`;
  const h = Math.floor(m / 60);
  return h < 48 ? pair(h, '時間', m % 60, '分') : pair(Math.floor(h / 24), '日', h % 24, '時間');
}
