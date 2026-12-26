/** 1 つの橋の開閉と、車・人・船の動き。道は x、水路は y に沿う。画面には触れない */
import { clamp, ease, rng } from './math';

/**
 * 場面の段階。free ふだん → warn 船が来た → clear 渡り終えるのを待つ → gate 遮断 → open 開く →
 * pass 船が通る → close 閉じる → lift 通行を再開する
 */
export type Phase = 'free' | 'warn' | 'clear' | 'gate' | 'open' | 'pass' | 'close' | 'lift';
export interface Lane {
  kind: 'car' | 'walk' | 'bike' | 'boat';
  dir: 1 | -1;
  /** 道の中央からの横のずれ */
  off: number;
  /** 次が来るまでの平均の間隔 [s] */
  every: number;
  v: number;
}
export interface Spec {
  /** 道の片側の長さ・止まる線・動く部分の端（どれも中央からの距離） */
  reach: number;
  stop: number;
  gate: number;
  lanes: readonly Lane[];
  /** 開く・閉じる動きの長さ [s]（画面の中） */
  open: number;
  close: number;
  /** 船の速さ・現れる所・開き切るまで待つ所 */
  shipV: number;
  shipFar: number;
  hold: number;
  ships: readonly { len: number }[];
  /** 船尾がどれだけ離れたら閉じ始めるか（省くと hold から決める） */
  leave?: number;
  /** 船を通さずに動かして見せる橋で、開いたまま待つ長さ [s] */
  show?: number;
}
export interface Mover {
  id: number;
  lane: number;
  /** 進む向きに測った位置（中央が 0） */
  s: number;
  v: number;
  /** 色や形を選ぶ種 */
  look: number;
  /** 歩いた距離（足の動き） */
  gait: number;
  len: number;
}
export interface Boat {
  kind: number;
  dir: 1 | -1;
  y: number;
  v: number;
}

const LEN: Record<Lane['kind'], number> = { car: 4.4, bike: 1.7, walk: 0.6, boat: 19 };
/** 前との間・止まる強さ・動き出す強さ */
const RIDE: Record<Lane['kind'], { gap: number; brake: number; start: number }> = {
  car: { gap: 2.2, brake: 3.4, start: 2 },
  bike: { gap: 0.7, brake: 2.4, start: 1.6 },
  walk: { gap: 0.7, brake: 2.4, start: 1.6 },
  boat: { gap: 8, brake: 0.5, start: 0.5 },
};
/** 船がいない間、自分から船を呼ぶまでの長さ [s] */
const IDLE = 13;
/** 橋の端から、人や車が残っていないとみなす余裕 */
const EDGE = 0.4;

export class Sim {
  phase: Phase = 'free';
  /** 段階が変わってからの時間と、全体の時間 [s] */
  t = 0;
  time = 0;
  /** 橋の開き具合 0〜1 */
  openness = 0;
  /** 遮断機の下り具合 0〜1 */
  gate = 0;
  movers: Mover[] = [];
  boat: Boat | null = null;
  /** 船が来る向き */
  side: 1 | -1 = 1;
  /** 渡り終えるのを待つ場面の、最も短い長さ */
  clearMin = 0;
  passed = 0;
  /** 船を自分から呼ぶか */
  auto = true;
  private idle = 0;
  private id = 0;
  private readonly rand = rng(20261);
  private readonly next: number[];
  private ships = 0;

  constructor(readonly spec: Spec) {
    this.next = spec.lanes.map((l) => this.rand() * l.every);
    /* 開いた直後から渡っているように、先に流しておく */
    this.settle();
  }
  protected settle(): void {
    for (let i = 0; i < 900; i++) this.traffic(0.1);
  }

  /** 動かし始められるか */
  get ready(): boolean {
    return !this.boat && this.phase === 'free';
  }
  /** 船を呼ぶ。船を通さない橋では、そのまま動かし始める */
  call(kind = this.ships++ % Math.max(1, this.spec.ships.length), dir: 1 | -1 = this.side): void {
    if (this.boat) return;
    if (this.spec.show) {
      if (this.phase === 'free') this.go('warn');
      return;
    }
    this.boat = { kind, dir, y: -dir * this.spec.shipFar, v: this.spec.shipV };
  }
  protected go(p: Phase): void {
    this.phase = p;
    this.t = 0;
  }

  /** 橋の上にいるか、止まる線を越えてもう止まれないか */
  private on(m: Mover): boolean {
    return m.s + m.len / 2 > 0.05 - this.spec.stop && m.s - m.len / 2 < this.spec.gate + EDGE;
  }
  /** 橋の上の人と車が渡り終えるまでの残り [s] */
  remain(): number {
    const g = this.spec.gate + EDGE;
    let r = 0;
    for (const m of this.movers)
      if (this.on(m))
        r = Math.max(r, (g - m.s + m.len / 2) / Math.max(0.5 * Math.min(1, this.spec.lanes[m.lane].v), m.v));
    return r;
  }
  /** 渡り終える少し前まで、人と車だけの時間を進める（画面に映っていない間か、場面の転換で使う） */
  skip(): void {
    for (let n = 0; n < 4000 && this.remain() > 1.4; n++) this.traffic(0.05);
  }
  onBridge(): boolean {
    return this.movers.some((m) => this.on(m));
  }

