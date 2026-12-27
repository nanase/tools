/**
 * マクスウェルの悪魔の計算。箱は幅 2・高さ 1 で、部屋と扉の置き場所は rooms.ts が決める。
 * 扉ごとに悪魔が 1 匹いて、それぞれが自分の記憶に書く。判断の決まりと記憶の容量はどの悪魔も同じ。
 * 分子は平面の剛体円板で、質量 m = 1。kT = 1 を 300 K とし、速さ 1 は √(kT/m)（窒素・300 K で 298 m/s）にあたる。
 * 分子どうしと壁の衝突は弾性で、全体の運動エネルギーは変わらない
 */
import { clamp } from '@lib/num/clamp';
import { gaussRetry, xorshift32 } from '@lib/num/rng';
import { buildRooms, inRoom, type RoomSpec, type Rooms, type Side } from './rooms';

/** kT = 1 にあたる温度 [K] */
export const K0 = 300;
/** 速さ 1 にあたる速さ [m/s]（窒素の分子の質量で √(kT/m)） */
export const MS = 298.4;
export const LN2 = Math.LN2;

export type Mode = 'temp' | 'press' | 'slow' | 'fast' | 'rule' | 'none' | 'hand';
/** 通す分子: 来た側（0・1）ごとに [しきい値より速い分子, 遅い分子] */
export type Rule = readonly [readonly [boolean, boolean], readonly [boolean, boolean]];
/** 決まりの定まった悪魔。0 は左か外、1 は右か中 */
export const RULES: Record<'temp' | 'press' | 'slow' | 'fast', Rule> = {
  temp: [
    [true, false],
    [false, true],
  ],
  press: [
    [true, true],
    [false, false],
  ],
  slow: [
    [false, true],
    [false, true],
  ],
  fast: [
    [true, false],
    [true, false],
  ],
};

/** xorshift の乱数（0 以上 1 未満） */
export const rng = xorshift32;
const gauss = gaussRetry;
/** ln n! */
export function lnFact(n: number): number {
  let s = 0;
  for (let k = 2; k <= n; k++) s += Math.log(k);
  return s;
}
/** 平面のマクスウェル分布（速さ v の確率密度、kT/m = T） */
export const mb2 = (v: number, T: number): number => (v / T) * Math.exp((-v * v) / (2 * T));

export interface Stats {
  /** 部屋ごとの分子の数 */
  N: [number, number];
  /** 部屋ごとの温度（kT の単位、分子がいなければ 0） */
  T: [number, number];
}
export interface Sample {
  t: number;
  T: [number, number];
  N: [number, number];
}
/** 悪魔の今の判断 */
export interface Judge {
  i: number;
  /** 分子が来た側（0 左か外、1 右か中） */
  s: Side;
  /** 測った速さ。この後の衝突で、分子の今の速さとは変わることがある */
  v: number;
  ok: boolean;
  t: number;
}
/** 扉ごとの悪魔の記憶と、扉の今 */
export interface Demon {
  /** 記憶にあるビット（古い順） */
  tape: number[];
  /** これまでに消したビット数 */
  erased: number;
  /** 最後に消した時刻 */
  erasedAt: number;
  /** 扉が開き始めた時刻と、閉じ始める時刻。開いている間に次の分子を通したら、閉じ始める時刻だけを延ばす */
  openAt: number;
  shutAt: number;
  last: Judge | null;
}
const newDemon = (): Demon => ({ tape: [], erased: 0, erasedAt: -9, openAt: -9, shutAt: -9, last: null });

/** 分子を 1 個通すごとに扉を開けておく時間と、絵の中で扉が開く・閉じるのにかける時間 [秒]。分子の動きには関わらない */
const HOLD = 0.14,
  OPENING = 0.025,
  CLOSING = 0.07;
const ease = (t: number): number => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};

