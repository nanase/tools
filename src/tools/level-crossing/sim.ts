/**
 * 踏切の進行。列車が警報開始点に達すると警報と遮断が始まり、最後尾が警報終止点を抜けると終わる。
 * 画面には触れない。時間を進めるのは tick だけで、「もしも」の場面は story.ts が進める
 */
import { DIM, END, LEN, OPEN, RAIL, START, TIME, TRAIN } from './dims';
import { clamp, rng, type V3 } from './math';
import { play } from './story';

export type Story = 'escape' | 'button';
/** d は進む向き。s は先頭の位置で、踏切の中心から進む向きに測る（通り過ぎると正） */
export interface Train {
  d: 1 | -1;
  s: number;
  v: number;
  /** かけているブレーキの減速度と、加速して達する速さ。0 なら使わない */
  brake: number;
  go: number;
  /** 運転士が停止の信号に気付いた */
  seen: boolean;
  /** 止まり終えた */
  held: boolean;
}
/** 道を渡る車・人・自転車。s は先頭の位置で、踏切の中心から進む向きに測る */
export interface Mover {
  id: number;
  kind: 'car' | 'van' | 'taxi' | 'walk' | 'bike';
  d: 1 | -1;
  x: number;
  s: number;
  v: number;
  look: number;
  /** 足の運びの位相 */
  phase: number;
  /** 車では止まっている時間、人では歩く速さ */
  wait: number;
  /** 踏切に入ってよい */
  ok: boolean;
  len: number;
}
export type Pose = 'press' | 'ready' | 'push' | 'hold' | 'rush' | 'staff' | 'talk' | 'tell';
/** 「もしも」の場面で、決まった動きをする人 */
export interface Actor {
  helmet: boolean;
  at: V3;
  dir: number;
  phase: number;
  moving: boolean;
  pose?: Pose;
  sweat?: boolean;
}
/** 車輪がレールの継ぎ目を踏んだ位置。back は先頭からの距離、k は継ぎ目の番号、f は 1 回の tick の中の時刻（0〜1） */
export interface Hit {
  x: number;
  y: number;
  back: number;
  v: number;
  k: number;
  train: Train;
  f: number;
}
/** 画面へ知らせること。horn は警笛、skip は時間を飛ばした */
export type SimEvent = 'horn' | 'skip';

const VEH = { car: 4.3, van: 5, taxi: 4.3, walk: 0.5, bike: 1.7 } as const;
export const isCar = (k: Mover['kind']): boolean => k === 'car' || k === 'van' || k === 'taxi';
/** 警報が始まってから、遮断かんが下り始めるまで */
const DELAY = TIME.shut - TIME.down;
/** 遮断かんを支えて持ち上げる角度 */
const LIFT = 0.24;
/** 遮断かんがこの角度まで上がりきっていなければ、閉じているとみなす */
const AJAR = 0.12;
/** 先頭から測った車軸の位置 */
const AXLES = Array.from({ length: TRAIN.cars }, (_, c) =>
  [6.9, -6.9].flatMap((b) => [1.05, -1.05].map((w) => -TRAIN.car / 2 - c * TRAIN.car + b + w)),
).flat();
/** 開いた直後に道にいる人と車。[列, 位置] */
const FIRST = [
  [0, -16],
  [0, -34],
  [1, -7.6],
  [1, 18],
  [1, -40],
  [2, -3],
  [2, -19],
  [3, -11],
  [4, -7],
  [5, 2],
  [5, -26],
] as const;
/** 進行の状態。「もしも」を始めるときと、ふだんの踏切へ戻すときに初めの値へ戻す */
class State {
  trains: Train[] = [];
  movers: Mover[] = [];
  actors: Actor[] = [];
  /** 警報が始まってからの時間。鳴っていなければ -1 */
  alarm = -1;
  /** 遮断かんの角度 [rad] と速さ */
  th = OPEN;
  om = 0;
  /** 手前と奥の遮断かんが、押されて曲がった角度 */
  bend: [number, number] = [0, 0];
  /** 遮断機の電源 */
  power = true;
  /** 非常ボタンが押されている */
  sos = false;
  /** 特殊信号発光機が光り始めてからの時間。消えていれば -1 */
  flash = -1;
  story: Story | null = null;
  /** 「もしも」を始めてからの時間・段階・終わったか */
  st = 0;
  step = 0;
  done = false;
  /** 踏切の中で止まる車 */
  hero: Mover | null = null;
  /** 場面を切り替えて飛ばした時間 [s] と、切り替えた回数 */
  skipped = 0;
  cut = 0;
  /** 列車が止まった位置から踏切までの距離 */
  stopAt = 0;
  /** 今の段階が始まった時刻・非常ボタンの前に着いた時刻・警笛を鳴らし始めた時刻 */
  mark = 0;
  pressAt = 0;
  toot = -99;
  /** 反対から来る 2 本目の列車までの時間。来なければ -1 */
  second = -1;
}