  /** 止まる線で止めるか */
  protected get blocked(): boolean {
    return this.phase !== 'free' && !(this.phase === 'lift' && this.gate <= 0);
  }
  protected add(lane: number, s: number, v: number): Mover {
    const m = {
      id: ++this.id,
      lane,
      s,
      v,
      look: Math.floor(this.rand() * 997),
      gait: this.rand() * 4,
      len: LEN[this.spec.lanes[lane].kind],
    };
    this.movers.push(m);
    return m;
  }
  /** m を、limit 以下の速さへ寄せて進める */
  protected drive(m: Mover, limit: number, dt: number): void {
    const { brake, start } = RIDE[this.spec.lanes[m.lane].kind];
    m.v = Math.max(0, m.v + clamp(limit - m.v, -brake * 1.8 * dt, start * dt));
    m.s += m.v * dt;
    m.gait += m.v * dt;
  }
  /** d だけ先で止まれる、速さの上限 */
  protected cap(m: Mover, d: number): number {
    return Math.sqrt(Math.max(0, 2 * RIDE[this.spec.lanes[m.lane].kind].brake * d));
  }
  /** 人によって少し違う、ふだんの速さ */
  protected cruise(m: Mover): number {
    const l = this.spec.lanes[m.lane];
    return l.kind === 'car' || l.kind === 'boat' ? l.v : l.v * (0.86 + ((m.id * 37) % 10) / 34);
  }
  protected gapTo(m: Mover, ahead: Mover): number {
    return ahead.s - ahead.len / 2 - m.s - m.len / 2 - RIDE[this.spec.lanes[m.lane].kind].gap;
  }
  protected traffic(dt: number): void {
    const { spec } = this;
    spec.lanes.forEach((_, li) => {
      const own = this.movers.filter((m) => m.lane === li).sort((a, b) => b.s - a.s);
      let ahead: Mover | null = null;
      for (const m of own) {
        let lim = this.cruise(m);
        if (this.blocked) {
          const d = -spec.stop - (m.s + m.len / 2);
          if (d > -0.05) lim = Math.min(lim, this.cap(m, d - 0.15));
        }
        if (ahead) lim = Math.min(lim, this.cap(m, this.gapTo(m, ahead)) + ahead.v * 0.6);
        this.drive(m, lim, dt);
        ahead = m;
      }
      this.arrive(li, own[own.length - 1], dt);
    });
    this.movers = this.movers.filter((m) => m.s < spec.reach);
  }
  /** 道の端から、次の人や車を入れる */
  protected arrive(li: number, last: Mover | undefined, dt: number): void {
    const { spec } = this,
      l = spec.lanes[li];
    this.next[li] -= dt;
    if (this.next[li] > 0) return;
    if (!last || last.s - last.len > -spec.reach + LEN[l.kind] + 2) {
      this.add(li, -spec.reach, l.v);
      this.next[li] = l.every * (0.45 + this.rand() * 1.1);
    } else this.next[li] = 0.6;
  }

  /** 船を進める。開き切るまでは、手前の hold で待つ */
  private sail(b: Boat, dt: number): void {
    const { spec } = this,
      len = spec.ships[b.kind].len,
      room = -spec.hold - (b.dir * b.y + len / 2);
    let lim = spec.shipV;
    if (this.phase !== 'pass' && room > -1) lim = Math.min(lim, Math.sqrt(Math.max(0, 2 * spec.shipV * 0.13 * room)));
    b.v = Math.max(0, b.v + clamp(lim - b.v, -spec.shipV * 0.3 * dt, spec.shipV * 0.22 * dt));
    b.y += b.dir * b.v * dt;
    if (b.dir * b.y - len / 2 > spec.shipFar) {
      this.boat = null;
      this.passed++;
      this.idle = 0;
    }
  }
  /** 船首から橋までの残り。通り過ぎると負になる */
  protected near(): number {
    const b = this.boat;
    return b ? -(b.dir * b.y + this.spec.ships[b.kind].len / 2) : 1e9;
  }
  /** 船尾が橋を過ぎた距離 */
  protected gone(): number {
    const b = this.boat;
    return b ? b.dir * b.y - this.spec.ships[b.kind].len / 2 : 1e9;
  }
  /** 現れた船が、少し進んだか */
  protected seen(): boolean {
    const { spec } = this,
      b = this.boat;
    return !!b && this.near() > 0 && this.near() < spec.shipFar - spec.ships[b.kind].len / 2 - spec.shipV * 0.3;
  }
  step(dt: number): void {
    this.time += dt;
    this.t += dt;
    this.traffic(dt);
    if (this.boat) this.sail(this.boat, dt);
    if (this.phase === 'free') {
      this.idle += dt;
      if (this.auto && !this.boat && this.idle > IDLE) this.call();
    } else this.idle = 0;
    this.turn();
  }
  /** 段階を進める */
  protected turn(): void {
    const { spec, t } = this;
    switch (this.phase) {
      case 'free':
        if (this.seen()) this.go('warn');
        break;
      case 'warn':
        if (t > 2.2) this.go('clear');
        break;
      case 'clear':
        if (t >= this.clearMin && !this.onBridge()) this.go('gate');
        break;
      case 'gate':
        this.gate = ease(t / 2);
        if (t > 2.5) this.go('open');
        break;
      case 'open':
        this.openness = ease(t / spec.open);
        if (t >= spec.open) this.go('pass');
        break;
      case 'pass':
        if (spec.show ? t > spec.show : this.gone() > (spec.leave ?? spec.hold * 0.55 + 3)) this.go('close');
        break;
      case 'close':
        this.openness = 1 - ease(t / spec.close);
        if (t >= spec.close) this.go('lift');
        break;
      case 'lift':
        this.gate = 1 - ease((t - 0.6) / 2);
        if (t > 5) this.go('free');
        break;
    }
  }
}