export class Gas {
  n = 0;
  r = 0.012;
  mode: Mode = 'temp';
  /** 速さのしきい値（速さ 1 の単位） */
  vth = 1.1774;
  /** 「自分で決める」の悪魔の決まり */
  rule: Rule = RULES.temp;
  /** 部屋 1 の初めの温度（kT の単位）。部屋 0 はいつも 1 */
  hot = 1;
  rooms: Rooms = buildRooms({ layout: 'half', doors: 1, gap: 0.22, len: 0 });
  /** 手で操作するときの扉の開閉 */
  hand = false;
  /** 悪魔 1 匹の記憶の容量 [ビット]。満杯になると消す */
  cap = 256;
  x = new Float64Array(0);
  y = new Float64Array(0);
  vx = new Float64Array(0);
  vy = new Float64Array(0);
  side = new Uint8Array(0);
  /** 通り抜けている途中の扉の番号 + 1。0 なら途中でない */
  pass = new Uint8Array(0);
  t = 0;
  /** 悪魔の判断の回数 */
  meas = 0;
  /** 扉の順の悪魔 */
  demons: Demon[] = [newDemon()];
  samples: Sample[] = [];
  private nextSample = 0;
  private head = new Int32Array(0);
  private next = new Int32Array(0);

  /** 壁の揺らぎの乱数 */
  private rand = rng(99);
  /*
   * 悪魔が知っている左の分子の数。扉を閉じた時点の左の数 k は知らず、扉を通った差し引き kD と、
   * 観測から絞った k の範囲 [kLo, kHi] だけを知っている。扉が開くと忘れる
   */
  private kD = 0;
  private kLo = 0;
  private kHi = 0;
  /** 扉が開いていたので、閉じたら知識を初めからにする */
  private kStale = false;
  /** 扉を閉じた時点の温度の項と、その時点までに増えていたエントロピー */
  private th0 = 0;
  private s0 = 0;
  /** 初めの状態の温度の項。温度差があれば負 */
  private thInit = 0;
  /** ln n! の表 */
  private lf = new Float64Array(1);

  constructor(n = 200, seed = 7) {
    this.reset(n, seed);
  }

  /** 扉の幅（箱の高さとの比）。動かしている途中でも変えられる */
  get gap(): number {
    return this.rooms.gap;
  }
  set gap(gap: number) {
    if (gap === this.rooms.gap) return;
    this.rooms = buildRooms({ ...this.rooms, gap });
    if (!this.rooms.solids.length) return;
    /* 狭めた通路の壁に埋まる分子を、通路の内側へ寄せる */
    const { half, list } = this.rooms,
      r = this.r;
    for (const d of list)
      for (let i = 0; i < this.n; i++) {
        const dx = this.x[i] - d.x,
          dy = this.y[i] - d.y,
          b = dx * d.ny + dy * d.nx,
          m = d.hw - r;
        if (Math.abs(dx * d.nx + dy * d.ny) >= half + r || Math.abs(b) <= m || Math.abs(b) > d.hw + 0.3) continue;
        if (!this.inSolid(this.x[i], this.y[i])) continue;
        const e = (b > 0 ? m : -m) - b;
        this.x[i] += e * d.ny;
        this.y[i] += e * d.nx;
      }
  }
  private inSolid(x: number, y: number): boolean {
    return this.rooms.solids.some((q) => x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1);
  }
  /** 部屋の形・扉の数・通路の長さを変える。変えたら reset を呼ぶ */
  setRooms(spec: RoomSpec): void {
    this.rooms = buildRooms(spec);
  }
  /** 全部の悪魔の記憶にあるビット */
  get tape(): number[] {
    return this.demons.length === 1 ? this.demons[0].tape : this.demons.flatMap((d) => d.tape);
  }
  /** 全部の悪魔がこれまでに消したビット数 */
  get erased(): number {
    return this.demons.reduce((s, d) => s + d.erased, 0);
  }
  get erasedAt(): number {
    return Math.max(...this.demons.map((d) => d.erasedAt));
  }
  /** いちばん新しい判断をした悪魔の番号。まだなら −1 */
  latest(): number {
    let k = -1,
      t = -Infinity;
    this.demons.forEach((d, j) => {
      if (d.last && d.last.t >= t) {
        t = d.last.t;
        k = j;
      }
    });
    return k;
  }
  get last(): Judge | null {
    return this.demons[this.latest()]?.last ?? null;
  }
  /** 部屋に置く数。どちらの部屋も同じ密度にする */
  private initSides(n: number): void {
    const R = this.rooms;
    if (R.layout === 'half') {
      for (let i = 0; i < n; i++) this.side[i] = i % 2;
      return;
    }
    const n1 = n < 2 ? 0 : Math.max(1, Math.round(n * R.vol[1]));
    for (let i = 0; i < n1; i++) this.side[i] = 1;
  }
  /** 部屋 s の中の場所を 1 つ引く */
  private spot(s: Side, R: () => number): [number, number] {
    const r = this.r;
    if (!this.rooms.solids.length) return [s + 2 * r + (1 - 4 * r) * R(), r + (1 - 2 * r) * R()];
    for (;;) {
      const x = 2 * R(),
        y = R();
      if (inRoom(this.rooms, s, x, y, 1.5 * r)) return [x, y];
    }
  }