export class Sim extends State {
  /** 場面を切り替える直前に呼ぶ。描く側が、切り替わる前の絵を残すのに使う */
  onCut: (() => void) | null = null;
  events: SimEvent[] = [];
  hits: Hit[] = [];
  private readonly r = rng(77);
  private id = 0;
  /** 列ごとの、次に人か車が現れるまでの時間 */
  private readonly next = [1.4, 0.6, 0.8, 3.2, 2.1, 5.4];
  /** 次に自動で来る列車までの時間 */
  private auto = 9;
  private turn: 1 | -1 = -1;
  private pair = 0;

  constructor() {
    super();
    this.fill();
  }

  private fill(): void {
    for (const [i, s] of FIRST) this.spawn(i, s);
  }
  private spawn(lane: number, s = -100): void {
    const d: 1 | -1 = lane % 2 ? -1 : 1,
      { r } = this,
      k = r();
    if (lane < 2) {
      const kind = k < 0.62 ? 'car' : k < 0.85 ? 'van' : 'taxi',
        last = Math.min(...this.movers.filter((m) => isCar(m.kind) && m.d === d).map((m) => m.s - m.len));
      if (s <= -99 && last < s + 14) return;
      this.movers.push({
        id: ++this.id,
        kind,
        d,
        x: -d * 1.32,
        s,
        v: s < -50 ? 8 : 5,
        look: Math.floor(r() * 6),
        phase: 0,
        wait: 0,
        ok: s > -DIM.stop,
        len: VEH[kind],
      });
      return;
    }
    const side = lane < 4 ? -1 : 1,
      bike = k > 0.74 && side === -d;
    this.movers.push({
      id: ++this.id,
      kind: bike ? 'bike' : 'walk',
      d,
      x: side * (DIM.lane + 0.55) + d * 0.24,
      s: Math.max(s, -46),
      v: 0,
      look: Math.floor(r() * 8),
      phase: r() * 6,
      wait: 1.2 + r() * 0.3,
      ok: false,
      len: bike ? VEH.bike : VEH.walk,
    });
  }
  /** 警報を続ける範囲に列車がいるか */
  private inZone(q: Train): boolean {
    return q.s > -START && q.s - LEN < END;
  }
  /** 列車を今すぐ呼ぶ。来ている間は、反対から 2 本目を呼ぶ */
  call(): void {
    if (!this.canCall()) return;
    const busy = this.trains.find((q) => q.s - LEN < 60),
      d: 1 | -1 = busy ? (busy.d === 1 ? -1 : 1) : this.turn;
    this.add(d, -START - TRAIN.v * 1.2);
    this.turn = d === 1 ? -1 : 1;
    this.second = -1;
  }
  canCall(): boolean {
    if (this.story || !this.power) return false;
    const on = this.trains.filter((q) => q.s - LEN < 60);
    return on.length === 0 || (on.length === 1 && on[0].s < -90);
  }
  private add(d: 1 | -1, s: number): void {
    this.trains.push({ d, s, v: TRAIN.v, brake: 0, go: 0, seen: false, held: false });
  }
  /** 「もしも」を始める。道にいた人と車を片付け、決まった配置から始める */
  start(k: Story): void {
    Object.assign(this, new State());
    this.story = k;
    const put = (kind: 'car' | 'van' | 'taxi', s: number, look: number, wait = 0): Mover => {
      const m: Mover = {
        id: ++this.id,
        kind,
        d: 1,
        x: -1.32,
        s,
        v: 0,
        look,
        phase: 0,
        wait,
        ok: s > -DIM.stop,
        len: VEH[kind],
      };
      this.movers.push(m);
      return m;
    };
    if (k === 'escape') {
      put('van', 17.8, 1, 17);
      put('car', 11.2, 3, 18);
      this.hero = put('car', -13, 4);
      put('taxi', -21, 0);
      this.add(-1, -START - TRAIN.v * 9);
    } else {
      this.hero = put('car', -11, 5);
      this.add(1, -START - TRAIN.v * 13);
    }
  }
  /** ふだんの踏切へ戻す */
  reset(): void {
    Object.assign(this, new State());
    this.fill();
    this.auto = 7;
  }
  /** 列車が来るまでの時間。来なければ null */
  eta(): number | null {
    const a = this.trains.filter((q) => q.s < -4 && q.s > -START && !q.brake && q.v > 1).map((q) => (-4 - q.s) / q.v);
    return a.length ? Math.min(...a) : null;
  }
  /** 遮断機のモータが回っているか */
  get motor(): boolean {
    return this.power && Math.abs(this.om) > 0.01;
  }