  /** 同じ密度で分子を置き、部屋ごとに初めの温度へそろえる。悪魔はまだ何も知らず、記憶は空 */
  reset(n = this.n, seed = 7): void {
    const R = rng(seed),
      r = this.r;
    this.rand = rng(seed * 31 + 5);
    this.n = n;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.vx = new Float64Array(n);
    this.vy = new Float64Array(n);
    const { x, y, vx, vy } = this;
    this.side = new Uint8Array(n);
    this.pass = new Uint8Array(n);
    this.initSides(n);
    for (let i = 0; i < n; i++) {
      const s = this.side[i] as Side;
      for (let k = 0; k < 200; k++) {
        const [px, py] = this.spot(s, R);
        let ok = true;
        for (let j = 0; j < i && ok; j++) if ((x[j] - px) ** 2 + (y[j] - py) ** 2 < 9 * r * r) ok = false;
        if (ok || k === 199) {
          x[i] = px;
          y[i] = py;
          break;
        }
      }
      vx[i] = gauss(R);
      vy[i] = gauss(R);
    }
    for (const s of [0, 1]) {
      let e = 0,
        c = 0;
      for (let i = 0; i < n; i++)
        if (this.side[i] === s) {
          e += 0.5 * (vx[i] ** 2 + vy[i] ** 2);
          c++;
        }
      const f = (e > 0 ? Math.sqrt(c / e) : 1) * (s ? Math.sqrt(this.hot) : 1);
      for (let i = 0; i < n; i++)
        if (this.side[i] === s) {
          vx[i] *= f;
          vy[i] *= f;
        }
    }
    this.t = 0;
    this.meas = 0;
    this.hand = false;
    this.demons = this.rooms.list.map(newDemon);
    this.samples = [];
    this.nextSample = 0;
    this.lf = new Float64Array(n + 1);
    for (let k = 2; k <= n; k++) this.lf[k] = this.lf[k - 1] + Math.log(k);
    this.thInit = this.thermal();
    this.forget();
    this.s0 = 0;
    this.sample();
  }

  speed(i: number): number {
    return Math.hypot(this.vx[i], this.vy[i]);
  }
  stats(): Stats {
    const N: [number, number] = [0, 0],
      E = [0, 0];
    for (let i = 0; i < this.n; i++) {
      const s = this.side[i];
      N[s]++;
      E[s] += 0.5 * (this.vx[i] ** 2 + this.vy[i] ** 2);
    }
    return { N, T: [N[0] ? E[0] / N[0] : 0, N[1] ? E[1] / N[1] : 0] };
  }
  /** 扉が開いたままか（悪魔なし・手で開けている間） */
  doorOpen(): boolean {
    return this.mode === 'none' || (this.mode === 'hand' && this.hand);
  }
  /** 悪魔の知識を初めからにする（左右の数を知らない）。温度の項もこの時点を基準にする */
  private forget(): void {
    this.kD = 0;
    this.kLo = 0;
    this.kHi = this.n;
    this.kStale = false;
    this.th0 = this.thermal();
    this.s0 = this.mixed();
  }
  /**
   * 扉が開いている間のエントロピー [k]。初めの温度差が扉ごしにならされて増えた分。
   * 悪魔が作った温度差は、扉を開けた時点で平衡へ向かうものとして数えない
   */
  private mixed(): number {
    return Math.max(0, this.thermal() - this.thInit);
  }
  /** 温度の項 Σ N ln(T/T̄) [k]。全エネルギーが同じなら、左右の温度がそろったとき最大の 0 */
  private thermal(): number {
    if (!this.n) return 0;
    const { N, T } = this.stats(),
      Tm = (N[0] * T[0] + N[1] * T[1]) / this.n;
    let s = 0;
    for (const k of [0, 1]) if (N[k] && T[k] > 0) s += N[k] * Math.log(T[k] / Tm);
    return s;
  }
  /** 扉が開いている間は知識を捨てるフラグを立て、閉じたら初めからにする */
  private syncKnow(): void {
    if (this.doorOpen()) this.kStale = true;
    else if (this.kStale) this.forget();
  }
  /** ln[C(N, k) p₀^k p₁^(N−k)]。p は部屋の広さの割合で、分子が k 個だけ部屋 0 にいる確率の対数 */
  private lnP(k: number): number {
    const [p0, p1] = this.rooms.vol;
    return this.lf[this.n] - this.lf[k] - this.lf[this.n - k] + k * Math.log(p0) + (this.n - k) * Math.log(p1);
  }
  /**
   * 左右の数の項 [k]。悪魔が知っていることから数える（基準は左右の数を知らない状態で 0）。
   * 閉じた時点の部屋 0 の数 k は二項分布 P(k) = C(N, k) p₀^k p₁^(N−k) で、観測から絞った範囲に限る。
   * 今の数は k + kD。S = H(k) + E[ln P(k + kD)]
   */
  private placeEntropy(): number {
    const n = this.n,
      D = this.kD,
      lo = Math.max(this.kLo, -D),
      hi = Math.min(this.kHi, n - D);
    if (lo > hi) return 0;
    let m = -Infinity;
    for (let k = lo; k <= hi; k++) m = Math.max(m, this.lnP(k));
    let z = 0;
    for (let k = lo; k <= hi; k++) z += Math.exp(this.lnP(k) - m);
    const lz = Math.log(z);
    let s = 0;
    for (let k = lo; k <= hi; k++) {
      const lp = this.lnP(k) - m - lz;
      s += Math.exp(lp) * (this.lnP(k + D) - lp);
    }
    return s;
  }
  /**
   * 気体のエントロピー [k]。基準は扉を閉じた時点（初めの状態も 0）で、悪魔はそのときの左右の数を知らない。
   * 扉が閉じている間は、温度の項の閉じた時点からの変化と、左右の数の項の和。
   * 扉が開いている間は、悪魔は何も知らず、気体は平衡に向かう。初めの温度差がならされて増えた分だけを数える
   */
  entropy(): number {
    this.syncKnow();
    if (!this.n) return 0;
    if (this.doorOpen()) return this.mixed();
    return this.s0 + this.thermal() - this.th0 + this.placeEntropy();
  }
  /** 記憶のエントロピー [k]（1 ビット = k ln 2 と数える） */
  memory(): number {
    return this.tape.length * LN2;
  }
  /** 消去で周りへ出した熱を温度で割った値 [k]（1 ビットあたり ln 2 の最小値） */
  heat(): number {
    return this.erased * LN2;
  }
  /** 記憶を全部消す。消したビット数を返す */
  erase(): number {
    return this.demons.reduce((s, d) => s + this.wipe(d), 0);
  }
  /** 悪魔 1 匹の記憶を全部消す */
  private wipe(d: Demon): number {
    const b = d.tape.length;
    d.erased += b;
    d.tape = [];
    if (b) d.erasedAt = this.t;
    return b;
  }
  /** 記憶に 1 ビット書く。満杯なら、先にその悪魔の記録を全部消す（容量 1 ビットなら毎回消す） */
  private write(d: Demon, bit: number): void {
    if (d.tape.length >= this.cap) this.wipe(d);
    d.tape.push(bit);
    this.meas++;
  }
  /** 手で全部の扉を開け閉めする。扉ごとに、開けるのも閉じるのも 1 回の判断として記憶に書く */
  setHand(open: boolean): void {
    if (this.hand === open) return;
    this.hand = open;
    if (this.mode !== 'hand') return;
    for (const d of this.demons) {
      this.write(d, open ? 1 : 0);
      if (!open) d.shutAt = this.t;
    }
  }
  /** 今の悪魔の決まり。悪魔なし・手で操作では null */
  policy(): Rule | null {
    const m = this.mode;
    return m === 'none' || m === 'hand' ? null : m === 'rule' ? this.rule : RULES[m];
  }
  private decide(i: number, s: Side, d: Demon): boolean {
    const p = this.policy();
    if (!p) return this.doorOpen();
    const v = this.speed(i),
      ok = p[s][v > this.vth ? 0 : 1];
    /* 来た側に 1 個以上いることがわかる */
    this.syncKnow();
    if (s === 0) this.kLo = Math.max(this.kLo, 1 - this.kD);
    else this.kHi = Math.min(this.kHi, this.n - 1 - this.kD);
    this.write(d, ok ? 1 : 0);
    d.last = { i, s, v, ok, t: this.t };
    return ok;
  }
  /** 扉 j に着いた分子を通すか。通すなら通り抜けの途中にする */
  private enter(i: number, s: Side, j: number): boolean {
    const d = this.demons[j];
    if (!this.decide(i, s, d)) return false;
    this.pass[i] = j + 1;
    if (this.mode !== 'none') {
      /* 閉じている途中なら、今の開き具合から開き直す */
      if (this.t >= d.shutAt) d.openAt = this.t - OPENING * (1 - clamp((this.t - d.shutAt) / CLOSING, 0, 1));
      d.shutAt = this.t + HOLD;
    }
    return true;
  }
  /** 扉が開いて見えるか。番号を渡さなければ、どれかが開いているか */
  open(j?: number): boolean {
    return this.doorOpen() || (j === undefined ? this.demons : [this.demons[j]]).some((d) => this.t < d.shutAt);
  }
  /** 扉 j の絵の開き具合 0〜1。気体の時刻だけから決めるので、止めている間は絵も止まる */
  ajar(j: number): number {
    const { openAt, shutAt } = this.demons[j];
    if (this.doorOpen()) return 1;
    return this.open(j) ? ease((this.t - openAt) / OPENING) : 1 - ease((this.t - shutAt) / CLOSING);
  }
  sample(): void {
    const { N, T } = this.stats();
    this.samples.push({ t: this.t, T, N });
    if (this.samples.length > 900) this.samples.splice(0, this.samples.length - 900);
  }
  step(dt: number): void {
    this.syncKnow();
    const { n, r, x, y, vx, vy } = this,
      thin = !this.rooms.solids.length;
    for (let i = 0; i < n; i++) {
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      if (x[i] < r) {
        x[i] = r;
        vx[i] = Math.abs(vx[i]);
        this.jitter(i);
      } else if (x[i] > 2 - r) {
        x[i] = 2 - r;
        vx[i] = -Math.abs(vx[i]);
        this.jitter(i);
      }
      if (y[i] < r) {
        y[i] = r;
        vy[i] = Math.abs(vy[i]);
        this.jitter(i);
      } else if (y[i] > 1 - r) {
        y[i] = 1 - r;
        vy[i] = -Math.abs(vy[i]);
        this.jitter(i);
      }
      if (thin) this.wallThin(i);
      else {
        this.wallSolid(i);
        this.doorSolid(i);
      }
    }
    this.collide();
    this.t += dt;
    if (this.t >= this.nextSample) {
      this.sample();
      this.nextSample = this.t + 0.1;
    }
  }
  /** 通り抜けの途中の分子。a は扉から測った部屋 1 の向きの距離で、越えたら部屋を移す */
  private through(i: number, a: number): void {
    const s = this.side[i],
      f = s === 0 ? a : -a;
    if (f > 0) {
      this.side[i] = 1 - s;
      this.pass[i] = 0;
      /* 悪魔が通した分子は、部屋 0 の数の差し引きに数える */
      if (!this.doorOpen()) this.kD += s === 0 ? -1 : 1;
    } else if (f < -this.r) this.pass[i] = 0;
  }
  /** 厚み 0 の仕切り（x = 1）と扉 */
  private wallThin(i: number): void {
    const { r, x, y, vx, pass } = this,
      s = this.side[i] as Side;
    if (pass[i]) {
      this.through(i, x[i] - 1);
      return;
    }
    const hit = s === 0 ? x[i] > 1 - r && vx[i] > 0 : x[i] < 1 + r && vx[i] < 0;
    if (!hit) return;
    const { list } = this.rooms,
      j = list.findIndex((d) => Math.abs(y[i] - d.y) < d.hw - r * 0.5);
    if (j >= 0 && this.enter(i, s, j)) return;
    vx[i] = -vx[i];
    x[i] = s === 0 ? 1 - r : 1 + r;
  }
  /** 厚みのある仕切りの面と角での跳ね返り。角は、いちばん近い点からの向きに跳ね返る */
  private wallSolid(i: number): void {
    const { r, x, y, vx, vy } = this,
      { solids } = this.rooms;
    /* 継ぎ目の角に当たらないよう、いちばん深く触れた壁から直す。隅では 2 つの壁に触れる */
    for (let k = 0; k < 2; k++) {
      let best = r * r,
        nx = 0,
        ny = 0,
        push = 0;
      for (const q of solids) {
        const dx = x[i] - Math.min(q.x1, Math.max(q.x0, x[i])),
          dy = y[i] - Math.min(q.y1, Math.max(q.y0, y[i])),
          d2 = dx * dx + dy * dy;
        if (d2 >= best) continue;
        best = d2;
        if (d2 > 0) {
          const d = Math.sqrt(d2);
          nx = dx / d;
          ny = dy / d;
          push = r - d;
          continue;
        }
        /* 1 刻みで中心まで壁に入った速い分子は、いちばん近い面へ戻す */
        const m = Math.min(x[i] - q.x0, q.x1 - x[i], y[i] - q.y0, q.y1 - y[i]);
        nx = m === x[i] - q.x0 ? -1 : m === q.x1 - x[i] ? 1 : 0;
        ny = nx ? 0 : m === y[i] - q.y0 ? -1 : 1;
        push = r + m;
      }
      if (!push) return;
      x[i] += nx * push;
      y[i] += ny * push;
      const v = vx[i] * nx + vy[i] * ny;
      if (v >= 0) continue;
      vx[i] -= 2 * v * nx;
      vy[i] -= 2 * v * ny;
    }
  }
  /** 通路の真ん中（通路がなければ壁の厚みの真ん中）の扉 */
  private doorSolid(i: number): void {
    const { r, x, y, vx, vy, pass } = this,
      { list, half } = this.rooms,
      s = this.side[i] as Side,
      along = (d: Rooms['list'][number]) => (x[i] - d.x) * d.nx + (y[i] - d.y) * d.ny;
    if (pass[i]) {
      this.through(i, along(list[pass[i] - 1]));
      return;
    }
    const sg = s === 0 ? 1 : -1;
    for (let j = 0; j < list.length; j++) {
      const d = list[j],
        a = along(d) * sg,
        b = (x[i] - d.x) * d.ny + (y[i] - d.y) * d.nx;
      if (a <= -r || a >= half + r || Math.abs(b) >= d.hw) continue;
      const v = (vx[i] * d.nx + vy[i] * d.ny) * sg;
      if (v <= 0 || this.enter(i, s, j)) return;
      vx[i] -= 2 * v * sg * d.nx;
      vy[i] -= 2 * v * sg * d.ny;
      x[i] -= (a + r) * sg * d.nx;
      y[i] -= (a + r) * sg * d.ny;
      return;
    }
  }
  /**
   * 外壁で跳ね返った向きを少しだけ回す（速さは変えない）。壁の凹凸の代わりで、分子が少ないときに
   * 同じ軌道を回り続けて扉に来なくなるのを防ぐ。壁の外へ向かうほど回すときは回さない
   */
  private jitter(i: number): void {
    const a = (this.rand() - 0.5) * 0.4,
      c = Math.cos(a),
      s = Math.sin(a),
      vx = this.vx[i] * c - this.vy[i] * s,
      vy = this.vx[i] * s + this.vy[i] * c,
      r = this.r;
    const outX = (this.x[i] <= r && vx < 0) || (this.x[i] >= 2 - r && vx > 0),
      outY = (this.y[i] <= r && vy < 0) || (this.y[i] >= 1 - r && vy > 0);
    if (outX || outY) return;
    this.vx[i] = vx;
    this.vy[i] = vy;
  }
  /** 分子どうしの弾性衝突。格子で近い組だけを見る。仕切りをはさんだ組はぶつからない */
  private collide(): void {
    const { n, r, x, y, vx, vy, side, pass } = this,
      c = 0.05,
      gw = 40,
      gh = 20;
    if (this.head.length !== gw * gh) this.head = new Int32Array(gw * gh);
    if (this.next.length < n) this.next = new Int32Array(n);
    const head = this.head,
      next = this.next;
    head.fill(-1);
    const cell = (v: number, m: number) => Math.min(m - 1, Math.max(0, (v / c) | 0));
    for (let i = 0; i < n; i++) {
      const k = cell(x[i], gw) + cell(y[i], gh) * gw;
      next[i] = head[k];
      head[k] = i;
    }
    const d2 = 4 * r * r;
    for (let i = 0; i < n; i++) {
      const cx = cell(x[i], gw),
        cy = cell(y[i], gh);
      for (let oy = -1; oy <= 1; oy++)
        for (let ox = -1; ox <= 1; ox++) {
          const qx = cx + ox,
            qy = cy + oy;
          if (qx < 0 || qy < 0 || qx >= gw || qy >= gh) continue;
          for (let j = head[qx + qy * gw]; j >= 0; j = next[j]) {
            if (j <= i) continue;
            const dx = x[j] - x[i],
              dy = y[j] - y[i],
              q = dx * dx + dy * dy;
            if (q >= d2 || q === 0) continue;
            if (side[i] !== side[j] && !pass[i] && !pass[j]) continue;
            const dot = (vx[j] - vx[i]) * dx + (vy[j] - vy[i]) * dy;
            if (dot >= 0) continue;
            const p = dot / q;
            vx[i] += p * dx;
            vy[i] += p * dy;
            vx[j] -= p * dx;
            vy[j] -= p * dy;
          }
        }
    }
  }
  /** sec 秒ぶん進める（1/600 秒刻み） */
  run(sec: number): void {
    const h = 1 / 600;
    let k = Math.round(sec / h);
    while (k-- > 0) this.step(h);
  }
  /** 部屋ごとの速さのヒストグラム */
  hist(bins = 32, vmax = 4): [Float64Array, Float64Array] {
    const h: [Float64Array, Float64Array] = [new Float64Array(bins), new Float64Array(bins)];
    for (let i = 0; i < this.n; i++) h[this.side[i]][Math.min(bins - 1, ((this.speed(i) / vmax) * bins) | 0)]++;
    return h;
  }
}