  tick(dt: number): void {
    if (this.story) play(this, dt);
    else {
      /* 停電が終わったら、遮断かんが上がるのを待ってから次の列車を呼ぶ */
      this.auto = this.power ? this.auto - dt : Math.max(this.auto, 8);
      if (this.auto <= 0 && !this.trains.length && this.power) {
        this.call();
        this.pair++;
        if (this.pair % 2 === 0) this.second = 13;
      }
      if (this.second > 0) {
        this.second -= dt;
        if (this.second <= 0) this.call();
      }
    }
    for (const q of this.trains) this.run(q, dt);
    const some = this.trains.length;
    this.trains = this.trains.filter((q) => q.s < 760);
    if (some && !this.trains.length && !this.story) this.auto = 14;
    if (!this.story && this.trains.length && this.trains.every((q) => q.s > 330)) {
      this.trains = [];
      this.auto = 12;
    }
    const on = this.trains.some((q) => this.inZone(q));
    this.alarm = !on ? -1 : this.alarm < 0 ? 0 : this.alarm + dt;
    this.gate(dt, on);
    this.flash = !this.sos ? -1 : this.flash < 0 ? 0 : this.flash + dt;
    this.traffic(dt);
    this.push(dt);
  }
  private run(q: Train, dt: number): void {
    const was = q.s,
      v0 = q.v;
    if (q.brake) {
      q.v = Math.max(0, q.v - q.brake * dt);
      if (!q.v && !q.held) {
        q.held = true;
        this.stopAt = Math.round(-q.s - 4);
      }
    } else if (q.go) q.v = Math.min(q.go, q.v + 0.9 * dt);
    q.s += q.v * dt;
    if (q.v <= 0.3) return;
    const o = q.d * RAIL.at;
    for (const p of AXLES) {
      const k = Math.floor((q.s + p - o) / RAIL.len);
      if (k === Math.floor((was + p - o) / RAIL.len)) continue;
      const s = o + k * RAIL.len;
      this.hits.push({
        x: s * q.d,
        y: q.d * DIM.track,
        back: -p,
        v: v0,
        k: q.d * k,
        train: q,
        f: clamp((s - was - p) / (q.s - was)),
      });
    }
  }
  private gate(dt: number, on: boolean): void {
    let want = 0;
    if (!this.power) {
      /* 電源が切れるとブレーキが離れ、自分の重さで下りる。速さは歯車とモータの抵抗で抑えられる */
      if (this.th > 0) want = -(OPEN / TIME.down) * 1.05;
    } else if (on) {
      /* 上がる途中で次の列車が来たら、待たずに下ろす */
      if ((this.alarm >= DELAY || this.th < OPEN - AJAR) && this.th > 0) want = -(OPEN / TIME.down) * 1.4;
    } else if (this.th < OPEN) want = (OPEN / TIME.up) * 1.14;
    /* 止まり際はゆっくりにする */
    const left = want < 0 ? this.th : OPEN - this.th;
    if (want) want *= clamp(left / 0.22, 0.12, 1);
    this.om += clamp(want - this.om, -0.75 * dt, 0.75 * dt);
    this.th = clamp(this.th + this.om * dt, 0, OPEN);
    if ((this.th === 0 && this.om < 0) || (this.th === OPEN && this.om > 0)) this.om = 0;
  }
  /** 車に押されて、奥の遮断かんの根元が曲がる角度。車の形に触れない角度まで曲げる */
  private push(dt: number): void {
    if (this.story === 'button' && this.step === 6) {
      this.bend[1] = LIFT;
      return;
    }
    const h = this.hero,
      reach = DIM.hingeX - 0.62 + 1.32;
    let need = 0;
    if (h && this.story && this.th < 0.3 && h.s > 0)
      for (let k = 0; k < 160; k++) {
        const e = k * 0.012 * Math.SQRT1_2;
        if (DIM.hingeZ + 0.02 + e <= roofAt(h.s - (DIM.gate - 0.28 + e), h.len) + 0.04) continue;
        need = Math.atan((k * 0.012) / reach);
        break;
      }
    const b = this.bend[1];
    /* ばねで戻るときはゆっくり */
    this.bend[1] = need > b ? Math.min(need, b + dt * 0.5) : Math.max(need, b - dt * (0.05 + b * 0.55));
    if (this.bend[1] < 0.0005) this.bend[1] = 0;
  }
  private traffic(dt: number): void {
    const shut = this.alarm >= 0 || this.th < OPEN - AJAR;
    if (!this.story)
      for (let i = 0; i < 6; i++) {
        this.next[i] -= dt;
        if (this.next[i] > 0) continue;
        const wait = this.movers.filter(
          (m) => i < 2 === isCar(m.kind) && m.d === (i % 2 ? -1 : 1) && m.s < -DIM.wait,
        ).length;
        if (wait < 4) this.spawn(i);
        this.next[i] = 5 + this.r() * (i < 2 ? 7 : 11);
      }
    for (const m of this.movers) {
      if (this.story && m === this.hero) continue;
      if (isCar(m.kind)) this.drive(m, dt, shut);
      else this.walk(m, dt, shut);
    }
    this.movers = this.movers.filter((m) => m.s < (isCar(m.kind) ? 105 : 50));
  }
  private drive(m: Mover, dt: number, shut: boolean): void {
    if (this.story && m.wait > 0) {
      m.wait -= dt;
      m.v = 0;
      return;
    }
    const ahead = Math.min(
      1e9,
      ...this.movers.filter((q) => q !== m && isCar(q.kind) && q.d === m.d && q.s > m.s).map((q) => q.s - q.len),
    );
    let room = ahead - m.s - 1.6;
    if (!m.ok) {
      const gap = -DIM.stop - 0.35 - m.s;
      room = Math.min(room, gap);
      if (gap < 0.6 && m.v < 0.3) {
        m.wait += dt;
        /* 踏切の前では一時停止する。向こう側に空きがなければ入らない */
        if (m.wait > 0.8 && !shut && ahead > DIM.stop + m.len + 1.4 && !this.story) m.ok = true;
      }
    }
    const top = m.ok && m.s < 11 ? 4.6 : 8.3,
      want = Math.min(top, Math.sqrt(Math.max(0, room) * 3.2));
    m.v += clamp(want - m.v, -5 * dt, 1.9 * dt);
    if (room < 0.05) m.v = 0;
    m.s += Math.max(0, m.v) * dt;
  }
  private walk(m: Mover, dt: number, shut: boolean): void {
    const bike = m.kind === 'bike',
      top = bike ? 2.7 : m.wait;
    /* 先に待っている人の後ろに並ぶ */
    const edge = -DIM.wait - (bike ? 0.8 : 0.1);
    let stop = edge;
    for (const q of this.movers)
      if (
        !isCar(q.kind) &&
        q !== m &&
        q.d === m.d &&
        Math.sign(q.x) === Math.sign(m.x) &&
        q.s > m.s &&
        q.s < -DIM.wait + 0.5
      )
        stop -= q.kind === 'bike' ? 2 : 0.85;
    /* 踏切の手前にいる人は、列の自分の位置を過ぎていてもその場で止まる */
    const want = shut && m.s <= edge + 0.05 ? Math.min(top, Math.max(0, (stop - m.s) * 2)) : top;
    m.v += clamp(want - m.v, -4 * dt, 2.4 * dt);
    if (want === 0 && m.v < 0.05) m.v = 0;
    m.s += m.v * dt;
    m.phase += m.v * dt * (bike ? 2.4 : 4.4);
  }
  /** 場面を切り替えて s 秒だけ時間を飛ばす */
  skip(s: number): void {
    this.skipped = s;
    this.alarm += s;
    this.events.push('skip');
  }
}
/** 車の前から back [m] の位置での、車体の高さ。車のない所は 0 */
function roofAt(back: number, len: number): number {
  if (back < 0 || back > len) return 0;
  if (back < 0.05) return 0.6;
  if (back < 1.15) return 0.86;
  if (back < 1.9) return 0.86 + ((back - 1.15) / 0.75) * 0.62;
  if (back < 3.3) return 1.48;
  if (back < 4) return 1.48 - ((back - 3.3) / 0.7) * 0.6;
  return 0.88;
}
